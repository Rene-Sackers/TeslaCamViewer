import { useVirtualizer } from '@tanstack/react-virtual';
import { LockKeyhole } from 'lucide-react';
import { useEffect, useEffectEvent, useImperativeHandle, useMemo, useRef, type Ref } from 'react';
import { categorize, describeClip } from '../../domain/categories.ts';
import { estimateDuration, type Clip } from '../../domain/clip.ts';
import { dayKey, formatDay, formatDuration, formatTime } from '../../domain/wallTime.ts';
import { useObjectUrl } from '../common/useObjectUrl.ts';
import { CATEGORY_ICONS, TYPE_ICONS } from './categoryIcons.ts';
import styles from './ClipList.module.css';

export interface ClipListHandle {
  scrollToClip(id: string): void;
}

interface ClipListProps {
  ref: Ref<ClipListHandle>;
  /** Newest first. */
  clips: readonly Clip[];
  locked: ReadonlySet<string>;
  selectedId: string | undefined;
  onSelect(clip: Clip): void;
  /** Called with the day at the top of the list while the user scrolls. */
  onVisibleDayChange(day: string): void;
}

type Row = { type: 'day'; day: string; time: number } | { type: 'clip'; clip: Clip };

const DAY_HEIGHT = 36;
const CLIP_HEIGHT = 72;

function toRows(clips: readonly Clip[]): Row[] {
  const rows: Row[] = [];
  let previousDay: string | undefined;
  for (const clip of clips) {
    const day = dayKey(clip.time);
    if (day !== previousDay) rows.push({ type: 'day', day, time: clip.time });
    rows.push({ type: 'clip', clip });
    previousDay = day;
  }
  return rows;
}

/** Endless list of clips, grouped by day. Only the visible rows exist in the page. */
export function ClipList({
  ref,
  clips,
  locked,
  selectedId,
  onSelect,
  onVisibleDayChange,
}: ClipListProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const rows = useMemo(() => toRows(clips), [clips]);
  // oxlint-disable-next-line react/incompatible-library -- The React Compiler is not used here.
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scroller.current,
    estimateSize: (index) => (rows[index]!.type === 'day' ? DAY_HEIGHT : CLIP_HEIGHT),
    getItemKey: (index) => {
      const row = rows[index]!;
      return row.type === 'day' ? row.day : row.clip.id;
    },
    overscan: 8,
  });

  useEffect(() => virtualizer.measure(), [virtualizer, rows]);

  useImperativeHandle(ref, () => ({
    scrollToClip(id) {
      const index = rows.findIndex((row) => row.type === 'clip' && row.clip.id === id);
      if (index !== -1) virtualizer.scrollToIndex(index, { align: 'center' });
    },
  }));

  const offset = virtualizer.scrollOffset ?? 0;
  const topRow = rows[virtualizer.getVirtualItemForOffset(offset)?.index ?? 0];
  const visibleDay = topRow && (topRow.type === 'day' ? topRow.day : dayKey(topRow.clip.time));
  const reportDay = useEffectEvent(onVisibleDayChange);
  useEffect(() => {
    if (visibleDay) reportDay(visibleDay);
  }, [visibleDay]);

  return (
    <div ref={scroller} className={styles.scroller}>
      <ul className={styles.list} style={{ height: virtualizer.getTotalSize() }} aria-label="Clips">
        {virtualizer.getVirtualItems().map((item) => {
          const row = rows[item.index]!;
          return (
            <li
              key={item.key}
              className={styles.row}
              style={{ height: item.size, transform: `translateY(${item.start}px)` }}
            >
              {row.type === 'day' ? (
                <h3 className={styles.day}>{formatDay(row.time)}</h3>
              ) : (
                <ClipRow
                  clip={row.clip}
                  isLocked={locked.has(row.clip.id)}
                  isSelected={row.clip.id === selectedId}
                  onSelect={() => onSelect(row.clip)}
                />
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

interface ClipRowProps {
  clip: Clip;
  isLocked: boolean;
  isSelected: boolean;
  onSelect(): void;
}

function ClipRow({ clip, isLocked, isSelected, onSelect }: ClipRowProps) {
  const thumbnail = useObjectUrl(clip.thumbnail);
  const TypeIcon = TYPE_ICONS[clip.type];
  const CategoryIcon = CATEGORY_ICONS[categorize(clip).id];
  const place = clip.event?.city;

  return (
    <button type="button" className={styles.clip} aria-pressed={isSelected} onClick={onSelect}>
      <span className={styles.thumbnail}>
        {thumbnail ? <img src={thumbnail} alt="" /> : <TypeIcon aria-hidden />}
      </span>
      <span className={styles.details}>
        <span className={styles.title}>
          <CategoryIcon aria-hidden size={16} />
          <span>{describeClip(clip)}</span>
          {isLocked && <LockKeyhole size={14} aria-label="Encrypted" />}
        </span>
        <span className={styles.meta}>
          {formatTime(clip.time)} · {formatDuration(estimateDuration(clip))}
          {place && ` · ${place}`}
        </span>
      </span>
    </button>
  );
}
