import { useEffect, useState } from 'react';
import type { SourceFile } from '../../domain/clip.ts';

/** URL to show a local image, available once the file has been opened. */
export function useObjectUrl(source: SourceFile | undefined): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!source) return;
    let created: string | undefined;
    let cancelled = false;
    source.open().then(
      (file) => {
        if (cancelled) return;
        created = URL.createObjectURL(file);
        setUrl(created);
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
      setUrl(undefined);
    };
  }, [source]);
  return url;
}
