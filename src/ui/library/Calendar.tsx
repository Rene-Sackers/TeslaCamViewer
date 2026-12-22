import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useEffectEvent, useMemo, useRef, useState, type RefObject } from 'react';
import { IconButton } from '../common/IconButton.tsx';
import styles from './Calendar.module.css';
import { adjacentMonth, monthGrid, monthOf, monthsOf, toTime } from './calendarMonth.ts';

interface CalendarProps {
  /** Days with clips, as `2026-01-31`. Only these can be picked. */
  days: ReadonlySet<string>;
  /** The day of the open clip. */
  selected?: string;
  /** The day the list is scrolled to. The calendar follows this and `selected` when they change. */
  inView?: string;
  onSelect(day: string): void;
}

const monthFormat = new Intl.DateTimeFormat(undefined, {
  timeZone: 'UTC',
  month: 'long',
  year: 'numeric',
});
const dayFormat = new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', dateStyle: 'full' });
const weekdayFormat = new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', weekday: 'short' });

/** Only decides which month an empty calendar shows. */
const TODAY = new Date().toISOString().slice(0, 10);

const WEEKDAYS = monthGrid('2026-01')
  .slice(0, 7)
  .map((day) => weekdayFormat.format(toTime(day)));

export function Calendar({ days, selected, inView, onSelect }: CalendarProps) {
  const months = useMemo(() => monthsOf(days), [days]);

  const [month, setMonth] = useState(() => monthOf(selected ?? months.at(-1) ?? TODAY));
  const [followed, setFollowed] = useState({ selected, inView });
  if (followed.selected !== selected || followed.inView !== inView) {
    setFollowed({ selected, inView });
    const day = followed.selected === selected ? inView : selected;
    if (day) setMonth(monthOf(day));
  }

  const previousMonth = adjacentMonth(months, month, -1);
  const nextMonth = adjacentMonth(months, month, 1);

  const calendarRef = useRef<HTMLDivElement>(null);
  useWheelSteps(calendarRef, (direction) => {
    const target = direction === 1 ? nextMonth : previousMonth;
    if (target) setMonth(target);
  });

  function selectDay(day: string) {
    setMonth(monthOf(day));
    onSelect(day);
  }

  return (
    <div ref={calendarRef} className={styles.calendar}>
      <div className={styles.header}>
        <IconButton
          icon={ChevronLeft}
          label="Previous month with clips"
          disabled={!previousMonth}
          onClick={() => setMonth(previousMonth!)}
        />
        <span className={styles.title} aria-live="polite">
          {monthFormat.format(toTime(month))}
        </span>
        <IconButton
          icon={ChevronRight}
          label="Next month with clips"
          disabled={!nextMonth}
          onClick={() => setMonth(nextMonth!)}
        />
      </div>

      <div className={styles.grid}>
        {WEEKDAYS.map((weekday) => (
          <span key={weekday} className={styles.weekday} aria-hidden>
            {weekday}
          </span>
        ))}
        {monthGrid(month).map((day) => (
          <button
            key={day}
            type="button"
            className={styles.day}
            data-outside={monthOf(day) !== month || undefined}
            aria-label={dayFormat.format(toTime(day))}
            aria-pressed={day === selected}
            disabled={!days.has(day)}
            onClick={() => selectDay(day)}
          >
            {Number(day.slice(8))}
          </button>
        ))}
      </div>
    </div>
  );
}

const WHEEL_STEP_PX = 60;
const WHEEL_LINE_PX = 40;
const WHEEL_PAUSE_MS = 200;

/** Turns wheel movement into single steps, both for notched wheels and for smooth trackpads. */
function useWheelSteps(ref: RefObject<HTMLElement | null>, onStep: (direction: -1 | 1) => void) {
  const step = useEffectEvent(onStep);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    let travelled = 0;
    let pausedUntil = 0;

    function handleWheel(event: WheelEvent) {
      // Ctrl + wheel is page zoom.
      if (event.ctrlKey) return;
      event.preventDefault();
      if (event.timeStamp < pausedUntil) return;

      const isPixels = event.deltaMode === WheelEvent.DOM_DELTA_PIXEL;
      travelled += event.deltaY * (isPixels ? 1 : WHEEL_LINE_PX);
      if (Math.abs(travelled) < WHEEL_STEP_PX) return;

      step(travelled > 0 ? 1 : -1);
      travelled = 0;
      pausedUntil = event.timeStamp + WHEEL_PAUSE_MS;
    }

    // React attaches wheel listeners as passive, which cannot stop the page from scrolling.
    element.addEventListener('wheel', handleWheel, { passive: false });
    return () => element.removeEventListener('wheel', handleWheel);
  }, [ref]);
}
