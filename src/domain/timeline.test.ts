import { describe, expect, it } from 'vitest';
import { clipsFromFolder, groupFolders } from './buildClips.ts';
import type { SourceFile } from './clip.ts';
import { fakeSegment } from './testing.ts';
import { buildTimeline, eventLeadIn, locate, type MediaInfo } from './timeline.ts';
import { parseWallTime } from './wallTime.ts';

const FOLDER = 'TeslaCam/SavedClips/2026-07-01_10-02-10';
const HOUR = 3_600_000;

interface Recording {
  stamp: string;
  /** Wall-clock start according to the file, if it differs from the name. */
  recorded?: string;
  durations: Record<string, number | undefined>;
}

function timelineOf(recordings: Recording[], eventTime?: string) {
  const media = new Map<SourceFile, MediaInfo>();
  const files = recordings.flatMap(({ stamp, recorded, durations }) => {
    const segment = fakeSegment(FOLDER, stamp, Object.keys(durations));
    for (const [index, duration] of Object.values(durations).entries()) {
      // The car is two hours ahead of UTC.
      const createdAt = parseWallTime(recorded ?? stamp)! - 2 * HOUR;
      if (duration !== undefined) media.set(segment[index]!, { createdAt, duration });
    }
    return segment;
  });
  const time = eventTime ? parseWallTime(eventTime) : undefined;
  return buildTimeline(clipsFromFolder(groupFolders(files)[0]!, { time })[0]!, media);
}

const twoSegments: Recording[] = [
  { stamp: '2026-07-01_10-00-00', durations: { front: 59, back: 59 } },
  { stamp: '2026-07-01_10-01-01', durations: { front: 59, back: 59 } },
];

describe('timeline', () => {
  it('marks the pause between segments as a gap', () => {
    const timeline = timelineOf(twoSegments)!;
    expect(timeline.startTime).toBe(parseWallTime('2026-07-01_10-00-00'));
    expect(timeline.gaps).toEqual([{ start: 59, end: 61 }]);
    expect(timeline.duration).toBe(120);
  });

  it('trusts the clock in the file over the file name', () => {
    const [first, second] = twoSegments as [Recording, Recording];
    const renamed = { ...second, stamp: '2026-07-01_10-01-07', recorded: '2026-07-01_10-01-01' };
    expect(timelineOf([first, renamed])!.gaps).toEqual([{ start: 59, end: 61 }]);
  });

  it('falls back to the file name when the clock in the file is wrong', () => {
    const timeline = timelineOf([{ ...twoSegments[0]!, recorded: '2001-01-01_00-04-00' }])!;
    expect(timeline.startTime).toBe(parseWallTime('2026-07-01_10-00-00'));
  });

  it('lines cameras up by their ends', () => {
    const durations = { front: 58.5, back: 60 };
    const { tracks } = timelineOf([{ stamp: '2026-07-01_10-00-00', durations }])!.segments[0]!;
    expect(tracks.get('front')!.offset).toBe(1.5);
    expect(tracks.get('back')!.offset).toBe(0);
  });

  it('lines cameras up by their starts when one was cut short', () => {
    const durations = { front: 20, back: 60 };
    const { tracks } = timelineOf([{ stamp: '2026-07-01_10-00-00', durations }])!.segments[0]!;
    expect(tracks.get('front')!.offset).toBe(0);
  });

  it('never lets segments overlap', () => {
    const { segments } = timelineOf([
      { stamp: '2026-07-01_10-00-00', durations: { front: 60 } },
      { stamp: '2026-07-01_10-00-59', durations: { front: 60 } },
    ])!;
    expect(segments[1]!.start).toBe(60);
  });

  it('leaves out unreadable files and segments', () => {
    const timeline = timelineOf([
      { stamp: '2026-07-01_10-00-00', durations: { front: 59, back: undefined } },
      { stamp: '2026-07-01_10-01-01', durations: { front: undefined } },
    ])!;
    expect(timeline.segments).toHaveLength(1);
    expect([...timeline.segments[0]!.tracks.keys()]).toEqual(['front']);
    expect(timelineOf([{ stamp: '2026-07-01_10-00-00', durations: { front: undefined } }])).toBe(
      undefined,
    );
  });

  it('places the event, also just outside the footage', () => {
    expect(timelineOf(twoSegments, '2026-07-01T10:01:30')!.eventAt).toBe(90);
    expect(timelineOf(twoSegments, '2026-07-01T10:02:05')!.eventAt).toBe(120);
    expect(timelineOf(twoSegments)!.eventAt).toBeUndefined();
  });

  it('starts a little before the event', () => {
    expect(eventLeadIn(timelineOf(twoSegments, '2026-07-01T10:01:30')!, 5)).toBe(85);
    expect(eventLeadIn(timelineOf(twoSegments, '2026-07-01T10:00:02')!, 5)).toBe(0);
    expect(eventLeadIn(timelineOf(twoSegments)!, 5)).toBeUndefined();
  });

  it('skips gaps when looking up a position', () => {
    const timeline = timelineOf(twoSegments)!;
    expect(locate(timeline, 30)).toEqual({ time: 30, segmentIndex: 0 });
    expect(locate(timeline, 60)).toEqual({ time: 61, segmentIndex: 1 });
    expect(locate(timeline, 60, 'before')).toEqual({ time: 58.9, segmentIndex: 0 });
    expect(locate(timeline, 999)).toEqual({ time: 120, segmentIndex: 1 });
    expect(locate(timeline, -5)).toEqual({ time: 0, segmentIndex: 0 });
  });
});
