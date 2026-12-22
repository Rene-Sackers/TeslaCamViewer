import type { TelemetrySample } from '../domain/telemetry.ts';
import { forEachLimited } from '../concurrency.ts';
import { locateMovie, readRange } from './mp4File.ts';
import { readVideoTrack, type VideoSample } from './sampleTable.ts';
import { decodeFrame } from './seiTelemetry.ts';

/** The driving data sits in front of the picture, so the start of each frame is enough. */
const FRAME_PREFIX_BYTES = 512;
/** Reading many small ranges one by one is slow, reading all at once floods the disk. */
const PARALLEL_READS = 24;
/** One frame in this many is checked first, so footage of a parked car is skipped quickly. */
const PROBE_INTERVAL = 30;

/** Reads the driving data of every frame. The list is empty for footage of a parked car. */
export async function extractTelemetry(file: Blob): Promise<TelemetrySample[]> {
  const movie = await locateMovie(file);
  if (!movie) return [];
  const track = readVideoTrack(await readRange(file, movie.start, movie.end));
  if (!track) return [];

  const readFrames = async (frames: readonly VideoSample[]): Promise<TelemetrySample[]> => {
    const results: TelemetrySample[] = [];
    await forEachLimited(frames, PARALLEL_READS, async ({ offset, size, time }) => {
      const frame = await readRange(file, offset, offset + Math.min(size, FRAME_PREFIX_BYTES));
      const data = decodeFrame(frame, track);
      if (data) results.push({ time, ...data });
    });
    return results;
  };

  const probe = track.samples.filter((_, index) => index % PROBE_INTERVAL === 0);
  if ((await readFrames(probe)).length === 0) return [];
  return (await readFrames(track.samples)).toSorted((a, b) => a.time - b.time);
}
