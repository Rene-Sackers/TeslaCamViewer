import type { WallTime } from '../domain/wallTime.ts';

/** Keeps the last opened folders and what was in them, in browsers that can reopen folders. */

export interface RecentFolder {
  id: string;
  handle: FileSystemDirectoryHandle;
  /** What was in it, because most of these folders are simply called TeslaCam. */
  clipCount: number;
  newestClip?: WallTime;
}

/** What is known about an event folder. The car does not change these after writing them. */
export interface KnownFolder {
  fileNames: readonly string[];
  /** Contents of event.json. */
  eventText?: string;
  /** Whether the car encrypted the videos. Undefined if that was not checked yet. */
  isLocked?: boolean;
}

/** Known event folders by path. */
export type FolderCache = Map<string, KnownFolder>;

const DATABASE = 'teslacam-viewer';
const DATABASE_VERSION = 2;
const FOLDERS = 'folders';
const CACHES = 'caches';
const RECENT_KEY = 'recent';
const MAX_FOLDERS = 5;

function asPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Folders remembered by the first version have no id. */
function addIds(store: IDBObjectStore): void {
  const request: IDBRequest<Omit<RecentFolder, 'id'>[] | undefined> = store.get(RECENT_KEY);
  request.onsuccess = () => {
    const folders = request.result?.map((folder) => ({ ...folder, id: crypto.randomUUID() }));
    if (folders) store.put(folders, RECENT_KEY);
  };
}

async function openStore(name: string, mode: IDBTransactionMode): Promise<IDBObjectStore> {
  const request = indexedDB.open(DATABASE, DATABASE_VERSION);
  request.onupgradeneeded = ({ oldVersion }) => {
    const { objectStoreNames } = request.result;
    for (const store of [FOLDERS, CACHES]) {
      if (!objectStoreNames.contains(store)) request.result.createObjectStore(store);
    }
    if (oldVersion === 1) addIds(request.transaction!.objectStore(FOLDERS));
  };
  const database = await asPromise(request);
  const transaction = database.transaction(name, mode);
  transaction.oncomplete = () => database.close();
  return transaction.objectStore(name);
}

/** Private browsing can block storage. The app works without it. */
async function tryStorage<T>(action: () => Promise<T>): Promise<T | undefined> {
  try {
    return await action();
  } catch (error) {
    console.warn('Browser storage is not available', error);
    return undefined;
  }
}

/** Most recently opened first. */
export async function recallFolders(): Promise<RecentFolder[]> {
  if (!window.showDirectoryPicker) return [];
  const folders = await tryStorage(async () =>
    asPromise<RecentFolder[] | undefined>((await openStore(FOLDERS, 'readonly')).get(RECENT_KEY)),
  );
  return folders ?? [];
}

/** The id under which a folder is remembered, or a new one. */
export async function identifyFolder(handle: FileSystemDirectoryHandle): Promise<string> {
  for (const known of await recallFolders()) {
    if (await known.handle.isSameEntry(handle)) return known.id;
  }
  return crypto.randomUUID();
}

/** Puts a folder at the top of the list and returns the new list. */
export async function rememberFolder(folder: RecentFolder): Promise<RecentFolder[]> {
  const others = (await recallFolders()).filter((known) => known.id !== folder.id);
  const folders = [folder, ...others];
  const kept = folders.slice(0, MAX_FOLDERS);
  await tryStorage(async () => {
    await asPromise((await openStore(FOLDERS, 'readwrite')).put(kept, RECENT_KEY));
    const caches = await openStore(CACHES, 'readwrite');
    for (const { id } of folders.slice(MAX_FOLDERS)) caches.delete(id);
  });
  return kept;
}

export async function loadCache(folderId: string): Promise<FolderCache> {
  const cache = await tryStorage(async () =>
    asPromise<FolderCache | undefined>((await openStore(CACHES, 'readonly')).get(folderId)),
  );
  return cache ?? new Map();
}

export async function saveCache(folderId: string, cache: FolderCache): Promise<void> {
  await tryStorage(async () =>
    asPromise((await openStore(CACHES, 'readwrite')).put(cache, folderId)),
  );
}
