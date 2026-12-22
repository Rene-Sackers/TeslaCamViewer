import { describe, expect, it } from 'vitest';
import { clipsFromFolder, groupFolders } from './buildClips.ts';
import type { SourceFile } from './clip.ts';
import { fakeSegment, fakeSource } from './testing.ts';
import { parseWallTime } from './wallTime.ts';

const FOUR = ['back', 'front', 'left_repeater', 'right_repeater'];
const SIX = [...FOUR, 'left_pillar', 'right_pillar'];

function recentStamp(minute: number): string {
  const hour = 8 + Math.floor(minute / 60);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `2026-01-01_${pad(hour)}-${pad(minute % 60)}-05`;
}

function clipsOf(files: SourceFile[]) {
  return groupFolders(files).flatMap((folder) => clipsFromFolder(folder));
}

describe('clips from files', () => {
  it('makes one clip per event folder, with its extra files', () => {
    const folder = 'TeslaCam/SentryClips/2026-01-01_10-05-00';
    const [grouped] = groupFolders([
      fakeSource(`${folder}/event.json`),
      fakeSource(`${folder}/thumb.png`),
      ...fakeSegment(folder, '2026-01-01_10-01-00', SIX),
      ...fakeSegment(folder, '2026-01-01_10-00-00', SIX),
    ]);
    const time = parseWallTime('2026-01-01T10:04:55');
    const [clip] = clipsFromFolder(grouped!, { time });

    expect(clip).toMatchObject({ id: folder, type: 'sentry', time });
    expect(clip!.segments.map((segment) => segment.namedStart)).toEqual([
      parseWallTime('2026-01-01_10-00-00'),
      parseWallTime('2026-01-01_10-01-00'),
    ]);
    expect(clip!.cameras).toEqual([
      'front',
      'left_pillar',
      'right_pillar',
      'left_repeater',
      'back',
      'right_repeater',
    ]);
    expect(clip!.thumbnail?.path).toBe(`${folder}/thumb.png`);
  });

  it('keeps cameras it does not know', () => {
    const files = fakeSegment('TeslaCam/RecentClips', recentStamp(0), ['front', 'bumper_cam']);
    expect(clipsOf(files)[0]!.cameras).toEqual(['front', 'bumper_cam']);
  });

  it('keeps every segment of a long recent drive', () => {
    const files = Array.from({ length: 12 }, (_, minute) =>
      fakeSegment('TeslaCam/RecentClips', recentStamp(minute), FOUR),
    ).flat();
    const clips = clipsOf(files);
    expect(clips).toHaveLength(1);
    expect(clips[0]!.segments).toHaveLength(12);
  });

  it('splits recent footage where the car stopped recording', () => {
    const files = [0, 1, 2, 10, 11].flatMap((minute) =>
      fakeSegment('TeslaCam/RecentClips', recentStamp(minute), FOUR),
    );
    expect(clipsOf(files).map((clip) => clip.segments.length)).toEqual([3, 2]);
  });

  it('limits recent clips to an hour', () => {
    const files = Array.from({ length: 70 }, (_, minute) =>
      fakeSegment('TeslaCam/RecentClips', recentStamp(minute), ['front']),
    ).flat();
    expect(clipsOf(files).map((clip) => clip.segments.length)).toEqual([60, 10]);
  });

  it('recognises an event folder that was opened by itself', () => {
    const folder = '2026-01-01_10-05-00';
    const [grouped] = groupFolders(fakeSegment(folder, '2026-01-01_10-04-00', FOUR));
    expect(clipsFromFolder(grouped!)[0]!.type).toBe('saved');
    const sentry = { reason: 'sentry_aware_object_detection' };
    expect(clipsFromFolder(grouped!, sentry)[0]!.type).toBe('sentry');
  });

  it('ignores unrelated files', () => {
    expect(groupFolders([fakeSource('TeslaCam/notes.txt'), fakeSource('holiday.mp4')])).toEqual([]);
  });
});
