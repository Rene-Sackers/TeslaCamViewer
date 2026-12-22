/** Days are written as `2026-01-31` and months as `2026-01`, so both sort and compare as text. */

const DAYS_PER_WEEK = 7;
const GRID_WEEKS = 6;
const DAY_MS = 24 * 60 * 60 * 1000;

export function monthOf(day: string): string {
  return day.slice(0, 7);
}

/** Midnight UTC of a day (or of the first day of a month), for formatting with `timeZone: 'UTC'`. */
export function toTime(dayOrMonth: string): number {
  return Date.parse(dayOrMonth);
}

/** The six Monday-based weeks around a month, including days of the months next to it. */
export function monthGrid(month: string): string[] {
  const first = toTime(month);
  const daysSinceMonday = (new Date(first).getUTCDay() + 6) % DAYS_PER_WEEK;
  const start = first - daysSinceMonday * DAY_MS;
  return Array.from({ length: GRID_WEEKS * DAYS_PER_WEEK }, (_, index) =>
    new Date(start + index * DAY_MS).toISOString().slice(0, 10),
  );
}

/** The distinct months of the given days, oldest first. */
export function monthsOf(days: Iterable<string>): string[] {
  return [...new Set(Array.from(days, monthOf))].sort();
}

/** The nearest month before (-1) or after (1) `month` in a sorted list, which need not hold it. */
export function adjacentMonth(
  months: readonly string[],
  month: string,
  direction: -1 | 1,
): string | undefined {
  return direction === 1
    ? months.find((candidate) => candidate > month)
    : months.findLast((candidate) => candidate < month);
}
