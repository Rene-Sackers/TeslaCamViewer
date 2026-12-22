import { isEventFolderName, isRelevantFile, splitPath } from '../domain/buildClips.ts';
import type { SourceFile } from '../domain/clip.ts';
import type { FolderCache } from './folderStore.ts';

/** Holds no events, but can hold thousands of files. */
const RECENT_CLIPS_NAME = 'recentclips';
/** Deep enough to pick the drive itself, without walking through a whole computer. */
const MAX_DEPTH = 5;

export interface FolderContents {
  files: readonly SourceFile[];
  /** Contents of event.json, if that is already known. */
  eventText?: string;
}

/** A folder with clips. Its contents are only read when needed, because that can be slow. */
export interface FolderSource {
  path: string;
  read(): Promise<FolderContents>;
}

/** Folders in the files from an `<input type="file" webkitdirectory>`. */
export function foldersFromFileList(files: Iterable<File>): FolderSource[] {
  const byFolder = new Map<string, SourceFile[]>();
  for (const file of files) {
    if (!isRelevantFile(file.name)) continue;
    const path = file.webkitRelativePath || file.name;
    const { folder } = splitPath(path);
    const source: SourceFile = { path, open: async () => file };
    const list = byFolder.get(folder);
    if (list) list.push(source);
    else byFolder.set(folder, [source]);
  }
  return Array.from(byFolder, ([path, sources]) => ({
    path,
    read: async () => ({ files: sources }),
  }));
}

async function listFiles(folder: FileSystemDirectoryHandle, path: string): Promise<SourceFile[]> {
  const files: SourceFile[] = [];
  for await (const entry of folder.values()) {
    if (entry.kind !== 'file' || !isRelevantFile(entry.name)) continue;
    const handle = entry as FileSystemFileHandle;
    files.push({ path: `${path}/${handle.name}`, open: () => handle.getFile() });
  }
  return files;
}

/** An event folder. What is in the cache does not have to be read from the drive. */
function eventFolder(
  folder: FileSystemDirectoryHandle,
  path: string,
  cache: FolderCache,
): FolderSource {
  return {
    path,
    async read() {
      const known = cache.get(path);
      if (!known) return { files: await listFiles(folder, path) };
      const files = known.fileNames.map((name) => ({
        path: `${path}/${name}`,
        open: async () => (await folder.getFileHandle(name)).getFile(),
      }));
      return { files, eventText: known.eventText };
    },
  };
}

/** RecentClips. Listing it can take long, so that must not hold up the events. */
function recentFolder(
  folder: FileSystemDirectoryHandle,
  path: string,
  depth: number,
): FolderSource {
  return {
    path,
    async read() {
      const sources = await findFolders(folder, path, depth, new Map());
      const contents = await Promise.all(sources.map((source) => source.read()));
      return { files: contents.flatMap(({ files }) => files) };
    },
  };
}

async function findFolders(
  folder: FileSystemDirectoryHandle,
  path: string,
  depth: number,
  cache: FolderCache,
): Promise<FolderSource[]> {
  const found: FolderSource[] = [];
  const files: SourceFile[] = [];
  const nested: Promise<FolderSource[]>[] = [];
  for await (const entry of folder.values()) {
    if (entry.name.startsWith('.')) continue;
    const entryPath = `${path}/${entry.name}`;
    if (entry.kind === 'file') {
      const handle = entry as FileSystemFileHandle;
      if (isRelevantFile(handle.name)) {
        files.push({ path: entryPath, open: () => handle.getFile() });
      }
      continue;
    }
    const subfolder = entry as FileSystemDirectoryHandle;
    if (isEventFolderName(entry.name)) {
      found.push(eventFolder(subfolder, entryPath, cache));
    } else if (entry.name.toLowerCase() === RECENT_CLIPS_NAME) {
      found.push(recentFolder(subfolder, entryPath, depth + 1));
    } else if (depth < MAX_DEPTH) {
      // Folders of the operating system refuse access. Those hold no clips.
      nested.push(findFolders(subfolder, entryPath, depth + 1, cache).catch(() => []));
    }
  }
  if (files.length > 0) found.push({ path, read: async () => ({ files }) });
  return [...found, ...(await Promise.all(nested)).flat()];
}

/**
 * Finds all folders that can hold clips. Event folders are recognised by their name and not opened
 * yet, which makes this fast even with hundreds of events.
 */
export function foldersFromDirectory(
  root: FileSystemDirectoryHandle,
  cache: FolderCache,
): Promise<FolderSource[]> {
  return findFolders(root, root.name, 0, cache);
}
