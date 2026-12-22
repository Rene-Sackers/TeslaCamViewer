import { describe, expect, it } from 'vitest';
import type { SourceFile } from '../domain/clip.ts';
import type { Timeline } from '../domain/timeline.ts';
import { planDuration, planExport } from './exportPlan.ts';

const file = (path: string): SourceFile => ({ path, open: () => Promise.reject(new Error()) });
const track = (path: string, offset: number, duration: number) => ({
  source: file(path),
  offset,
  duration,
});

/** Two segments with 2 seconds missing in between. The back camera starts 1 second late. */
const timeline: Timeline = {
  startTime: 0,
  duration: 122,
  gaps: [{ start: 60, end: 62 }],
  segments: [
    {
      start: 0,
      duration: 60,
      tracks: new Map([
        ['front', track('front1', 0, 60)],
        ['back', track('back1', 1, 59)],
      ]),
    },
    { start: 62, duration: 60, tracks: new Map([['front', track('front2', 0, 60)]]) },
  ],
};

function summary(section: { start: number; end: number }, cameras: string[]) {
  return planExport(timeline, section, cameras).map(({ start, duration, parts }) => ({
    start,
    duration,
    parts: Object.fromEntries(parts.map(({ source, position }) => [source.path, position])),
  }));
}

describe('planExport', () => {
  it('skips the gap between two files', () => {
    expect(summary({ start: 50, end: 72 }, ['front'])).toEqual([
      { start: 0, duration: 10, parts: { front1: 50 } },
      { start: 10, duration: 10, parts: { front2: 0 } },
    ]);
  });

  it('keeps cameras in sync', () => {
    expect(summary({ start: 0, end: 10 }, ['front', 'back'])).toEqual([
      { start: 0, duration: 10, parts: { front1: 0, back1: -1 } },
    ]);
  });

  it('leaves out time in which the chosen camera did not record', () => {
    expect(summary({ start: 0, end: 122 }, ['back'])).toEqual([
      { start: 0, duration: 59, parts: { back1: 0 } },
    ]);
  });

  it('is empty inside a gap and without cameras', () => {
    expect(planExport(timeline, { start: 60.2, end: 61.8 }, ['front'])).toEqual([]);
    expect(planDuration(planExport(timeline, { start: 0, end: 122 }, []))).toBe(0);
  });
});
