import { FolderOpen, RefreshCw } from 'lucide-react';
import { useMemo, useState, type Ref } from 'react';
import { categorize, type CategoryId, type HiddenCategories } from '../../domain/categories.ts';
import type { Clip } from '../../domain/clip.ts';
import { dayKey } from '../../domain/wallTime.ts';
import { IconButton } from '../common/IconButton.tsx';
import { Calendar } from './Calendar.tsx';
import { ClipList, type ClipListHandle } from './ClipList.tsx';
import { FilterMenu } from './FilterMenu.tsx';
import styles from './Sidebar.module.css';

interface SidebarProps {
  listRef: Ref<ClipListHandle>;
  /** All clips, used for the counts in the filter. */
  clips: readonly Clip[];
  visibleClips: readonly Clip[];
  locked: ReadonlySet<string>;
  selectedId: string | undefined;
  onSelect(clip: Clip): void;
  onSelectDay(day: string): void;
  hiddenCategories: HiddenCategories;
  onHiddenCategoriesChange(hidden: HiddenCategories): void;
  onRefresh?: () => void;
  onChooseFolder(): void;
}

function countCategories(clips: readonly Clip[]): ReadonlyMap<CategoryId, number> {
  const counts = new Map<CategoryId, number>();
  for (const clip of clips) {
    const { id } = categorize(clip);
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}

export function Sidebar({
  listRef,
  clips,
  visibleClips,
  locked,
  selectedId,
  onSelect,
  onSelectDay,
  hiddenCategories,
  onHiddenCategoriesChange,
  onRefresh,
  onChooseFolder,
}: SidebarProps) {
  const [visibleDay, setVisibleDay] = useState<string>();
  const counts = useMemo(() => countCategories(clips), [clips]);
  const selected = clips.find((clip) => clip.id === selectedId);
  const days = useMemo(
    () => new Set(visibleClips.map((clip) => dayKey(clip.time))),
    [visibleClips],
  );

  return (
    <aside className={styles.sidebar}>
      <div className={styles.calendar}>
        <Calendar
          days={days}
          selected={selected && dayKey(selected.time)}
          inView={visibleDay}
          onSelect={onSelectDay}
        />
      </div>
      <div className={styles.toolbar}>
        <span className={styles.count}>
          {visibleClips.length === clips.length
            ? `${clips.length} clips`
            : `${visibleClips.length} of ${clips.length} clips`}
        </span>
        {onRefresh && <IconButton icon={RefreshCw} label="Refresh" onClick={onRefresh} />}
        <IconButton icon={FolderOpen} label="Choose another folder" onClick={onChooseFolder} />
        <FilterMenu counts={counts} hidden={hiddenCategories} onChange={onHiddenCategoriesChange} />
      </div>
      {visibleClips.length > 0 ? (
        <ClipList
          ref={listRef}
          clips={visibleClips}
          locked={locked}
          selectedId={selectedId}
          onSelect={onSelect}
          onVisibleDayChange={setVisibleDay}
        />
      ) : (
        <p className={styles.empty}>No clips match the filter.</p>
      )}
    </aside>
  );
}
