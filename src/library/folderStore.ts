import type { WallTime } from '../domain/wallTime.ts';

/** Remembers the last opened folders, in browsers that support this. */

export interface RecentFolder {
  handle: FileSystemDirectoryHandle;
  /** What was in it, because most of these folders are simply called TeslaCam. */
  clipCount: number;
  newestClip?: WallTime;
}

const DATABASE = 'teslacam-viewer';
const STORE = 'folders';
const KEY = 'recent';
const MAX_FOLDERS = 5;

function asPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function openStore(mode: IDBTransactionMode): Promise<IDBObjectStore> {
  const request = indexedDB.open(DATABASE, 1);
  request.onupgradeneeded = () => request.result.createObjectStore(STORE);
  const database = await asPromise(request);
  const transaction = database.transaction(STORE, mode);
  transaction.oncomplete = () => database.close();
  return transaction.objectStore(STORE);
}

/** Most recently opened first. */
export async function recallFolders(): Promise<RecentFolder[]> {
  if (!window.showDirectoryPicker) return [];
  try {
    const store = await openStore('readonly');
    return (await asPromise<RecentFolder[] | undefined>(store.get(KEY))) ?? [];
  } catch {
    return [];
  }
}

/** Puts a folder at the top of the list and returns the new list. */
export async function rememberFolder(folder: RecentFolder): Promise<RecentFolder[]> {
  const others: RecentFolder[] = [];
  for (const known of await recallFolders()) {
    if (!(await known.handle.isSameEntry(folder.handle))) others.push(known);
  }
  const folders = [folder, ...others].slice(0, MAX_FOLDERS);
  try {
    await asPromise((await openStore('readwrite')).put(folders, KEY));
  } catch (error) {
    // Private browsing can block storage. The app works without it.
    console.warn('Could not remember the folder', error);
  }
  return folders;
}
