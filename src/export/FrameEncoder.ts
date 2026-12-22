import { box, numbers, text, type Mp4Writer, type VideoFormat } from './mp4Writer.ts';
import type { Size } from './layout.ts';

export const FRAMES_PER_SECOND = 30;
/** Close to what the car itself uses, so little detail is lost. */
const BITS_PER_PIXEL = 0.12;
const KEY_FRAME_INTERVAL = 2 * FRAMES_PER_SECOND;
const MAX_QUEUED = 4;
const MICROSECONDS = 1_000_000;
/** H.264 in high, main and baseline profile. The last part is the level, which limits the size. */
const CODECS = ['avc1.640033', 'avc1.640034', 'avc1.4d0033', 'avc1.420033'];

/** Undefined if this browser cannot make a video of this size. */
export async function findEncoderConfig(size: Size): Promise<VideoEncoderConfig | undefined> {
  for (const codec of CODECS) {
    const config: VideoEncoderConfig = {
      codec,
      width: size.width,
      height: size.height,
      framerate: FRAMES_PER_SECOND,
      bitrate: Math.round(size.width * size.height * FRAMES_PER_SECOND * BITS_PER_PIXEL),
      avc: { format: 'avc' },
    };
    const { supported } = await VideoEncoder.isConfigSupported(config);
    if (supported) return config;
  }
  return undefined;
}

const PRIMARIES: Record<string, number> = { bt709: 1, bt470bg: 5, smpte170m: 6 };
const TRANSFERS: Record<string, number> = { bt709: 1, smpte170m: 6, 'iec61966-2-1': 13 };
const MATRICES: Record<string, number> = { rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6 };
const UNSPECIFIED = 2;

/** Tells players how to turn the stored values into colours. */
function colourBox(space: VideoColorSpaceInit): Uint8Array {
  const fields = [
    PRIMARIES[space.primaries ?? ''] ?? UNSPECIFIED,
    TRANSFERS[space.transfer ?? ''] ?? UNSPECIFIED,
    MATRICES[space.matrix ?? ''] ?? UNSPECIFIED,
  ];
  return box(
    'colr',
    text('nclx'),
    Uint8Array.from([...fields.flatMap((field) => [0, field]), space.fullRange ? 0x80 : 0]),
  );
}

function describeFormat({ width, height }: Size, config: VideoDecoderConfig): VideoFormat {
  const { description, colorSpace } = config;
  if (!description) throw new Error('The browser did not describe the video it made');
  const decoderConfig = ArrayBuffer.isView(description)
    ? new Uint8Array(description.buffer, description.byteOffset, description.byteLength)
    : new Uint8Array(description);
  const sampleEntry = box(
    'avc1',
    numbers(0, 1, 0, 0, 0, 0, width * 0x10000 + height, 0x480000, 0x480000, 0, 0x10000),
    // Room for the name of the encoder, which can be left empty.
    new Uint8Array(30),
    Uint8Array.from([0, 0x18, 0xff, 0xff]),
    box('avcC', decoderConfig),
    ...(colorSpace ? [colourBox(colorSpace)] : []),
  );
  return { width, height, sampleEntry };
}

/** Encodes pictures at a fixed frame rate and passes the result on to a file. */
export class FrameEncoder {
  private readonly encoder: VideoEncoder;
  private readonly writer: Mp4Writer;
  private readonly size: Size;
  private readonly chunks: EncodedVideoChunk[] = [];
  private decoderConfig: VideoDecoderConfig | undefined;
  private framesAdded = 0;
  private framesWritten = 0;
  private error: unknown;
  private wake = () => {};

  constructor(config: VideoEncoderConfig, writer: Mp4Writer) {
    this.writer = writer;
    this.size = config;
    this.encoder = new VideoEncoder({
      output: (chunk, metadata) => {
        this.chunks.push(chunk);
        this.decoderConfig ??= metadata?.decoderConfig;
      },
      error: (error) => {
        this.error = error;
        this.wake();
      },
    });
    this.encoder.ondequeue = () => this.wake();
    this.encoder.configure(config);
  }

  async add(picture: OffscreenCanvas): Promise<void> {
    while (this.encoder.encodeQueueSize >= MAX_QUEUED && !this.error) {
      await new Promise<void>((resolve) => (this.wake = resolve));
    }
    if (this.error) throw this.error;
    const frame = new VideoFrame(picture, {
      timestamp: Math.round((this.framesAdded / FRAMES_PER_SECOND) * MICROSECONDS),
      duration: Math.round(MICROSECONDS / FRAMES_PER_SECOND),
    });
    this.encoder.encode(frame, { keyFrame: this.framesAdded % KEY_FRAME_INTERVAL === 0 });
    frame.close();
    this.framesAdded++;
    await this.writeChunks();
  }

  async finish(): Promise<void> {
    await this.encoder.flush();
    await this.writeChunks();
    if (!this.decoderConfig) throw new Error('The browser did not make a video');
    const format = describeFormat(this.size, this.decoderConfig);
    await this.writer.finish(format, 0, this.framesAdded / FRAMES_PER_SECOND);
  }

  close(): void {
    if (this.encoder.state !== 'closed') this.encoder.close();
  }

  private async writeChunks(): Promise<void> {
    for (const chunk of this.chunks.splice(0)) {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      await this.writer.add(data, {
        time: Math.round((chunk.timestamp / MICROSECONDS) * FRAMES_PER_SECOND) / FRAMES_PER_SECOND,
        decodeTime: this.framesWritten++ / FRAMES_PER_SECOND,
        isKey: chunk.type === 'key',
      });
    }
  }
}
