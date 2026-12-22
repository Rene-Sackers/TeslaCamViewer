import { afterEach, expect, it, vi } from 'vitest';
import type { VideoTrack } from '../media/sampleTable.ts';
import { codecName, FrameSource } from './FrameSource.ts';

const FRAME_COUNT = 40;
const FRAMES_PER_SECOND = 10;
/** Pictures a decoder keeps back until it knows that no earlier one follows. */
const DELAY = 8;

/** Like decoders in hardware, this one stops while all its picture buffers are in use. */
function limitedDecoder(buffers: number) {
  return class {
    state = 'configured';
    decodeQueueSize = 0;
    ondequeue = () => {};
    private readonly waiting: number[] = [];
    private inUse = 0;
    private isFlushing = false;
    private flushed = () => {};
    private readonly output: (frame: VideoFrame) => void;

    constructor({ output }: VideoDecoderInit) {
      this.output = output;
    }

    configure() {}

    decode({ timestamp }: { timestamp: number }) {
      this.waiting.push(timestamp);
      queueMicrotask(() => this.work());
    }

    flush() {
      this.isFlushing = true;
      queueMicrotask(() => this.work());
      return new Promise<void>((resolve) => (this.flushed = resolve));
    }

    close() {
      this.state = 'closed';
    }

    private work() {
      while (this.waiting.length > (this.isFlushing ? 0 : DELAY) && this.inUse < buffers) {
        this.inUse++;
        const close = () => {
          this.inUse--;
          queueMicrotask(() => this.work());
        };
        this.output({ timestamp: this.waiting.shift()!, close } as unknown as VideoFrame);
      }
      if (this.isFlushing && this.waiting.length === 0) this.flushed();
    }
  };
}

afterEach(() => void vi.unstubAllGlobals());

it('names the video format', () => {
  const h264 = Uint8Array.from([1, 0x64, 0, 0x0a]);
  expect(codecName({ codec: 'h264', decoderConfig: h264 })).toBe('avc1.64000a');
  const h265 = Uint8Array.from([1, 1, 0x60, 0, 0, 0, 0xb0, 0, 0, 0, 0, 0, 153]);
  expect(codecName({ codec: 'h265', decoderConfig: h265 })).toBe('hvc1.1.6.L153.b0');
});

it('reaches the last frame when the decoder waits for frames to be closed', async () => {
  vi.stubGlobal('VideoDecoder', limitedDecoder(4));
  vi.stubGlobal(
    'EncodedVideoChunk',
    class {
      readonly timestamp: number;
      constructor({ timestamp }: EncodedVideoChunkInit) {
        this.timestamp = timestamp;
      }
    },
  );
  const track: VideoTrack = {
    codec: 'h264',
    width: 16,
    height: 16,
    decoderConfig: Uint8Array.of(1, 100, 0, 10),
    sampleEntry: new Uint8Array(),
    samples: Array.from({ length: FRAME_COUNT }, (_, index) => ({
      offset: index,
      size: 1,
      time: index / FRAMES_PER_SECOND,
      decodeTime: index / FRAMES_PER_SECOND,
      isKey: index === 0,
    })),
  } as VideoTrack;
  const source = new FrameSource(new Blob([new Uint8Array(FRAME_COUNT)]), track, 0, 4);

  const shown: number[] = [];
  for (let index = 0; index < FRAME_COUNT; index++) {
    shown.push((await source.frameAt(index / FRAMES_PER_SECOND))!.timestamp);
  }
  source.close();

  expect(shown).toEqual(track.samples.map(({ time }) => Math.round(time * 1_000_000)));
}, 2000);
