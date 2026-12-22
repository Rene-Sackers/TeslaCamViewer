import type { TimeRange } from './timeline.ts';

/** A section shorter than this is hardly a video, and its two handles would be hard to tell apart. */
export const MIN_SELECTION_SECONDS = 1;

/** The start stops short of the end. In a clip shorter than the minimum it stays at 0. */
export function moveStart(selection: TimeRange, time: number): TimeRange {
  const start = Math.max(0, Math.min(time, selection.end - MIN_SELECTION_SECONDS));
  return { start, end: selection.end };
}

/** The end stops short of the start. It never passes the clip, even if that makes it too short. */
export function moveEnd(selection: TimeRange, time: number, duration: number): TimeRange {
  const end = Math.min(duration, Math.max(time, selection.start + MIN_SELECTION_SECONDS));
  return { start: selection.start, end };
}
