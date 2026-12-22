import { FolderOpen } from 'lucide-react';
import { useId, useRef } from 'react';
import type { RecentFolder } from '../../library/folderStore.ts';
import { IconButton } from '../common/IconButton.tsx';
import { Popover } from '../common/Popover.tsx';
import styles from './FolderMenu.module.css';
import { RecentFolderList } from './RecentFolderList.tsx';

interface FolderMenuProps {
  recentFolders: readonly RecentFolder[];
  current?: FileSystemDirectoryHandle;
  onOpenRecent(folder: RecentFolder): void;
  onChooseFolder(): void;
}

/** Switches to another folder. The current one stays open until another has been chosen. */
export function FolderMenu({
  recentFolders,
  current,
  onOpenRecent,
  onChooseFolder,
}: FolderMenuProps) {
  const popoverId = useId();
  const popover = useRef<HTMLDivElement>(null);

  if (recentFolders.length === 0) {
    return <IconButton icon={FolderOpen} label="Open another folder" onClick={onChooseFolder} />;
  }

  const closeAnd = (action: () => void) => {
    popover.current?.hidePopover();
    action();
  };

  return (
    <>
      <IconButton icon={FolderOpen} label="Open another folder" popoverTarget={popoverId} />
      <Popover ref={popover} id={popoverId} label="Open another folder">
        <RecentFolderList
          folders={recentFolders}
          current={current}
          onOpen={(folder) => closeAnd(() => onOpenRecent(folder))}
        />
        <button type="button" className={styles.choose} onClick={() => closeAnd(onChooseFolder)}>
          Choose another folder…
        </button>
      </Popover>
    </>
  );
}
