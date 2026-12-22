import { planDuration } from './exportPlan.ts';
import type { ExportJob } from './exportVideo.ts';
import { SampleReader, samplesBetween } from './samples.ts';
import { stripMetadata } from './stripMetadata.ts';

/** Joins the footage of one camera without decoding it, so there is no loss of quality. */
export async function copyFrames(job: ExportJob): Promise<void> {
  const { pieces, tracks, writer, signal, onProgress } = job;
  const total = planDuration(pieces);

  for (const { start, duration, parts } of pieces) {
    const { source, position } = parts[0]!;
    const track = tracks.get(source)!;
    const reader = new SampleReader(source);
    const shift = start - position;
    for (const sample of samplesBetween(track.samples, position, position + duration)) {
      signal.throwIfAborted();
      await writer.add(stripMetadata(await reader.read(sample), track), {
        time: sample.time + shift,
        decodeTime: sample.decodeTime + shift,
        isKey: sample.isKey,
      });
      onProgress(Math.max(0, sample.time + shift) / total);
    }
  }
  await writer.finish(tracks.values().next().value!, 0, total);
}
