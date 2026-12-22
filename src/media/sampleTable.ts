import { findBox, iterateBoxes, type Box } from './boxes.ts';

export interface VideoSample {
  /** Position in the file. */
  offset: number;
  size: number;
  /** Presentation time in seconds. */
  time: number;
  /** When the frame has to be decoded, in seconds. Differs from `time` if frames are reordered. */
  decodeTime: number;
  /** Whether decoding can start at this frame. */
  isKey: boolean;
}

export interface VideoTrack {
  codec: 'h264' | 'h265';
  /** Number of bytes that hold the length of each NAL unit. */
  nalLengthSize: number;
  width: number;
  height: number;
  /** The complete `avc1` or `hvc1` box, which describes the format of the frames. */
  sampleEntry: Uint8Array<ArrayBuffer>;
  /** Contents of the `avcC` or `hvcC` box, which a decoder needs to start. */
  decoderConfig: Uint8Array<ArrayBuffer>;
  /** In decoding order. */
  samples: VideoSample[];
}

/** Size of the fixed fields of a video sample entry, before its child boxes. */
const VISUAL_ENTRY_BYTES = 78;

function copyBytes(view: DataView, start: number, end: number): Uint8Array<ArrayBuffer> {
  return new Uint8Array(view.buffer, view.byteOffset + start, end - start).slice();
}

function readFormat(view: DataView, table: Box): Omit<VideoTrack, 'samples'> | undefined {
  const description = findBox(view, table, 'stsd');
  if (!description) return undefined;
  const entry = iterateBoxes(view, description.start + 8, description.end).next().value;
  if (!entry) return undefined;

  const children = { ...entry, start: entry.start + VISUAL_ENTRY_BYTES };
  const avc = findBox(view, children, 'avcC');
  const hevc = findBox(view, children, 'hvcC');
  const config = avc ?? hevc;
  if (!config) return undefined;
  return {
    codec: avc ? 'h264' : 'h265',
    nalLengthSize: (view.getUint8(config.start + (avc ? 4 : 21)) & 3) + 1,
    width: view.getUint16(entry.start + 24),
    height: view.getUint16(entry.start + 26),
    sampleEntry: copyBytes(view, description.start + 8, entry.end),
    decoderConfig: copyBytes(view, config.start, config.end),
  };
}

function readSizes(view: DataView, table: Box): number[] {
  const box = findBox(view, table, 'stsz');
  if (!box) return [];
  const fixedSize = view.getUint32(box.start + 4);
  const count = view.getUint32(box.start + 8);
  return Array.from(
    { length: count },
    (_, index) => fixedSize || view.getUint32(box.start + 12 + index * 4),
  );
}

function readChunkOffsets(view: DataView, table: Box): number[] {
  const small = findBox(view, table, 'stco');
  const box = small ?? findBox(view, table, 'co64');
  if (!box) return [];
  const count = view.getUint32(box.start + 4);
  return Array.from({ length: count }, (_, index) =>
    small
      ? view.getUint32(box.start + 8 + index * 4)
      : Number(view.getBigUint64(box.start + 8 + index * 8)),
  );
}

function readSampleOffsets(view: DataView, table: Box, sizes: readonly number[]): number[] {
  const box = findBox(view, table, 'stsc');
  if (!box) return [];
  const chunks = readChunkOffsets(view, table);
  const runCount = view.getUint32(box.start + 4);
  const offsets: number[] = [];

  for (let run = 0; run < runCount; run++) {
    const entry = box.start + 8 + run * 12;
    const firstChunk = view.getUint32(entry) - 1;
    const samplesPerChunk = view.getUint32(entry + 4);
    const lastChunk = run + 1 < runCount ? view.getUint32(entry + 12) - 1 : chunks.length;

    for (let chunk = firstChunk; chunk < lastChunk; chunk++) {
      let offset = chunks[chunk];
      if (offset === undefined) return offsets;
      for (let index = 0; index < samplesPerChunk && offsets.length < sizes.length; index++) {
        const size = sizes[offsets.length]!;
        offsets.push(offset);
        offset += size;
      }
    }
  }
  return offsets;
}

/** Expands a list of (sample count, value) pairs, as used by `stts` and `ctts`. */
function* readRuns(view: DataView, box: Box, signed: boolean): Generator<number> {
  const runCount = view.getUint32(box.start + 4);
  for (let run = 0; run < runCount; run++) {
    const entry = box.start + 8 + run * 8;
    const count = view.getUint32(entry);
    const value = signed ? view.getInt32(entry + 4) : view.getUint32(entry + 4);
    for (let index = 0; index < count; index++) yield value;
  }
}

interface SampleTime {
  time: number;
  decodeTime: number;
}

function readTimes(view: DataView, table: Box, timescale: number): SampleTime[] {
  const durations = findBox(view, table, 'stts');
  if (!durations) return [];
  const reordering = findBox(view, table, 'ctts');
  const shifts = reordering ? [...readRuns(view, reordering, true)] : [];

  const times: SampleTime[] = [];
  let decodeTime = 0;
  for (const duration of readRuns(view, durations, false)) {
    times.push({
      time: (decodeTime + (shifts[times.length] ?? 0)) / timescale,
      decodeTime: decodeTime / timescale,
    });
    decodeTime += duration;
  }
  return times;
}

/** Indices of the frames where decoding can start, or undefined if that is every frame. */
function readKeyFrames(view: DataView, table: Box): Set<number> | undefined {
  const box = findBox(view, table, 'stss');
  if (!box) return undefined;
  const count = view.getUint32(box.start + 4);
  return new Set(
    Array.from({ length: count }, (_, index) => view.getUint32(box.start + 8 + index * 4) - 1),
  );
}

/** Lists the frames of the first video track. `view` holds the contents of the `moov` box. */
export function readVideoTrack(view: DataView): VideoTrack | undefined {
  const movie: Box = { type: 'moov', start: 0, end: view.byteLength };
  for (const track of iterateBoxes(view, movie.start, movie.end)) {
    if (track.type !== 'trak') continue;
    const mediaHeader = findBox(view, track, 'mdia', 'mdhd');
    const table = findBox(view, track, 'mdia', 'minf', 'stbl');
    const format = table && readFormat(view, table);
    if (!mediaHeader || !table || !format) continue;

    const long = view.getUint8(mediaHeader.start) === 1;
    const timescale = view.getUint32(mediaHeader.start + (long ? 20 : 12));
    const sizes = readSizes(view, table);
    const offsets = readSampleOffsets(view, table, sizes);
    const times = readTimes(view, table, timescale);
    const keyFrames = readKeyFrames(view, table);
    const count = Math.min(sizes.length, offsets.length, times.length);

    const samples = Array.from({ length: count }, (_, index) => ({
      offset: offsets[index]!,
      size: sizes[index]!,
      ...times[index]!,
      isKey: keyFrames?.has(index) ?? true,
    }));
    return { ...format, samples };
  }
  return undefined;
}
