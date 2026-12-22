import type { CameraId } from './cameras.ts';
import type { Clip, SourceFile } from './clip.ts';
import type { WallTime } from './wallTime.ts';

/** What a video file says about itself. */
export interface MediaInfo {
  /** Recording start in UTC milliseconds, whole seconds only. */
  createdAt?: number;
  /** Length in seconds. */
  duration: number;
}

export interface CameraTrack {
  source: SourceFile;
  /** Seconds between the start of the segment and the first frame of this camera. */
  offset: number;
  duration: number;
}

export interface TimelineSegment {
  /** Seconds since the start of the timeline. */
  start: number;
  duration: number;
  tracks: ReadonlyMap<CameraId, CameraTrack>;
}

export interface TimeRange {
  start: number;
  end: number;
}

/** All segments of a clip on one real-time axis, in seconds since the first frame. */
export interface Timeline {
  startTime: WallTime;
  duration: number;
  segments: readonly TimelineSegment[];
  /** Stretches without footage between the segments. */
  gaps: readonly TimeRange[];
  /** Moment of the event, limited to the range of the timeline. */
  eventAt?: number;
}

const QUARTER_HOUR_MS = 15 * 60_000;
/** Further apart than this, the clock in the file is not trusted. */
const MAX_CLOCK_DIFFERENCE_MS = 60_000;
/** Cameras normally stop together. A larger difference means that one of the files was cut short. */
const MAX_DURATION_SPREAD = 3;
/** Shorter pauses are rounding noise in the start times. */
const MIN_GAP_SECONDS = 0.25;
/** Lead-in when jumping to an event, so the viewer sees what led up to it. */
const EVENT_LEAD_SECONDS = 5;

function median(values: readonly number[]): number {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

/**
 * Start of a recording in wall-clock time. The time inside the file is more reliable than the file
 * name but is in UTC, so the name provides the time zone.
 */
function recordingStart(namedStart: WallTime, info: MediaInfo): WallTime {
  if (info.createdAt === undefined) return namedStart;
  const zoneOffset = Math.round((namedStart - info.createdAt) / QUARTER_HOUR_MS) * QUARTER_HOUR_MS;
  const start = info.createdAt + zoneOffset;
  return Math.abs(start - namedStart) <= MAX_CLOCK_DIFFERENCE_MS ? start : namedStart;
}

interface Recording {
  camera: CameraId;
  source: SourceFile;
  start: WallTime;
  duration: number;
}

interface PlacedSegment {
  start: WallTime;
  duration: number;
  tracks: Map<CameraId, CameraTrack>;
}

/**
 * Cameras of one segment start up to 1.5 seconds apart but stop at the same moment, so they are
 * lined up by their ends. The recorded start times only have a resolution of one second.
 */
function placeSegment(recordings: readonly Recording[]): PlacedSegment {
  const durations = recordings.map((recording) => recording.duration);
  const longest = Math.max(...durations);
  const stopTogether = longest - Math.min(...durations) <= MAX_DURATION_SPREAD;

  if (stopTogether) {
    const end = median(recordings.map(({ start, duration }) => start + duration * 1000));
    const tracks = recordings.map(({ camera, source, duration }): [CameraId, CameraTrack] => [
      camera,
      { source, duration, offset: longest - duration },
    ]);
    return { start: end - longest * 1000, duration: longest, tracks: new Map(tracks) };
  }

  const start = Math.min(...recordings.map((recording) => recording.start));
  const tracks = recordings.map((recording): [CameraId, CameraTrack] => {
    const { camera, source, duration } = recording;
    return [camera, { source, duration, offset: (recording.start - start) / 1000 }];
  });
  const end = Math.max(...tracks.map(([, track]) => track.offset + track.duration));
  return { start, duration: end, tracks: new Map(tracks) };
}

/** Files missing from `media` could not be read and are left out. */
export function buildTimeline(
  clip: Clip,
  media: ReadonlyMap<SourceFile, MediaInfo>,
): Timeline | undefined {
  const placed: PlacedSegment[] = [];
  for (const segment of clip.segments) {
    const recordings: Recording[] = [];
    for (const [camera, source] of segment.cameras) {
      const info = media.get(source);
      if (!info || !(info.duration > 0)) continue;
      const start = recordingStart(segment.namedStart, info);
      recordings.push({ camera, source, start, duration: info.duration });
    }
    if (recordings.length > 0) placed.push(placeSegment(recordings));
  }

  const first = placed.toSorted((a, b) => a.start - b.start)[0];
  if (!first) return undefined;

  const segments: TimelineSegment[] = [];
  const gaps: TimeRange[] = [];
  let end = 0;
  for (const { start: startTime, duration, tracks } of placed.toSorted(
    (a, b) => a.start - b.start,
  )) {
    let start = (startTime - first.start) / 1000;
    if (start - end >= MIN_GAP_SECONDS) gaps.push({ start: end, end: start });
    else start = end;
    segments.push({ start, duration, tracks });
    end = start + duration;
  }

  const eventTime = clip.event?.time;
  const eventAt =
    eventTime === undefined
      ? undefined
      : Math.min(Math.max((eventTime - first.start) / 1000, 0), end);

  return { startTime: first.start, duration: end, segments, gaps, eventAt };
}

export interface TimelinePosition {
  /** Seconds since the start of the timeline. */
  time: number;
  segmentIndex: number;
}

/** Stay this far from the end of a segment, so its last frame is shown and not the next segment. */
const BEFORE_GAP_SECONDS = 0.1;

/** Finds the segment at a given time. For a time in a gap, `inGap` picks the footage around it. */
export function locate(
  timeline: Timeline,
  time: number,
  inGap: 'before' | 'after' = 'after',
): TimelinePosition {
  const { segments, duration } = timeline;
  const clamped = Math.min(Math.max(time, 0), duration);
  const index = segments.findIndex((segment) => clamped < segment.start + segment.duration);
  if (index === -1) return { time: duration, segmentIndex: segments.length - 1 };

  const { start } = segments[index]!;
  const previous = segments[index - 1];
  if (clamped < start && inGap === 'before' && previous) {
    return {
      time: previous.start + previous.duration - BEFORE_GAP_SECONDS,
      segmentIndex: index - 1,
    };
  }
  return { time: Math.max(clamped, start), segmentIndex: index };
}

/** Where to start watching for the event, or undefined if the clip has none. */
export function eventLeadIn(timeline: Timeline): number | undefined {
  if (timeline.eventAt === undefined) return undefined;
  return Math.max(0, timeline.eventAt - EVENT_LEAD_SECONDS);
}
