import { useVirtualizer } from '@tanstack/react-virtual';
import { Check, LockKeyhole } from 'lucide-react';
import {
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useMemo,
  useRef,
  type MouseEvent,
  type Ref,
} from 'react';
import { categorize, describeClip } from '../../domain/categories.ts';
import { estimateDuration, type Clip } from '../../domain/clip.ts';
import { dayKey, formatDay, formatDuration, formatTime } from '../../domain/wallTime.ts';
import { useLongPress } from '../common/useLongPress.ts';
import { CATEGORY_ICONS, TYPE_ICONS } from './categoryIcons.ts';
import styles from './ClipList.module.css';
import { useThumbnail } from './useThumbnail.ts';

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
  /** Ids of the marked clips. While this is set, every clip has a checkbox. */
  marked: ReadonlySet<string> | undefined;
  /** Called on a long press or right click. */
  onStartMarking(clip: Clip): void;
  onMarkedChange(marked: ReadonlySet<string>): void;
  /** Called with the day at the top of the list while the user scrolls. */
  onVisibleDayChange(day: string): void;
  /** Called with the ids of the clips in view while the user scrolls. */
  onVisibleClipsChange(ids: readonly string[]): void;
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
  marked,
  onStartMarking,
  onMarkedChange,
  onVisibleDayChange,
  onVisibleClipsChange,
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

  const scrollToClip = (id: string | undefined) => {
    const index = rows.findIndex((row) => row.type === 'clip' && row.clip.id === id);
    if (index !== -1) virtualizer.scrollToIndex(index, { align: 'center' });
  };
  useImperativeHandle(ref, () => ({ scrollToClip }));

  // The list starts over when the sidebar is shown again.
  const scrollToSelected = useEffectEvent(() => scrollToClip(selectedId));
  useEffect(() => scrollToSelected(), []);

  const lastMarked = useRef<string>(undefined);
  const mark = (clip: Clip, withRange: boolean) => {
    const next = new Set(marked);
    const from = clips.findIndex(({ id }) => id === lastMarked.current);
    if (withRange && from !== -1) {
      const to = clips.indexOf(clip);
      const range = clips.slice(Math.min(from, to), Math.max(from, to) + 1);
      for (const { id } of range) next.add(id);
    } else if (!next.delete(clip.id)) {
      next.add(clip.id);
    }
    lastMarked.current = clip.id;
    onMarkedChange(next);
  };

  const offset = virtualizer.scrollOffset ?? 0;
  const topRow = rows[virtualizer.getVirtualItemForOffset(offset)?.index ?? 0];
  const visibleDay = topRow && (topRow.type === 'day' ? topRow.day : dayKey(topRow.clip.time));
  const reportDay = useEffectEvent(onVisibleDayChange);
  useEffect(() => {
    if (visibleDay) reportDay(visibleDay);
  }, [visibleDay]);

  const { startIndex, endIndex } = virtualizer.range ?? { startIndex: 0, endIndex: -1 };
  const reportClips = useEffectEvent(() => {
    const visibleRows = rows.slice(startIndex, endIndex + 1);
    onVisibleClipsChange(visibleRows.flatMap((row) => (row.type === 'clip' ? row.clip.id : [])));
  });
  useEffect(() => reportClips(), [rows, startIndex, endIndex]);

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
                  isMarked={marked?.has(row.clip.id)}
                  onOpen={() => onSelect(row.clip)}
                  onToggleMark={(event) => mark(row.clip, event.shiftKey)}
                  onLongPress={() => {
                    if (marked) return;
                    lastMarked.current = row.clip.id;
                    onStartMarking(row.clip);
                  }}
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
  /** Undefined while the user is not marking clips. */
  isMarked: boolean | undefined;
  onOpen(): void;
  onToggleMark(event: MouseEvent): void;
  onLongPress(): void;
}

function ClipRow({
  clip,
  isLocked,
  isSelected,
  isMarked,
  onOpen,
  onToggleMark,
  onLongPress,
}: ClipRowProps) {
  const pressHandlers = useLongPress(onOpen, onLongPress);
  const thumbnail = useThumbnail(clip);
  const TypeIcon = TYPE_ICONS[clip.type];
  const CategoryIcon = CATEGORY_ICONS[categorize(clip).id];
  const place = clip.event?.city;

  return (
    <div className={styles.clip} data-open={isSelected || undefined}>
      {isMarked !== undefined && (
        <button
          type="button"
          className={styles.checkbox}
          role="checkbox"
          aria-checked={isMarked}
          aria-label={`Select ${describeClip(clip)}, ${formatTime(clip.time)}`}
          onClick={onToggleMark}
        >
          <span className={styles.mark} data-on={isMarked || undefined}>
            {isMarked && <Check aria-hidden size={14} strokeWidth={3} />}
          </span>
        </button>
      )}
      <button type="button" className={styles.open} aria-pressed={isSelected} {...pressHandlers}>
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
            {formatTime(clip.time)}
            {clip.segments.length > 0 && ` · ${formatDuration(estimateDuration(clip))}`}
            {place && ` · ${place}`}
          </span>
        </span>
      </button>
    </div>
  );
}
