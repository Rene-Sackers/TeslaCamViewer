import { useMemo, useRef, useState } from 'react';
import { filterClips } from '../domain/categories.ts';
import type { Clip } from '../domain/clip.ts';
import { dayKey } from '../domain/wallTime.ts';
import type { RecentFolder } from '../library/folderStore.ts';
import { useSettings } from '../settings.ts';
import type { ClipListHandle } from './library/ClipList.tsx';
import { DeleteDialog } from './library/DeleteDialog.tsx';
import { FolderMenu } from './library/FolderMenu.tsx';
import { Sidebar } from './library/Sidebar.tsx';
import { ClipView } from './player/ClipView.tsx';
import styles from './Viewer.module.css';

interface ViewerProps {
  clips: readonly Clip[];
  locked: ReadonlySet<string>;
  folder?: FileSystemDirectoryHandle;
  recentFolders: readonly RecentFolder[];
  onOpenRecent(folder: RecentFolder): void;
  onChooseFolder(): void;
  onRefresh?: () => void;
  /** Undefined where the browser cannot delete files. */
  onDeleteClips?: (clips: readonly Clip[]) => void;
}

/** Main screen: the player with the list of clips next to it. */
export function Viewer({
  clips,
  locked,
  folder,
  recentFolders,
  onOpenRecent,
  onChooseFolder,
  onRefresh,
  onDeleteClips,
}: ViewerProps) {
  const [settings, changeSettings] = useSettings();
  const list = useRef<ClipListHandle>(null);
  const visibleClips = useMemo(
    () => filterClips(clips, settings.hiddenCategories),
    [clips, settings.hiddenCategories],
  );
  const [opened, setOpened] = useState(visibleClips[0]);
  const [marked, setMarked] = useState<ReadonlySet<string>>();
  const [toDelete, setToDelete] = useState<readonly Clip[]>();

  // A clip that gets filtered out stays open, so that filtering does not interrupt watching.
  // After deleting the open clip, the one before it takes its place.
  const selected =
    clips.find((clip) => clip.id === opened?.id) ??
    visibleClips.find((clip) => opened && clip.time <= opened.time) ??
    visibleClips.at(-1);

  const open = (clip: Clip) => {
    setOpened(clip);
    list.current?.scrollToClip(clip.id);
  };
  const opener = (clip: Clip | undefined) => clip && (() => open(clip));

  const confirmDelete = () => {
    if (toDelete) onDeleteClips?.(toDelete);
    setToDelete(undefined);
    setMarked(undefined);
  };

  // Without a clip there is no button to bring the sidebar back.
  const showSidebar = settings.showSidebar || !selected;

  return (
    <div className={styles.viewer} data-wide={!showSidebar || undefined}>
      <main className={styles.main}>
        {selected && (
          <ClipView
            key={selected.id}
            clip={selected}
            isLocked={locked.has(selected.id)}
            settings={settings}
            onSettingsChange={changeSettings}
            onOlderClip={opener(visibleClips.find((clip) => clip.time < selected.time))}
            onNewerClip={opener(visibleClips.findLast((clip) => clip.time > selected.time))}
            onDelete={onDeleteClips && (() => setToDelete([selected]))}
          />
        )}
      </main>
      {showSidebar && (
        <Sidebar
          listRef={list}
          clips={clips}
          visibleClips={visibleClips}
          locked={locked}
          selectedId={selected?.id}
          onSelect={setOpened}
          onSelectDay={(day) => opener(visibleClips.find((clip) => dayKey(clip.time) === day))?.()}
          marked={marked}
          onMarkedChange={setMarked}
          onDelete={onDeleteClips && setToDelete}
          hiddenCategories={settings.hiddenCategories}
          onHiddenCategoriesChange={(hiddenCategories) => changeSettings({ hiddenCategories })}
          onRefresh={onRefresh}
          folderMenu={
            <FolderMenu
              recentFolders={recentFolders}
              current={folder}
              onOpenRecent={onOpenRecent}
              onChooseFolder={onChooseFolder}
            />
          }
        />
      )}
      {toDelete && (
        <DeleteDialog
          clips={toDelete}
          onConfirm={confirmDelete}
          onCancel={() => setToDelete(undefined)}
        />
      )}
    </div>
  );
}
