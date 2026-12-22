/** Remembers the last opened folder, in browsers that support this. */

const DATABASE = 'teslacam-viewer';
const STORE = 'folders';
const KEY = 'last';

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

export async function rememberFolder(folder: FileSystemDirectoryHandle): Promise<void> {
  try {
    await asPromise((await openStore('readwrite')).put(folder, KEY));
  } catch (error) {
    // Private browsing can block storage. The app works without it.
    console.warn('Could not remember the folder', error);
  }
}

export async function recallFolder(): Promise<FileSystemDirectoryHandle | undefined> {
  if (!window.showDirectoryPicker) return undefined;
  try {
    return await asPromise<FileSystemDirectoryHandle | undefined>(
      (await openStore('readonly')).get(KEY),
    );
  } catch {
    return undefined;
  }
}
