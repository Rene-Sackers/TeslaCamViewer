import { describe, expect, it } from 'vitest';
import { adjacentMonth, monthGrid, monthsOf } from './calendarMonth.ts';

describe('monthGrid', () => {
  it('starts on the Monday on or before the first of the month', () => {
    expect(monthGrid('2026-01')[0]).toBe('2025-12-29');
    expect(monthGrid('2026-06')[0]).toBe('2026-06-01');
    expect(monthGrid('2026-02')[0]).toBe('2026-01-26');
  });

  it.each(['2026-02', '2027-02', '2028-02', '2026-03', '2026-10'])(
    'holds 42 consecutive days for %s',
    (month) => {
      const grid = monthGrid(month);
      expect(new Set(grid).size).toBe(42);
      expect(grid).toEqual([...grid].sort());
      expect(grid).toContain(`${month}-01`);
      expect(grid).toContain(`${month}-28`);
    },
  );

  it('includes the leap day', () => {
    expect(monthGrid('2028-02')).toContain('2028-02-29');
    expect(monthGrid('2026-02')).not.toContain('2026-02-29');
  });
});

describe('monthsOf', () => {
  it('lists each month once, oldest first', () => {
    expect(monthsOf(['2026-01-31', '2025-11-02', '2026-01-01'])).toEqual(['2025-11', '2026-01']);
  });
});

describe('adjacentMonth', () => {
  const months = ['2025-09', '2026-01', '2026-04'];

  it('skips months without clips', () => {
    expect(adjacentMonth(months, '2026-01', -1)).toBe('2025-09');
    expect(adjacentMonth(months, '2026-01', 1)).toBe('2026-04');
  });

  it('works from a month that has no clips itself', () => {
    expect(adjacentMonth(months, '2026-02', -1)).toBe('2026-01');
    expect(adjacentMonth(months, '2026-02', 1)).toBe('2026-04');
  });

  it('is undefined past either end', () => {
    expect(adjacentMonth(months, '2025-09', -1)).toBeUndefined();
    expect(adjacentMonth(months, '2026-04', 1)).toBeUndefined();
  });
});
