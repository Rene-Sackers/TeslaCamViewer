import type { CameraId } from './cameras.ts';
import type { ClipEvent } from './event.ts';
import type { WallTime } from './wallTime.ts';

export type ClipType = 'saved' | 'sentry' | 'recent';

/** A file in the chosen folder. Opening is deferred, because folders can hold thousands of files. */
export interface SourceFile {
  /** Path relative to the chosen folder, including the name of that folder. */
  path: string;
  open(): Promise<File>;
}

/** The recordings of all cameras for one stretch of about a minute. */
export interface ClipSegment {
  /** Start according to the file name, which can be several seconds off. */
  namedStart: WallTime;
  cameras: ReadonlyMap<CameraId, SourceFile>;
}

/** One entry in the clip list: an event folder, or an uninterrupted stretch of RecentClips. */
export interface Clip {
  id: string;
  type: ClipType;
  /** The event time if known, otherwise the start of the footage. */
  time: WallTime;
  segments: readonly ClipSegment[];
  /** Every camera that occurs in at least one segment, in display order. */
  cameras: readonly CameraId[];
  event?: ClipEvent;
  thumbnail?: SourceFile;
  /** Everything that belongs to this clip only, and goes when it is deleted. */
  files: readonly SourceFile[];
  /**
   * Set while only the name of the event folder is known. Reads the folder and returns the complete
   * clip, or nothing if there are no videos in it.
   */
  readDetails?: () => Promise<Clip | undefined>;
  /** Why the folder of this clip could not be read. Such a clip has no videos or files. */
  problem?: string;
}

/** Whether the videos and the event of this clip are still unknown. */
export function isPending(clip: Clip): boolean {
  return clip.readDetails !== undefined;
}

/** Length of a full segment, used until the real duration has been read from the files. */
export const NOMINAL_SEGMENT_SECONDS = 60;

/** Approximate length in seconds, from file names only. */
export function estimateDuration(clip: Clip): number {
  const first = clip.segments[0];
  const last = clip.segments.at(-1);
  if (!first || !last) return 0;
  return (last.namedStart - first.namedStart) / 1000 + NOMINAL_SEGMENT_SECONDS;
}
