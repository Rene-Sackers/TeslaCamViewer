import { useEffect, useState } from 'react';
import { forEachLimited } from '../concurrency.ts';
import type { Clip, SourceFile } from '../domain/clip.ts';
import { buildTimeline, type MediaInfo, type Timeline } from '../domain/timeline.ts';
import { isPlayableMp4, readMediaInfo } from '../media/mp4File.ts';

const PARALLEL_FILES = 12;

export type TimelineState =
  | { status: 'loading' }
  | { status: 'locked' }
  | { status: 'unreadable' }
  | { status: 'ready'; timeline: Timeline };

async function readTimeline(clip: Clip, signal: AbortSignal): Promise<Timeline | undefined> {
  const media = new Map<SourceFile, MediaInfo>();
  const sources = clip.segments.flatMap((segment) => [...segment.cameras.values()]);
  await forEachLimited(
    sources,
    PARALLEL_FILES,
    async (source) => {
      try {
        const info = await readMediaInfo(await source.open());
        if (info) media.set(source, info);
      } catch (error) {
        console.warn(`Could not read ${source.path}`, error);
      }
    },
    signal,
  );
  return buildTimeline(clip, media);
}

/** Tells an encrypted clip from a damaged one. */
async function isLocked(clip: Clip): Promise<boolean> {
  const video = clip.segments[0]?.cameras.values().next().value;
  try {
    return video !== undefined && !(await isPlayableMp4(await video.open()));
  } catch {
    return false;
  }
}

async function readState(clip: Clip, signal: AbortSignal): Promise<TimelineState> {
  const timeline = await readTimeline(clip, signal);
  if (timeline) return { status: 'ready', timeline };
  return { status: (await isLocked(clip)) ? 'locked' : 'unreadable' };
}

/** Reads the exact timing of a clip from its files. Use a new component instance for each clip. */
export function useTimeline(clip: Clip): TimelineState {
  const [state, setState] = useState<TimelineState>({ status: 'loading' });
  useEffect(() => {
    const reading = new AbortController();
    void readState(clip, reading.signal).then((next) => {
      if (!reading.signal.aborted) setState(next);
    });
    return () => reading.abort();
  }, [clip]);
  return state;
}
