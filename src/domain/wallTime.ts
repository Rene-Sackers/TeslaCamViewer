/**
 * Wall-clock time as shown in the car, in milliseconds.
 *
 * File names and event.json hold local times without a time zone. They are stored as if they were
 * UTC, so arithmetic and formatting never depend on the time zone of the viewer.
 */
export type WallTime = number;

const STAMP = /^(\d{4})-(\d{2})-(\d{2})[_T](\d{2})[-:](\d{2})[-:](\d{2})/;

/** Parses `2026-01-31_21-05-54` (file names) and `2026-01-31T21:05:45` (event.json). */
export function parseWallTime(text: string): WallTime | undefined {
  const match = STAMP.exec(text);
  if (!match) return undefined;

  const [year, month, day, hour, minute, second] = match.slice(1).map(Number) as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  const time = Date.UTC(year, month - 1, day, hour, minute, second);
  return new Date(time).getUTCDate() === day ? time : undefined;
}

/** Calendar day as `2026-01-31`. */
export function dayKey(time: WallTime): string {
  return new Date(time).toISOString().slice(0, 10);
}

const timeFormat = new Intl.DateTimeFormat(undefined, {
  timeZone: 'UTC',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

const dayFormat = new Intl.DateTimeFormat(undefined, {
  timeZone: 'UTC',
  weekday: 'short',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

export function formatTime(time: WallTime): string {
  return timeFormat.format(time);
}

export function formatDay(time: WallTime): string {
  return dayFormat.format(time);
}

/** Formats a length in seconds as `9:59` or `1:02:03`. */
export function formatDuration(totalSeconds: number): string {
  const seconds = Math.max(0, Math.round(totalSeconds));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const rest = String(seconds % 60).padStart(2, '0');
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
}
