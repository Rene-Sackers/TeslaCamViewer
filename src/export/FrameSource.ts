import type { VideoSample, VideoTrack } from '../media/sampleTable.ts';
import { SampleReader, samplesBetween } from './samples.ts';

/** Enough to keep the decoder busy. Every decoded frame takes several megabytes. */
const MAX_QUEUED = 4;
const MICROSECONDS = 1_000_000;

function hex(value: number): string {
  return value.toString(16).padStart(2, '0');
}

/** Name of the video format as browsers expect it, such as `avc1.64000a`. */
export function codecName({
  codec,
  decoderConfig: config,
}: Pick<VideoTrack, 'codec' | 'decoderConfig'>): string {
  if (codec === 'h264') return `avc1.${hex(config[1]!)}${hex(config[2]!)}${hex(config[3]!)}`;

  const profile = config[1]!;
  const space = ['', 'A', 'B', 'C'][profile >> 6]!;
  const tier = profile & 0x20 ? 'H' : 'L';
  // The compatibility flags are written with their bits in reverse order.
  let flags = 0;
  for (let bit = 0; bit < 32; bit++) {
    if (config[2 + (bit >> 3)]! & (0x80 >> (bit & 7))) flags += 2 ** bit;
  }
  const constraints = [...config.subarray(6, 12)];
  while (constraints.at(-1) === 0) constraints.pop();
  return [
    `hvc1.${space}${profile & 0x1f}`,
    flags.toString(16),
    `${tier}${config[12]}`,
    ...constraints.map((byte) => byte.toString(16)),
  ].join('.');
}

/** Decodes a stretch of one file, and gives the picture for each moment in it. */
export class FrameSource {
  private readonly samples: readonly VideoSample[];
  private readonly reader: SampleReader;
  private readonly decoder: VideoDecoder;
  /** Decoded frames in the order they are shown. */
  private readonly frames: VideoFrame[] = [];
  private nextSample = 0;
  private isFlushing = false;
  private finished = false;
  private error: unknown;
  private wake = () => {};

  constructor(file: Blob, track: VideoTrack, from: number, to: number) {
    this.reader = new SampleReader(file);
    this.samples = samplesBetween(track.samples, from, to);
    this.decoder = new VideoDecoder({
      output: (frame) => {
        this.frames.push(frame);
        this.wake();
      },
      error: (error) => {
        this.error = error;
        this.wake();
      },
    });
    this.decoder.ondequeue = () => this.wake();
    this.decoder.configure({
      codec: codecName(track),
      description: track.decoderConfig,
      codedWidth: track.width,
      codedHeight: track.height,
    });
  }

  /**
   * The picture at a position in the file, which must not be before the previous one. Before the
   * first frame and after the last one, the nearest frame is held. The source closes the frame.
   */
  async frameAt(position: number): Promise<VideoFrame | undefined> {
    const timestamp = Math.round(position * MICROSECONDS);
    while (true) {
      if (this.error) throw this.error;
      while (this.frames[1] && this.frames[1].timestamp <= timestamp) this.frames.shift()!.close();
      const [current, next] = this.frames;
      if (next || this.finished || (current && current.timestamp > timestamp)) return current;
      await this.decodeMore();
    }
  }

  close(): void {
    if (this.decoder.state !== 'closed') this.decoder.close();
    for (const frame of this.frames) frame.close();
    this.frames.length = 0;
  }

  /**
   * Asks for the last frames. Must not be awaited: decoders in hardware have few buffers, and only
   * continue when earlier frames are closed.
   */
  private flush(): void {
    this.isFlushing = true;
    this.decoder.flush().then(
      () => {
        this.finished = true;
        this.wake();
      },
      (error: unknown) => {
        this.error ??= error;
        this.wake();
      },
    );
  }

  /** Waits until the decoder has a new frame, room for more data, or is done. */
  private nextEvent(): Promise<void> {
    return new Promise((resolve) => (this.wake = resolve));
  }

  private async decodeMore(): Promise<void> {
    const sample = this.samples[this.nextSample];
    if (!sample) {
      if (!this.isFlushing) this.flush();
      await this.nextEvent();
      return;
    }
    if (this.decoder.decodeQueueSize >= MAX_QUEUED) {
      await this.nextEvent();
      return;
    }
    this.nextSample++;
    const data = await this.reader.read(sample);
    if (this.error) return;
    this.decoder.decode(
      new EncodedVideoChunk({
        type: sample.isKey ? 'key' : 'delta',
        timestamp: Math.round(sample.time * MICROSECONDS),
        data,
      }),
    );
  }
}
