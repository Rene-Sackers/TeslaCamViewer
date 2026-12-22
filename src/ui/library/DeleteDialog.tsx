import { describeClip } from '../../domain/categories.ts';
import type { Clip } from '../../domain/clip.ts';
import { formatDay, formatTime } from '../../domain/wallTime.ts';
import { ConfirmDialog } from '../common/ConfirmDialog.tsx';

interface DeleteDialogProps {
  clips: readonly Clip[];
  /** Name of the folder the user has to choose again first. */
  folderToConfirm?: string;
  onConfirm(): void;
  onCancel(): void;
}

export function DeleteDialog({ clips, folderToConfirm, onConfirm, onCancel }: DeleteDialogProps) {
  const [first] = clips;
  if (!first) return null;
  const isSingle = clips.length === 1;
  /** The files of a clip are unknown until its folder has been read. */
  const isCountKnown = clips.every((clip) => clip.files.length > 0);
  const fileCount = clips.reduce((sum, clip) => sum + clip.files.length, 0);

  return (
    <ConfirmDialog
      title={isSingle ? 'Delete this clip?' : `Delete ${clips.length} clips?`}
      confirmLabel="Delete"
      isDestructive
      onConfirm={onConfirm}
      onCancel={onCancel}
    >
      {isSingle && (
        <p>
          {describeClip(first)}, {formatDay(first.time)}, {formatTime(first.time)}
        </p>
      )}
      <p>
        {!isCountKnown && 'All their files'}
        {isCountKnown && (fileCount === 1 ? '1 file' : `${fileCount} files`)} will be removed from
        the drive. They do not go to the recycle bin, so this cannot be undone.
      </p>
      {folderToConfirm && (
        <p>
          Your browser first asks you to choose the folder “{folderToConfirm}” again, to give
          permission.
        </p>
      )}
    </ConfirmDialog>
  );
}
