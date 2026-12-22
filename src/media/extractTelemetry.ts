import type { TelemetrySample } from '../domain/telemetry.ts';
import { locateMovie, readRange } from './mp4File.ts';
import { readVideoTrack } from './sampleTable.ts';
import { decodeFrame } from './seiTelemetry.ts';

/** The driving data sits in front of the picture, so the start of each frame is enough. */
const FRAME_PREFIX_BYTES = 512;
/** Reading many small ranges one by one is slow, reading all at once floods the disk. */
const PARALLEL_READS = 24;

/** Reads the driving data of every frame. The list is empty for footage of a parked car. */
export async function extractTelemetry(file: Blob): Promise<TelemetrySample[]> {
  const movie = await locateMovie(file);
  if (!movie) return [];
  const track = readVideoTrack(await readRange(file, movie.start, movie.end));
  if (!track) return [];

  const results: (TelemetrySample | undefined)[] = Array.from({ length: track.samples.length });
  let next = 0;
  const readFrames = async () => {
    while (next < track.samples.length) {
      const index = next++;
      const { offset, size, time } = track.samples[index]!;
      const frame = await readRange(file, offset, offset + Math.min(size, FRAME_PREFIX_BYTES));
      const data = decodeFrame(frame, track);
      if (data) results[index] = { time, ...data };
    }
  };
  await Promise.all(Array.from({ length: PARALLEL_READS }, readFrames));

  return results.filter((sample) => sample !== undefined).toSorted((a, b) => a.time - b.time);
}
