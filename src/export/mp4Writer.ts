import type { Output } from './output.ts';

/** Units per second. Holds the times of the car (10000) and of common frame rates exactly. */
const TIMESCALE = 90_000;
const FLUSH_BYTES = 4 * 1024 * 1024;
const IDENTITY_MATRIX = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000];
const LANGUAGE_UNDETERMINED = 0x55c40000;

type Bytes = Uint8Array<ArrayBuffer>;

export interface VideoFormat {
  width: number;
  height: number;
  /** The complete `avc1` or `hvc1` box. */
  sampleEntry: Bytes;
}

export interface FrameInfo {
  /** Times in seconds. Only the differences between frames matter. */
  time: number;
  decodeTime: number;
  isKey: boolean;
}

interface WrittenFrame {
  offset: number;
  size: number;
  time: number;
  decodeTime: number;
  isKey: boolean;
}

function concat(parts: readonly Uint8Array[]): Bytes {
  const result = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

/** 32-bit numbers. Negative ones are stored as two's complement. */
function packed(values: readonly number[]): Bytes {
  const view = new DataView(new ArrayBuffer(values.length * 4));
  for (const [index, value] of values.entries()) view.setUint32(index * 4, value);
  return new Uint8Array(view.buffer);
}

export function numbers(...values: number[]): Bytes {
  return packed(values);
}

export function text(value: string): Bytes {
  return Uint8Array.from(value, (character) => character.charCodeAt(0));
}

export function box(type: string, ...contents: Uint8Array[]): Bytes {
  const size = contents.reduce((sum, part) => sum + part.length, 8);
  return concat([numbers(size), text(type), ...contents]);
}

/** `ftyp`, followed by the header of the box with all frames, whose size is only known at the end. */
function fileStart(dataSize: number): Bytes {
  return concat([
    box('ftyp', text('isom'), numbers(0x200), text('isomiso2mp41')),
    numbers(1),
    text('mdat'),
    numbers(Math.floor(dataSize / 2 ** 32), dataSize % 2 ** 32),
  ]);
}
/** Size of the header of the `mdat` box, which counts towards the size of that box. */
const DATA_HEADER_BYTES = 16;

/** Combines equal values in a row into (count, value) pairs. */
function runs(values: readonly number[]): number[] {
  const result: number[] = [];
  for (const value of values) {
    if (result.at(-1) === value) result[result.length - 2]!++;
    else result.push(1, value);
  }
  return result;
}

function sampleTable(frames: readonly WrittenFrame[], end: number, format: VideoFormat): Bytes {
  const durations = frames.map(({ decodeTime }, index) =>
    Math.max(0, (frames[index + 1]?.decodeTime ?? end) - decodeTime),
  );
  // Follows the durations rather than `decodeTime`, as that is what players do.
  let decodeTime = frames[0]!.decodeTime;
  const shifts = frames.map(({ time }, index) => {
    const shift = time - decodeTime;
    decodeTime += durations[index]!;
    return shift;
  });
  const keys = frames.flatMap(({ isKey }, index) => (isKey ? index + 1 : []));
  const durationRuns = runs(durations);
  const shiftRuns = runs(shifts);

  return box(
    'stbl',
    box('stsd', numbers(0, 1), format.sampleEntry),
    box('stts', numbers(0, durationRuns.length / 2), packed(durationRuns)),
    ...(shifts.some((shift) => shift !== 0)
      ? [box('ctts', numbers(0x01000000, shiftRuns.length / 2), packed(shiftRuns))]
      : []),
    box('stss', numbers(0, keys.length), packed(keys)),
    // Every chunk holds one frame.
    box('stsc', numbers(0, 1, 1, 1, 1)),
    box('stsz', numbers(0, 0, frames.length), packed(frames.map(({ size }) => size))),
    box(
      'co64',
      numbers(0, frames.length),
      packed(frames.flatMap(({ offset }) => [Math.floor(offset / 2 ** 32), offset % 2 ** 32])),
    ),
  );
}

function movie(
  frames: readonly WrittenFrame[],
  start: number,
  end: number,
  format: VideoFormat,
): Bytes {
  const first = frames[0]!.decodeTime;
  const shown = end - start;
  const header = box(
    'mvhd',
    numbers(0, 0, 0, TIMESCALE, shown, 0x10000, 0x01000000, 0, 0),
    numbers(...IDENTITY_MATRIX, 0, 0, 0, 0, 0, 0, 2),
  );
  const trackHeader = box(
    'tkhd',
    numbers(3, 0, 0, 1, 0, shown, 0, 0, 0, 0),
    numbers(...IDENTITY_MATRIX, format.width * 0x10000, format.height * 0x10000),
  );
  // Tells players to skip the frames that are only there to decode the ones after them.
  const edits = box('edts', box('elst', numbers(0, 1, shown, start - first, 0x10000)));
  const media = box(
    'mdia',
    box('mdhd', numbers(0, 0, 0, TIMESCALE, end - first, LANGUAGE_UNDETERMINED)),
    box('hdlr', numbers(0, 0), text('vide'), numbers(0, 0, 0), text('\0')),
    box(
      'minf',
      box('vmhd', numbers(1, 0, 0)),
      box('dinf', box('dref', numbers(0, 1), box('url ', numbers(1)))),
      sampleTable(frames, end, format),
    ),
  );
  return box('moov', header, box('trak', trackHeader, edits, media));
}

/** Writes an MP4 file with one video track, while keeping only a small part of it in memory. */
export class Mp4Writer {
  private readonly output: Output;
  private readonly frames: WrittenFrame[] = [];
  private pending: Bytes[] = [fileStart(0)];
  private pendingBytes = this.pending[0]!.length;
  private position = this.pendingBytes;

  constructor(output: Output) {
    this.output = output;
  }

  /** Frames have to be added in decoding order. The data must not change afterwards. */
  async add(data: Bytes, { time, decodeTime, isKey }: FrameInfo): Promise<void> {
    this.frames.push({
      offset: this.position,
      size: data.length,
      // Rounding the times, not the durations, keeps errors from adding up.
      time: Math.round(time * TIMESCALE),
      decodeTime: Math.round(decodeTime * TIMESCALE),
      isKey,
    });
    await this.write(data);
  }

  /** `start` and `end` are the times between which the video is shown. */
  async finish(format: VideoFormat, start: number, end: number): Promise<void> {
    if (this.frames.length === 0) throw new Error('There is no video in this section');
    const dataSize = this.position - fileStart(0).length + DATA_HEADER_BYTES;
    const [from, to] = [Math.round(start * TIMESCALE), Math.round(end * TIMESCALE)];
    await this.write(movie(this.frames, from, to, format));
    await this.flush();
    await this.output.finish(fileStart(dataSize));
  }

  private async write(data: Bytes): Promise<void> {
    this.pending.push(data);
    this.pendingBytes += data.length;
    this.position += data.length;
    if (this.pendingBytes >= FLUSH_BYTES) await this.flush();
  }

  private async flush(): Promise<void> {
    const data = new Blob(this.pending);
    this.pending = [];
    this.pendingBytes = 0;
    await this.output.append(data);
  }
}
