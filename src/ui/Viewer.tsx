import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { filterClips } from '../domain/categories.ts';
import type { Clip } from '../domain/clip.ts';
import { dayKey } from '../domain/wallTime.ts';
import type { RecentFolder } from '../library/folderStore.ts';
import type { Progress } from '../library/loadLibrary.ts';
import { useSettings } from '../settings.ts';
import type { ClipListHandle } from './library/ClipList.tsx';
import { DeleteDialog } from './library/DeleteDialog.tsx';
import { NoDeletionDialog } from './library/NoDeletionDialog.tsx';
import { FolderMenu } from './library/FolderMenu.tsx';
import { Sidebar } from './library/Sidebar.tsx';
import { ClipView } from './player/ClipView.tsx';
import styles from './Viewer.module.css';

interface ViewerProps {
  clips: readonly Clip[];
  locked: ReadonlySet<string>;
  /** Set while there is more to read. */
  progress?: Progress;
  /** Undefined for folders that cannot be reopened. */
  folderId?: string;
  recentFolders: readonly RecentFolder[];
  onOpenRecent(folder: RecentFolder): void;
  onChooseFolder(): void;
  /** Called with the ids of the clips the user is looking at, most important first. */
  onPreferClips(ids: readonly string[]): void;
  onRefresh?: () => void;
  /** Name of the folder the user has to choose again before anything can be deleted. */
  folderToConfirm?: string;
  /** Undefined in browsers that cannot delete. */
  onDeleteClips?: (clips: readonly Clip[]) => void;
}

/** Main screen: the player with the list of clips next to it. */
export function Viewer({
  clips,
  locked,
  progress,
  folderId,
  recentFolders,
  onOpenRecent,
  onChooseFolder,
  onPreferClips,
  onRefresh,
  folderToConfirm,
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
  const [explainsNoDeletion, setExplainsNoDeletion] = useState(false);

  // A clip that gets filtered out stays open, so that filtering does not interrupt watching.
  // After deleting the open clip, the one before it takes its place.
  const selected =
    clips.find((clip) => clip.id === opened?.id) ??
    visibleClips.find((clip) => opened && clip.time <= opened.time) ??
    (opened ? visibleClips.at(-1) : visibleClips[0]);

  const inView = useRef<readonly string[]>([]);
  const preferVisible = useEffectEvent(() =>
    onPreferClips(selected ? [selected.id, ...inView.current] : inView.current),
  );
  useEffect(() => preferVisible(), [selected?.id]);

  const open = (clip: Clip) => {
    setOpened(clip);
    list.current?.scrollToClip(clip.id);
  };
  const opener = (clip: Clip | undefined) => clip && (() => open(clip));

  // The buttons stay visible in browsers that cannot delete, and explain why.
  const ifDeletable = (action: () => void) =>
    onDeleteClips ? action() : setExplainsNoDeletion(true);

  const confirmDelete = () => {
    if (!toDelete) return;
    onDeleteClips?.(toDelete);
    setToDelete(undefined);
    // Deleting only the open clip must not lose the other clips the user has marked.
    const deleted = new Set(toDelete.map((clip) => clip.id));
    const left = [...(marked ?? [])].filter((id) => !deleted.has(id));
    setMarked(left.length > 0 ? new Set(left) : undefined);
  };

  // Without a clip there is no button to bring the sidebar back.
  const showSidebar = settings.showSidebar || !selected;

  return (
    <div className={styles.viewer} data-wide={!showSidebar || undefined}>
      {/* New clips can come in while watching, and must not replace the one on screen. */}
      <main
        className={styles.main}
        onPointerDownCapture={() => {
          if (!opened) setOpened(selected);
        }}
      >
        {selected && (
          <ClipView
            key={selected.id}
            clip={selected}
            isLocked={locked.has(selected.id)}
            settings={settings}
            onSettingsChange={changeSettings}
            onOlderClip={opener(visibleClips.find((clip) => clip.time < selected.time))}
            onNewerClip={opener(visibleClips.findLast((clip) => clip.time > selected.time))}
            onDelete={() => ifDeletable(() => setToDelete([selected]))}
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
          onVisibleClipsChange={(ids) => {
            inView.current = ids;
            onPreferClips(selected ? [selected.id, ...ids] : ids);
          }}
          onSelectDay={(day) => opener(visibleClips.find((clip) => dayKey(clip.time) === day))?.()}
          marked={marked}
          onStartMarking={(clip) => ifDeletable(() => setMarked(new Set(clip && [clip.id])))}
          onMarkedChange={setMarked}
          onDelete={setToDelete}
          hiddenCategories={settings.hiddenCategories}
          onHiddenCategoriesChange={(hiddenCategories) => changeSettings({ hiddenCategories })}
          progress={progress}
          onRefresh={onRefresh}
          folderMenu={
            <FolderMenu
              recentFolders={recentFolders}
              currentId={folderId}
              onOpenRecent={onOpenRecent}
              onChooseFolder={onChooseFolder}
            />
          }
        />
      )}
      {explainsNoDeletion && <NoDeletionDialog onClose={() => setExplainsNoDeletion(false)} />}
      {toDelete && (
        <DeleteDialog
          clips={toDelete}
          folderToConfirm={folderToConfirm}
          onConfirm={confirmDelete}
          onCancel={() => setToDelete(undefined)}
        />
      )}
    </div>
  );
}
