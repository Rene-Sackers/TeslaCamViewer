import { ConfirmDialog } from '../common/ConfirmDialog.tsx';

interface DeleteAccessDialogProps {
  /** Opens the folder picker that allows deleting. Undefined if the browser has none. */
  onPickFolder?: () => void;
  onClose(): void;
}

/** Explains why nothing can be deleted, and how to change that. */
export function DeleteAccessDialog({ onPickFolder, onClose }: DeleteAccessDialogProps) {
  if (!onPickFolder) {
    return (
      <ConfirmDialog
        title="This browser cannot delete clips"
        confirmLabel="OK"
        onConfirm={onClose}
        onCancel={onClose}
      >
        <p>It only lets web apps read the files. Chrome and Edge can delete them.</p>
      </ConfirmDialog>
    );
  }

  return (
    <ConfirmDialog
      title="Choose the folder again to delete"
      confirmLabel="Choose folder"
      onConfirm={() => {
        onClose();
        onPickFolder();
      }}
      onCancel={onClose}
    >
      <p>
        The folder was opened with the other file picker, which can only read. Choose it with the
        normal picker to delete clips.
      </p>
    </ConfirmDialog>
  );
}
