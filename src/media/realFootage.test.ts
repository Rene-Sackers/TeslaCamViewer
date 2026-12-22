import { existsSync, globSync, openAsBlob } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { clipsFromFolder, groupFolders } from '../domain/buildClips.ts';
import type { Clip, SourceFile } from '../domain/clip.ts';
import { parseEvent } from '../domain/event.ts';
import { buildTimeline, type MediaInfo } from '../domain/timeline.ts';
import { planDuration, planExport } from '../export/exportPlan.ts';
import { exportVideo } from '../export/exportVideo.ts';
import { BlobOutput } from '../export/output.ts';
import { loadTrack } from '../export/samples.ts';
import { extractTelemetry } from './extractTelemetry.ts';
import { readMediaInfo } from './mp4File.ts';

/** Sanity checks on real, unencrypted clips. Put your own in `data`, which git ignores. */
const ROOT = 'data/TeslaCam';

const sources: SourceFile[] = existsSync(ROOT)
  ? globSync(`${ROOT}/**/*.*`).map((path) => ({
      path: path.replaceAll('\\', '/').replace('data/', ''),
      open: async () => (await openAsBlob(path)) as File,
    }))
  : [];

const clips: Clip[] = [];
for (const folder of groupFolders(sources)) {
  const event = folder.eventFile && parseEvent(await (await folder.eventFile.open()).text());
  clips.push(...clipsFromFolder(folder, event));
}

async function timelineOf(clip: Clip) {
  const media = new Map<SourceFile, MediaInfo>();
  for (const file of clip.segments.flatMap((segment) => [...segment.cameras.values()])) {
    const info = await readMediaInfo(await file.open());
    if (info) media.set(file, info);
  }
  return buildTimeline(clip, media)!;
}

describe.skipIf(clips.length === 0)('real footage', () => {
  it.each(clips.map((clip) => [clip.id, clip] as const))(
    'builds a timeline for %s',
    async (_, clip) => {
      const { segments, gaps, duration, eventAt } = await timelineOf(clip);
      expect(segments).toHaveLength(clip.segments.length);
      expect(gaps.length).toBeLessThan(segments.length);
      expect(Math.max(0, ...gaps.map((gap) => gap.end - gap.start))).toBeLessThan(30);
      expect(eventAt !== undefined).toBe(clip.event?.time !== undefined);
      expect(eventAt ?? 0).toBeLessThanOrEqual(duration);
      for (const track of segments.flatMap((segment) => [...segment.tracks.values()])) {
        expect(track.offset).toBeGreaterThanOrEqual(0);
        expect(track.offset).toBeLessThan(3);
      }
    },
  );

  it.each(clips.map((clip) => [clip.id, clip] as const))(
    'reads driving data of %s',
    async (_, clip) => {
      const file = clip.segments.at(-1)!.cameras.values().next().value!;
      const samples = await extractTelemetry(await file.open());
      for (const [index, sample] of samples.entries()) {
        expect(sample.time).toBeGreaterThanOrEqual(samples[index - 1]?.time ?? 0);
        expect(Math.abs(sample.speed)).toBeLessThan(90);
        expect(Math.abs(sample.longitudinalG)).toBeLessThan(3);
        expect(sample.accelerator).toBeLessThanOrEqual(100);
      }
    },
  );

  it.each(clips.filter((clip) => clip.segments.length > 1).map((clip) => [clip.id, clip] as const))(
    'joins two files of %s without driving data',
    async (_, clip) => {
      const timeline = await timelineOf(clip);
      const second = timeline.segments[1]!;
      const section = { start: second.start - 5.3, end: second.start + 5 };
      const plan = planExport(timeline, section, [clip.cameras[0]!]);
      const pieces = await Promise.all(
        plan.map(async (piece) => ({
          ...piece,
          parts: await Promise.all(
            piece.parts.map(async (part) => ({ ...part, source: await part.source.open() })),
          ),
        })),
      );
      const output = new BlobOutput();
      await exportVideo(pieces, output, {
        signal: new AbortController().signal,
        onProgress: () => {},
      });

      const { samples } = await loadTrack(output.result);
      expect((await readMediaInfo(output.result))!.duration).toBeCloseTo(planDuration(plan), 3);
      expect(samples[0]!.isKey).toBe(true);
      expect(samples.length).toBeGreaterThan(200);
      expect(samples.at(-1)!.offset + samples.at(-1)!.size).toBeLessThan(output.result.size);
      expect(await extractTelemetry(output.result)).toEqual([]);
    },
  );
});
