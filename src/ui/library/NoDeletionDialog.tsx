import { ConfirmDialog } from '../common/ConfirmDialog.tsx';

/** Explains why nothing can be deleted in this browser. */
export function NoDeletionDialog({ onClose }: { onClose(): void }) {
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
