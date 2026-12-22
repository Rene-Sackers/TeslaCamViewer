import { useCallback, useEffect, useRef, useState } from 'react';
import type { Clip, SourceFile } from '../domain/clip.ts';
import { recallFolder, rememberFolder } from './folderStore.ts';
import { findLockedClips, loadClips } from './loadLibrary.ts';
import { sourcesFromDirectory, sourcesFromFileList } from './sources.ts';

export type LibraryState =
  | { status: 'empty'; message?: string }
  | { status: 'loading'; message: string }
  | { status: 'ready'; clips: readonly Clip[]; locked: ReadonlySet<string> };

export interface Library {
  state: LibraryState;
  /** Name of the folder of the previous visit, if it can be opened again. */
  rememberedFolder?: string;
  /** Opens the folder picker. Undefined in browsers that only support a file input. */
  pickFolder?: () => Promise<void>;
  reopenFolder(): Promise<void>;
  /** Reads the current folder again. Undefined if the browser only gave one-time access. */
  refresh?: () => Promise<void>;
  openFiles(files: Iterable<File>): Promise<void>;
  close(): void;
}

type ListFiles = (onProgress: (fileCount: number) => void) => Promise<SourceFile[]>;

const NO_CLIPS =
  'No dashcam clips found in this folder. Choose the TeslaCam folder, or the drive it is on.';

function isCancelled(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

export function useLibrary(): Library {
  const [state, setState] = useState<LibraryState>({ status: 'empty' });
  const [remembered, setRemembered] = useState<FileSystemDirectoryHandle>();
  const [current, setCurrent] = useState<FileSystemDirectoryHandle>();
  const activeLoad = useRef<AbortController | undefined>(undefined);

  useEffect(() => {
    void recallFolder().then(setRemembered);
    return () => activeLoad.current?.abort();
  }, []);

  const load = useCallback(async (listFiles: ListFiles) => {
    activeLoad.current?.abort();
    const loading = new AbortController();
    activeLoad.current = loading;
    // A closed or replaced folder must not come back when its files have been read.
    const update = (next: LibraryState) => {
      if (!loading.signal.aborted) setState(next);
    };

    update({ status: 'loading', message: 'Looking for clips…' });
    try {
      const sources = await listFiles((count) =>
        update({ status: 'loading', message: `Looking for clips: ${count} files` }),
      );
      const clips = await loadClips(sources, (done, total) =>
        update({ status: 'loading', message: `Reading events: ${done} of ${total}` }),
      );
      if (clips.length === 0) {
        update({ status: 'empty', message: NO_CLIPS });
        return;
      }
      update({ status: 'ready', clips, locked: new Set() });

      const locked = await findLockedClips(clips, loading.signal);
      if (locked.size > 0) update({ status: 'ready', clips, locked });
    } catch (error) {
      console.error(error);
      update({ status: 'empty', message: 'This folder could not be read. Is it still there?' });
    }
  }, []);

  const openDirectory = useCallback(
    async (folder: FileSystemDirectoryHandle) => {
      setCurrent(folder);
      await load((onProgress) => sourcesFromDirectory(folder, onProgress));
    },
    [load],
  );

  const pickFolder = useCallback(async () => {
    try {
      const folder = await window.showDirectoryPicker!({ id: 'teslacam', mode: 'read' });
      setRemembered(folder);
      void rememberFolder(folder);
      await openDirectory(folder);
    } catch (error) {
      if (!isCancelled(error)) throw error;
    }
  }, [openDirectory]);

  const reopenFolder = useCallback(async () => {
    if (!remembered) return;
    if ((await remembered.requestPermission({ mode: 'read' })) === 'granted') {
      await openDirectory(remembered);
    }
  }, [remembered, openDirectory]);

  const openFiles = useCallback(
    async (files: Iterable<File>) => {
      setCurrent(undefined);
      await load(async () => sourcesFromFileList(files));
    },
    [load],
  );

  const close = useCallback(() => {
    activeLoad.current?.abort();
    setState({ status: 'empty' });
  }, []);

  return {
    state,
    rememberedFolder: remembered?.name,
    pickFolder: 'showDirectoryPicker' in window ? pickFolder : undefined,
    reopenFolder,
    refresh: current && (() => openDirectory(current)),
    openFiles,
    close,
  };
}
