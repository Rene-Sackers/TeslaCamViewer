import { useEffect, useId, useRef } from 'react';
import type { ExportState } from '../../export/exportState.ts';
import { CopyReportButton } from '../common/CopyReportButton.tsx';
import { ProgressBar } from '../common/ProgressBar.tsx';
import styles from './ExportDialog.module.css';

interface ExportDialogProps {
  state: ExportState;
  onCancel(): void;
  onClose(): void;
}

/** Follows a running export. Open for as long as it is rendered. */
export function ExportDialog({ state, onCancel, onClose }: ExportDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closedOnPurpose = useRef(false);
  const titleId = useId();
  const running = state.status === 'running';
  const hasDownload = state.status === 'done' && state.download !== undefined;

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  // The focused button is gone after a change, so the focus moves to the next one.
  useEffect(() => {
    dialog.current?.querySelector<HTMLElement>('[data-focus]')?.focus();
  }, [state.status]);

  const closeAnd = (action: () => void) => {
    closedOnPurpose.current = true;
    // Closing gives the focus back to the button that opened the dialog.
    dialog.current?.close();
    action();
  };

  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-labelledby={titleId}
      // Escape must not stop an export by accident.
      onKeyDown={(event) => {
        if (running && event.key === 'Escape') event.preventDefault();
      }}
      onCancel={(event) => {
        event.preventDefault();
        if (!running) closeAnd(onClose);
      }}
      // Browsers may close the dialog anyway when asked to twice.
      onClose={() => {
        if (running && !closedOnPurpose.current) dialog.current?.showModal();
      }}
    >
      <div role="status">
        <h2 id={titleId}>{title(state)}</h2>
      </div>

      {state.status === 'running' && (
        <div className={styles.progress}>
          <ProgressBar label="Exporting video" progress={{ done: state.progress, total: 1 }} />
          <span>{Math.floor(state.progress * 100)}%</span>
        </div>
      )}
      {state.status === 'failed' && <p>{state.message}</p>}

      <div className={styles.actions}>
        {state.status === 'running' && (
          <button type="button" data-focus onClick={() => closeAnd(onCancel)}>
            Cancel
          </button>
        )}
        {state.status === 'failed' && <CopyReportButton />}
        {state.status !== 'running' && (
          <button
            type="button"
            data-focus={hasDownload ? undefined : true}
            onClick={() => closeAnd(onClose)}
          >
            Close
          </button>
        )}
        {state.status === 'done' && state.download && (
          <a
            className={styles.save}
            href={state.download.url}
            download={state.download.name}
            data-focus
          >
            Save video
          </a>
        )}
      </div>
    </dialog>
  );
}

function title(state: ExportState): string {
  if (state.status === 'running') return 'Exporting video';
  if (state.status === 'failed') return 'The export failed';
  return state.download ? 'Video ready' : 'Video saved';
}
