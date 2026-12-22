import { RefreshCw } from 'lucide-react';
import { useMemo, useState, type ReactNode, type Ref } from 'react';
import { categorize, type CategoryId, type HiddenCategories } from '../../domain/categories.ts';
import { isPending, type Clip } from '../../domain/clip.ts';
import { dayKey } from '../../domain/wallTime.ts';
import type { Progress } from '../../library/loadLibrary.ts';
import { IconButton } from '../common/IconButton.tsx';
import { ProgressBar } from '../common/ProgressBar.tsx';
import { Calendar } from './Calendar.tsx';
import { CalendarMenu } from './CalendarMenu.tsx';
import { ClipList, type ClipListHandle } from './ClipList.tsx';
import { FilterMenu } from './FilterMenu.tsx';
import { MarkingToolbar } from './MarkingToolbar.tsx';
import styles from './Sidebar.module.css';

interface SidebarProps {
  listRef: Ref<ClipListHandle>;
  /** All clips, used for the counts in the filter. */
  clips: readonly Clip[];
  visibleClips: readonly Clip[];
  locked: ReadonlySet<string>;
  selectedId: string | undefined;
  onSelect(clip: Clip): void;
  /** Called with the ids of the clips in view while the user scrolls. */
  onVisibleClipsChange(ids: readonly string[]): void;
  onSelectDay(day: string): void;
  /** Ids of the clips marked for deletion. Undefined while the user is not marking clips. */
  marked: ReadonlySet<string> | undefined;
  /** Called with the first clip to mark, if the user started from one. */
  onStartMarking(clip?: Clip): void;
  onMarkedChange(marked: ReadonlySet<string> | undefined): void;
  onDelete(clips: readonly Clip[]): void;
  hiddenCategories: HiddenCategories;
  onHiddenCategoriesChange(hidden: HiddenCategories): void;
  /** Set while there is more to read. */
  progress?: Progress;
  onRefresh?: () => void;
  folderMenu: ReactNode;
}

function countCategories(clips: readonly Clip[]): ReadonlyMap<CategoryId, number> {
  const counts = new Map<CategoryId, number>();
  for (const clip of clips) {
    if (isPending(clip)) continue;
    const { id } = categorize(clip);
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}

function emptyMessage(hasHiddenClips: boolean, isReading: boolean): string {
  if (isReading) return 'Looking for clips that match the filter…';
  return hasHiddenClips ? 'No clips match the filter.' : 'There are no clips left in this folder.';
}

export function Sidebar({
  listRef,
  clips,
  visibleClips,
  locked,
  selectedId,
  onSelect,
  onVisibleClipsChange,
  onSelectDay,
  marked,
  onStartMarking,
  onMarkedChange,
  onDelete,
  hiddenCategories,
  onHiddenCategoriesChange,
  progress,
  onRefresh,
  folderMenu,
}: SidebarProps) {
  const [visibleDay, setVisibleDay] = useState<string>();
  const counts = useMemo(() => countCategories(clips), [clips]);
  const selected = clips.find((clip) => clip.id === selectedId);
  const days = useMemo(
    () => new Set(visibleClips.map((clip) => dayKey(clip.time))),
    [visibleClips],
  );

  const calendar = {
    days,
    selected: selected && dayKey(selected.time),
    inView: visibleDay,
    onSelect: onSelectDay,
  };

  return (
    <aside className={styles.sidebar}>
      <div className={styles.calendar}>
        <Calendar {...calendar} />
      </div>
      <div className={styles.toolbar}>
        {marked ? (
          <MarkingToolbar
            clips={visibleClips}
            marked={marked}
            onMarkedChange={onMarkedChange}
            onDelete={onDelete}
          />
        ) : (
          <>
            <span className={`${styles.count} ${styles.total}`}>
              {visibleClips.length < clips.length && `${visibleClips.length} of `}
              {clips.length === 1 ? '1 clip' : `${clips.length} clips`}
            </span>
            <CalendarMenu {...calendar} className={styles.calendarButton} />
            {onRefresh && (
              <IconButton icon={RefreshCw} label="Read the folder again" onClick={onRefresh} />
            )}
            {folderMenu}
            {visibleClips.length > 0 && (
              <button type="button" className={styles.select} onClick={() => onStartMarking()}>
                Select
              </button>
            )}
            <FilterMenu
              counts={counts}
              hidden={hiddenCategories}
              onChange={onHiddenCategoriesChange}
            />
          </>
        )}
        {progress && (
          <div className={styles.progress}>
            <ProgressBar label="Reading the folder" progress={progress} />
          </div>
        )}
      </div>
      {visibleClips.length > 0 ? (
        <ClipList
          ref={listRef}
          clips={visibleClips}
          locked={locked}
          selectedId={selectedId}
          onSelect={onSelect}
          marked={marked}
          onStartMarking={onStartMarking}
          onMarkedChange={onMarkedChange}
          onVisibleDayChange={setVisibleDay}
          onVisibleClipsChange={onVisibleClipsChange}
        />
      ) : (
        <p className={styles.empty}>{emptyMessage(clips.length > 0, progress !== undefined)}</p>
      )}
    </aside>
  );
}
