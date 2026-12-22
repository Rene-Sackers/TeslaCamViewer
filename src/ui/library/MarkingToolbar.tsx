import { SquareCheckBig, Trash2, X } from 'lucide-react';
import type { Clip } from '../../domain/clip.ts';
import { IconButton } from '../common/IconButton.tsx';
import styles from './Sidebar.module.css';

interface MarkingToolbarProps {
  /** The clips in the list. Marked clips that the filter hides are left alone. */
  clips: readonly Clip[];
  marked: ReadonlySet<string>;
  onMarkedChange(marked: ReadonlySet<string> | undefined): void;
  onDelete(clips: readonly Clip[]): void;
}

/** Replaces the normal toolbar while the user marks clips. */
export function MarkingToolbar({ clips, marked, onMarkedChange, onDelete }: MarkingToolbarProps) {
  const markedClips = clips.filter((clip) => marked.has(clip.id));
  const allMarked = markedClips.length === clips.length;

  return (
    <>
      <IconButton icon={X} label="Stop selecting" onClick={() => onMarkedChange(undefined)} />
      <span className={styles.count} role="status">
        {markedClips.length} selected
      </span>
      <IconButton
        icon={SquareCheckBig}
        label="Select all"
        active={allMarked}
        onClick={() => onMarkedChange(new Set(allMarked ? [] : clips.map((clip) => clip.id)))}
      />
      <IconButton
        icon={Trash2}
        label="Delete selected clips"
        disabled={markedClips.length === 0}
        onClick={() => onDelete(markedClips)}
      />
    </>
  );
}
