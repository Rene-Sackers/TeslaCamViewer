import { useCallback, useEffect, useRef, useState } from 'react';
import { forEachLimited } from '../concurrency.ts';
import { isPending, type Clip } from '../domain/clip.ts';
import { describeError, logged, logStep } from '../diagnostics.ts';
import { deleteClips } from './deleteClips.ts';
import {
  identifyFolder,
  loadCache,
  recallFolders,
  rememberFolder,
  saveCache,
  type FolderCache,
  type RecentFolder,
} from './folderStore.ts';
import {
  applyChange,
  findLockedClips,
  loadClips,
  type FoundFolders,
  type Progress,
} from './loadLibrary.ts';
import { foldersFromFileList, rememberedFolder, searchDirectory } from './sources.ts';

interface OpenFolder {
  id: string;
  name: string;
  cache: FolderCache;
  /** Undefined if the browser only gave one-time access to the files. */
  handle?: FileSystemDirectoryHandle;
}

interface ReadyState {
  status: 'ready';
  clips: readonly Clip[];
  locked: ReadonlySet<string>;
  /** Set while there is more to read. */
  progress?: Progress;
  folder: OpenFolder;
  /** The same folder, chosen again to be able to delete clips from it. */
  deleteAccess?: FileSystemDirectoryHandle;
}

interface LoadingState {
  status: 'loading';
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
  /** Reads everything in the folder again. Undefined if the browser only gave one-time access. */
  refresh?: () => Promise<void>;
  /** Has these clips read before the others, in this order. */
  preferClips(ids: readonly string[]): void;
  /** Permanently deletes clips. Undefined in browsers that cannot do that. */
  deleteClips?: (clips: readonly Clip[]) => Promise<void>;
  /** Name of the folder the user has to choose again before anything can be deleted. */
  folderToConfirm?: string;
}

const NO_CLIPS =
  'No dashcam clips found in this folder. Choose the TeslaCam folder, or the drive it is on.';
const UNREADABLE = 'This folder could not be read. Is it still there?';
const WRONG_FOLDER = 'Nothing was deleted, because that is a different folder.';
const NO_WRITE_ACCESS = 'Nothing was deleted, because the browser has no permission to do so.';

/** What was found so far is saved this often, for when the user leaves before the end. */
const SAVE_INTERVAL_MS = 5000;
const PARALLEL_FOLDERS = 16;

function isCancelled(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

function startLoading(state: LibraryState): LoadingState {
  if (state.status === 'loading') return state;
  if (state.status === 'empty') return { status: 'loading' };
  return { status: 'loading', previous: { ...state, progress: undefined } };
}

function stopLoading(state: LibraryState): LibraryState {
  if (state.status === 'ready') return { ...state, progress: undefined };
  return (state.status === 'loading' && state.previous) || { status: 'empty' };
}

function newestFirst(clips: readonly Clip[]): Clip[] {
  return clips.toSorted((a, b) => b.time - a.time);
}

/** Changes the clips of a folder, unless another folder has been opened in the meantime. */
function withClips(
  folder: OpenFolder,
  change: (clips: readonly Clip[]) => readonly Clip[],
): (state: LibraryState) => LibraryState {
  return (state) =>
    state.status === 'ready' && state.folder.id === folder.id
      ? { ...state, clips: change(state.clips) }
      : state;
}

/** Finds out which files belong to clips that have not been read yet. */
async function completeClips(clips: readonly Clip[]) {
  const complete = clips.filter((clip) => !isPending(clip) && !clip.problem);
  const unreadable = clips.filter((clip) => clip.problem);
  await forEachLimited(clips.filter(isPending), PARALLEL_FOLDERS, async (clip) => {
    try {
      const details = await clip.readDetails!();
      if (details) complete.push(details);
    } catch {
      unreadable.push(clip);
    }
  });
  return { complete, unreadable };
}

export function useLibrary(): Library {
  const [state, setState] = useState<LibraryState>({ status: 'empty' });
  const [notice, setNotice] = useState<string>();
  const [recentFolders, setRecentFolders] = useState<readonly RecentFolder[]>([]);
  const activeLoad = useRef<AbortController | undefined>(undefined);
  const preferred = useRef<readonly string[]>([]);

  useEffect(() => {
    void recallFolders().then(setRecentFolders);
    return () => activeLoad.current?.abort();
  }, []);

  /** `find` runs after the screen shows that something is happening. */
  const load = useCallback(
    async (find: () => Promise<FoundFolders & { folder: OpenFolder }>, isRefresh = false) => {
      activeLoad.current?.abort();
      const loading = new AbortController();
      activeLoad.current = loading;
      const { signal } = loading;

      // A replaced folder must not come back when its files have been read.
      const update = (change: (state: LibraryState) => LibraryState) => {
        if (!signal.aborted) setState(change);
      };

      setNotice(undefined);
      update(startLoading);
      try {
        const { folder, ...found } = await find();
        const { cache } = folder;
        const save = async () => folder.handle && saveCache(folder.id, cache);
        let clips: readonly Clip[] = [];
        let lastSave = performance.now();

        preferred.current = [];
        await loadClips(
          found,
          cache,
          () => preferred.current,
          (change, progress) => {
            clips = applyChange(clips, change);
            const firstClips = clips;
            // Changes are applied to what is on screen, because clips may have been deleted by now.
            update((current) => {
              if (current.status === 'ready') {
                return { ...current, clips: applyChange(current.clips, change), progress };
              }
              if (firstClips.length === 0) return current;
              return { status: 'ready', clips: firstClips, locked: new Set(), progress, folder };
            });
            if (performance.now() - lastSave > SAVE_INTERVAL_MS) {
              lastSave = performance.now();
              void save();
            }
          },
          signal,
        );
        if (signal.aborted) return;
        if (clips.length === 0) {
          if (isRefresh) update(() => ({ status: 'ready', clips, locked: new Set(), folder }));
          else {
            setNotice(NO_CLIPS);
            update(stopLoading);
          }
          return;
        }
        update(stopLoading);
        await save();

        const locked = await findLockedClips(clips, cache, signal);
        update((current) => (current.status === 'ready' ? { ...current, locked } : current));
        await save();
      } catch (error) {
        console.error(error);
        logStep(`Opening the folder failed, ${describeError(error)}`);
        if (signal.aborted) return;
        setNotice(UNREADABLE);
        update(stopLoading);
      }
    },
    [],
  );

  const openDirectory = useCallback(
    (handle: FileSystemDirectoryHandle, isRefresh = false) =>
      load(async () => {
        const id = await logged('Recognise the folder', identifyFolder(handle));
        const cache: FolderCache = isRefresh
          ? new Map()
          : await logged('Load what is remembered', loadCache(id), ({ size }) => `${size} folders`);
        const { found, findDirectory } = searchDirectory(handle);
        const remembered = Array.from(cache, ([path, known]) =>
          rememberedFolder(path, known, findDirectory),
        );
        return { remembered, present: found, folder: { id, name: handle.name, handle, cache } };
      }, isRefresh),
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
    (files: Iterable<File>) =>
      load(async () => {
        async function* present() {
          yield folders;
        }
        const folders = foldersFromFileList(files);
        logStep(`The file input gave ${folders.length} folders with clips`);
        const name = folders[0]?.path.split('/')[0] ?? '';
        const folder = { id: crypto.randomUUID(), name, cache: new Map() };
        return { remembered: [], present: present(), folder };
      }),
    [load],
  );

  const deleteFrom = useCallback(async (opened: ReadyState, clips: readonly Clip[]) => {
    const { folder } = opened;
    let handle = folder.handle ?? opened.deleteAccess;
    try {
      handle ??= await window.showDirectoryPicker!({ id: 'teslacam', mode: 'readwrite' });
      if (handle.name !== folder.name) {
        setNotice(WRONG_FOLDER);
        return;
      }
      if ((await handle.requestPermission({ mode: 'readwrite' })) !== 'granted') {
        setNotice(NO_WRITE_ACCESS);
        return;
      }
    } catch (error) {
      if (!isCancelled(error)) setNotice(NO_WRITE_ACCESS);
      return;
    }
    if (!folder.handle) {
      const deleteAccess = handle;
      setState((state) =>
        state.status === 'ready' && state.folder.id === folder.id
          ? { ...state, deleteAccess }
          : state,
      );
    }

    // Taking them off the screen first makes the player let go of the files.
    const ids = new Set(clips.map((clip) => clip.id));
    setState(withClips(folder, (current) => current.filter((clip) => !ids.has(clip.id))));
    setNotice(clips.length === 1 ? 'Deleting the clip…' : `Deleting ${clips.length} clips…`);

    const { complete, unreadable } = await completeClips(clips);
    // The folder can stay behind with other files, or with some of its videos.
    for (const id of ids) folder.cache.delete(id);
    if (folder.handle) await saveCache(folder.id, folder.cache);

    const failed = await logged(
      `Delete ${complete.length} clips`,
      deleteClips(handle, complete),
      ({ size }) => `${size} failed`,
    );
    const restored = [...complete.filter((clip) => failed.has(clip.id)), ...unreadable];
    const failedCount = restored.length;
    setState(
      withClips(folder, (current) => {
        // A refresh in the meantime can have found clips that were still being deleted.
        const others = current.filter((clip) => !ids.has(clip.id));
        return newestFirst([...others, ...restored]);
      }),
    );
    setNotice(
      failedCount === 0
        ? undefined
        : `${failedCount} of ${clips.length} could not be deleted. Is the drive read-only or unplugged?`,
    );
  }, []);

  const opened = state.status === 'ready' ? state : undefined;
  const { clips, folder, progress } = opened ?? {};
  const isComplete = progress === undefined;
  useEffect(() => {
    if (!folder?.handle || !clips || !isComplete) return;
    const { id, handle } = folder;
    const summary = { id, handle, clipCount: clips.length, newestClip: clips[0]?.time };
    void rememberFolder(summary).then(setRecentFolders);
  }, [folder, clips, isComplete]);

  const handle = folder?.handle;
  const canPickFolders = 'showDirectoryPicker' in window;
  return {
    state,
    notice,
    dismissNotice: () => setNotice(undefined),
    recentFolders,
    openRecent,
    pickFolder: canPickFolders ? pickFolder : undefined,
    openFiles,
    refresh: handle && (() => openDirectory(handle, true)),
    preferClips: (ids) => {
      preferred.current = ids;
    },
    deleteClips: opened && canPickFolders ? (unwanted) => deleteFrom(opened, unwanted) : undefined,
    folderToConfirm: handle || opened?.deleteAccess ? undefined : folder?.name,
  };
}
