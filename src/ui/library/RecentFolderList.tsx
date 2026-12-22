import { Check, Folder } from 'lucide-react';
import { formatDay } from '../../domain/wallTime.ts';
import type { RecentFolder } from '../../library/folderStore.ts';
import styles from './RecentFolderList.module.css';

interface RecentFolderListProps {
  folders: readonly RecentFolder[];
  /** The folder that is open now, which cannot be chosen again. */
  current?: FileSystemDirectoryHandle;
  onOpen(folder: RecentFolder): void;
}

export function RecentFolderList({ folders, current, onOpen }: RecentFolderListProps) {
  return (
    <ul className={styles.list} aria-label="Recent folders">
      {folders.map((folder, index) => {
        const isCurrent = folder.handle === current;
        const Icon = isCurrent ? Check : Folder;
        return (
          // Folders often share a name and have no id of their own.
          <li key={index}>
            <button type="button" disabled={isCurrent} onClick={() => onOpen(folder)}>
              <Icon aria-hidden size={20} />
              <span>
                <span className={styles.name}>{folder.handle.name}</span>
                <span className={styles.contents}>{describeContents(folder)}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function describeContents({ clipCount, newestClip }: RecentFolder): string {
  const count = clipCount === 1 ? '1 clip' : `${clipCount} clips`;
  return newestClip === undefined ? count : `${count}, newest ${formatDay(newestClip)}`;
}
