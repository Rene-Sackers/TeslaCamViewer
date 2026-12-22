import { useEffect, useState, useSyncExternalStore } from 'react';
import type { CameraId } from '../domain/cameras.ts';
import type { Timeline } from '../domain/timeline.ts';
import { PlaybackEngine, type PlaybackState } from './PlaybackEngine.ts';

/** Creates a playback engine that lives as long as the component shows this timeline. */
export function usePlaybackEngine(
  timeline: Timeline,
  cameras: readonly CameraId[],
  startAt = 0,
): PlaybackEngine | undefined {
  const [engine, setEngine] = useState<PlaybackEngine>();
  useEffect(() => {
    const created = new PlaybackEngine(timeline, cameras, startAt);
    // The engine owns video elements and must be disposed, so it can only be created in an effect.
    // oxlint-disable-next-line react/set-state-in-effect
    setEngine(created);
    return () => created.dispose();
  }, [timeline, cameras, startAt]);
  return engine;
}

export function usePlaybackState(engine: PlaybackEngine): PlaybackState {
  return useSyncExternalStore(engine.subscribe, engine.getState);
}

const UPDATES_PER_SECOND = 20;

/** Current time in seconds, rounded down so that components do not render on every frame. */
export function usePlaybackTime(engine: PlaybackEngine): number {
  return useSyncExternalStore(
    engine.subscribeTime,
    () => Math.floor(engine.time * UPDATES_PER_SECOND) / UPDATES_PER_SECOND,
  );
}
