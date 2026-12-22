import { useEffect, useState } from 'react';
import { forEachLimited } from '../concurrency.ts';
import type { Clip, SourceFile } from '../domain/clip.ts';
import { buildTimeline, type MediaInfo, type Timeline } from '../domain/timeline.ts';
import { readMediaInfo } from '../media/mp4File.ts';

const PARALLEL_FILES = 12;

export type TimelineState =
  { status: 'loading' } | { status: 'unreadable' } | { status: 'ready'; timeline: Timeline };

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

/** Reads the exact timing of a clip from its files. Use a new component instance for each clip. */
export function useTimeline(clip: Clip): TimelineState {
  const [state, setState] = useState<TimelineState>({ status: 'loading' });
  useEffect(() => {
    const reading = new AbortController();
    void readTimeline(clip, reading.signal).then((timeline) => {
      if (reading.signal.aborted) return;
      setState(timeline ? { status: 'ready', timeline } : { status: 'unreadable' });
    });
    return () => reading.abort();
  }, [clip]);
  return state;
}
