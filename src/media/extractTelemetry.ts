import type { TelemetrySample } from '../domain/telemetry.ts';
import { locateMovie, readRange } from './mp4File.ts';
import { readVideoTrack, type VideoSample } from './sampleTable.ts';
import { decodeFrame } from './seiTelemetry.ts';

/** The driving data sits in front of the picture, so the start of each frame is enough. */
const FRAME_PREFIX_BYTES = 512;
/** Every read has a fixed cost, so one large block is much faster than a small read per frame. */
const BLOCK_BYTES = 4 * 1024 * 1024;
/** One frame in this many is checked first, so footage of a parked car is skipped quickly. */
const PROBE_INTERVAL = 30;

/** Gives the first bytes of each frame. Frames are expected in the order of the file. */
async function* readFrameStarts(
  file: Blob,
  frames: readonly VideoSample[],
): AsyncGenerator<{ time: number; bytes: DataView }> {
  let block = new DataView(new ArrayBuffer(0));
  let blockStart = 0;
  for (const { offset, size, time } of frames) {
    const length = Math.min(size, FRAME_PREFIX_BYTES);
    if (offset < blockStart || offset + length > blockStart + block.byteLength) {
      block = await readRange(file, offset, offset + BLOCK_BYTES);
      blockStart = offset;
      // A file that was cut short ends before the frames it promises.
      if (block.byteLength < length) return;
    }
    yield { time, bytes: new DataView(block.buffer, offset - blockStart, length) };
  }
}

/** Reads the driving data of every frame. The list is empty for footage of a parked car. */
export async function extractTelemetry(file: Blob): Promise<TelemetrySample[]> {
  const movie = await locateMovie(file);
  if (!movie) return [];
  const track = readVideoTrack(await readRange(file, movie.start, movie.end));
  if (!track) return [];

  const probe = track.samples.filter((_, index) => index % PROBE_INTERVAL === 0);
  const probed = await Promise.all(
    probe.map(({ offset, size }) =>
      readRange(file, offset, offset + Math.min(size, FRAME_PREFIX_BYTES)),
    ),
  );
  if (!probed.some((bytes) => decodeFrame(bytes, track))) return [];

  const samples: TelemetrySample[] = [];
  for await (const { time, bytes } of readFrameStarts(file, track.samples)) {
    const data = decodeFrame(bytes, track);
    if (data) samples.push({ time, ...data });
  }
  return samples.toSorted((a, b) => a.time - b.time);
}
