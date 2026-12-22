import type { CameraId } from '../domain/cameras.ts';
import type { SourceFile } from '../domain/clip.ts';
import type { TimeRange, Timeline, TimelineSegment } from '../domain/timeline.ts';

export interface ExportPart<Source> {
  camera: CameraId;
  source: Source;
  /** Position in the file at the start of the piece. Negative if the camera starts later. */
  position: number;
}

/** An uninterrupted stretch of footage, from one file per camera. */
export interface ExportPiece<Source = SourceFile> {
  /** Position in the exported video. */
  start: number;
  duration: number;
  parts: readonly ExportPart<Source>[];
}

/** The time in which at least one of the cameras was recording. */
function recordedRange(
  segment: TimelineSegment,
  cameras: readonly CameraId[],
): TimeRange | undefined {
  const tracks = cameras.flatMap((camera) => segment.tracks.get(camera) ?? []);
  if (tracks.length === 0) return undefined;
  return {
    start: segment.start + Math.min(...tracks.map((track) => track.offset)),
    end: segment.start + Math.max(...tracks.map((track) => track.offset + track.duration)),
  };
}

/** Lists the footage in a section of the timeline, one after the other without the gaps. */
export function planExport(
  timeline: Timeline,
  section: TimeRange,
  cameras: readonly CameraId[],
): ExportPiece[] {
  const pieces: ExportPiece[] = [];
  let end = 0;
  for (const segment of timeline.segments) {
    const recorded = recordedRange(segment, cameras);
    if (!recorded) continue;
    const from = Math.max(section.start, recorded.start);
    const duration = Math.min(section.end, recorded.end) - from;
    if (duration <= 0) continue;

    const parts = cameras.flatMap((camera) => {
      const track = segment.tracks.get(camera);
      if (!track) return [];
      return { camera, source: track.source, position: from - segment.start - track.offset };
    });
    pieces.push({ start: end, duration, parts });
    end += duration;
  }
  return pieces;
}

export function planDuration(pieces: readonly ExportPiece<unknown>[]): number {
  return pieces.reduce((sum, piece) => sum + piece.duration, 0);
}
