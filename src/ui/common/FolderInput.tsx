import { useEffect, useEffectEvent, type RefObject } from 'react';

interface FolderInputProps {
  ref: RefObject<HTMLInputElement | null>;
  onChoose(files: File[]): void;
  onCancel(): void;
}

/** Hidden input that lets the browser read a folder once. Call `click` on it to open the picker. */
export function FolderInput({ ref, onChoose, onCancel }: FolderInputProps) {
  // React only knows this event for dialogs.
  const handleCancel = useEffectEvent(onCancel);
  useEffect(() => {
    const input = ref.current;
    const listener = () => handleCancel();
    input?.addEventListener('cancel', listener);
    return () => input?.removeEventListener('cancel', listener);
  }, [ref]);

  return (
    <input
      ref={ref}
      type="file"
      hidden
      multiple
      webkitdirectory=""
      onChange={({ target }) => {
        const files = [...(target.files ?? [])];
        // Without this, choosing the same folder again would go unnoticed.
        target.value = '';
        onChoose(files);
      }}
    />
  );
}
