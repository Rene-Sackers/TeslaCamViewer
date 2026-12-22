import { useCallback, useEffect, useRef, useState } from 'react';
import type { Clip, SourceFile } from '../domain/clip.ts';
import { deleteClips } from './deleteClips.ts';
import { recallFolders, rememberFolder, type RecentFolder } from './folderStore.ts';
import { findLockedClips, loadClips } from './loadLibrary.ts';
import { sourcesFromDirectory, sourcesFromFileList } from './sources.ts';

interface ReadyState {
  status: 'ready';
  clips: readonly Clip[];
  locked: ReadonlySet<string>;
  /** Undefined if the browser only gave one-time access to the files. */
  folder?: FileSystemDirectoryHandle;
}

interface LoadingState {
  status: 'loading';
  message: string;
  /** Shown again if loading fails. */
  previous?: ReadyState;
}

export type LibraryState = { status: 'empty' } | LoadingState | ReadyState;

export interface Library {
  state: LibraryState;
  /** Something the user should know, such as why a folder did not open. */
  notice?: string;
  dismissNotice(): void;
  /** Folders of earlier visits, most recent first. Empty in browsers that cannot reopen them. */
  recentFolders: readonly RecentFolder[];
  openRecent(folder: RecentFolder): Promise<void>;
  /** Opens the folder picker. Undefined in browsers that only support a file input. */
  pickFolder?: () => Promise<void>;
  openFiles(files: Iterable<File>): Promise<void>;
  /** Reads the current folder again. Undefined if the browser only gave one-time access. */
  refresh?: () => Promise<void>;
  /** Permanently deletes clips. Undefined if the browser only gave one-time access. */
  deleteClips?: (clips: readonly Clip[]) => Promise<void>;
}

type ListFiles = (onProgress: (fileCount: number) => void) => Promise<SourceFile[]>;

const NO_CLIPS =
  'No dashcam clips found in this folder. Choose the TeslaCam folder, or the drive it is on.';
const UNREADABLE = 'This folder could not be read. Is it still there?';
const NO_WRITE_ACCESS = 'Nothing was deleted, because the browser has no permission to do so.';

function isCancelled(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

function startLoading(state: LibraryState): LoadingState {
  const previous = state.status === 'loading' ? state.previous : state;
  return {
    status: 'loading',
    message: 'Looking for clips…',
    previous: previous?.status === 'ready' ? previous : undefined,
  };
}

/** Changes the clips of a folder, unless another folder has been opened in the meantime. */
function withClips(
  folder: FileSystemDirectoryHandle,
  change: (clips: readonly Clip[]) => readonly Clip[],
): (state: LibraryState) => LibraryState {
  return (state) =>
    state.status === 'ready' && state.folder === folder
      ? { ...state, clips: change(state.clips) }
      : state;
}

export function useLibrary(): Library {
  const [state, setState] = useState<LibraryState>({ status: 'empty' });
  const [notice, setNotice] = useState<string>();
  const [recentFolders, setRecentFolders] = useState<readonly RecentFolder[]>([]);
  const activeLoad = useRef<AbortController | undefined>(undefined);

  useEffect(() => {
    void recallFolders().then(setRecentFolders);
    return () => activeLoad.current?.abort();
  }, []);

  const load = useCallback(
    async (listFiles: ListFiles, folder?: FileSystemDirectoryHandle, isRefresh = false) => {
      activeLoad.current?.abort();
      const loading = new AbortController();
      activeLoad.current = loading;
      const { signal } = loading;

      // A replaced folder must not come back when its files have been read.
      const update = (change: (state: LibraryState) => LibraryState) => {
        if (!signal.aborted) setState(change);
      };
      const showProgress = (message: string) =>
        update((current) => (current.status === 'loading' ? { ...current, message } : current));
      const giveUp = (reason: string) => {
        if (signal.aborted) return;
        setNotice(reason);
        setState(
          (current) => (current.status === 'loading' && current.previous) || { status: 'empty' },
        );
      };

      setNotice(undefined);
      update(startLoading);
      try {
        const sources = await listFiles((count) =>
          showProgress(`Looking for clips: ${count} files`),
        );
        const clips = await loadClips(sources, (done, total) =>
          showProgress(`Reading events: ${done} of ${total}`),
        );
        if (signal.aborted) return;
        if (clips.length === 0 && !isRefresh) {
          giveUp(NO_CLIPS);
          return;
        }
        update(() => ({ status: 'ready', clips, locked: new Set(), folder }));

        const locked = await findLockedClips(clips, signal);
        if (locked.size > 0) {
          update((current) => (current.status === 'ready' ? { ...current, locked } : current));
        }
      } catch (error) {
        console.error(error);
        giveUp(UNREADABLE);
      }
    },
    [],
  );

  const openDirectory = useCallback(
    (folder: FileSystemDirectoryHandle, isRefresh?: boolean) =>
      load((onProgress) => sourcesFromDirectory(folder, onProgress), folder, isRefresh),
    [load],
  );

  const pickFolder = useCallback(async () => {
    try {
      const folder = await window.showDirectoryPicker!({ id: 'teslacam', mode: 'read' });
      await openDirectory(folder);
    } catch (error) {
      if (!isCancelled(error)) throw error;
    }
  }, [openDirectory]);

  const openRecent = useCallback(
    async ({ handle }: RecentFolder) => {
      if ((await handle.requestPermission({ mode: 'read' })) === 'granted') {
        await openDirectory(handle);
      }
    },
    [openDirectory],
  );

  const openFiles = useCallback(
    (files: Iterable<File>) => load(async () => sourcesFromFileList(files)),
    [load],
  );

  const deleteFrom = useCallback(
    async (folder: FileSystemDirectoryHandle, clips: readonly Clip[]) => {
      if ((await folder.requestPermission({ mode: 'readwrite' })) !== 'granted') {
        setNotice(NO_WRITE_ACCESS);
        return;
      }
      // Taking them off the screen first makes the player let go of the files.
      const ids = new Set(clips.map((clip) => clip.id));
      setState(withClips(folder, (current) => current.filter((clip) => !ids.has(clip.id))));
      setNotice(clips.length === 1 ? 'Deleting the clip…' : `Deleting ${clips.length} clips…`);

      const failed = await deleteClips(folder, clips);
      const restored = clips.filter((clip) => failed.has(clip.id));
      setState(
        withClips(folder, (current) => {
          // A refresh in the meantime can have found clips that were still being deleted.
          const others = current.filter((clip) => !ids.has(clip.id));
          return [...others, ...restored].toSorted((a, b) => b.time - a.time);
        }),
      );
      setNotice(
        failed.size === 0
          ? undefined
          : `${failed.size} of ${clips.length} could not be deleted. Is the drive read-only or unplugged?`,
      );
    },
    [],
  );

  const { clips, folder } = state.status === 'ready' ? state : {};
  useEffect(() => {
    if (!folder || !clips) return;
    const summary = { handle: folder, clipCount: clips.length, newestClip: clips[0]?.time };
    void rememberFolder(summary).then(setRecentFolders);
  }, [folder, clips]);

  return {
    state,
    notice,
    dismissNotice: () => setNotice(undefined),
    recentFolders,
    openRecent,
    pickFolder: 'showDirectoryPicker' in window ? pickFolder : undefined,
    openFiles,
    refresh: folder && (() => openDirectory(folder, true)),
    deleteClips: folder && ((unwanted) => deleteFrom(folder, unwanted)),
  };
}
