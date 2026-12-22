import { isEventFolderName, isRelevantFile, splitPath } from '../domain/buildClips.ts';
import type { SourceFile } from '../domain/clip.ts';
import { describeError, logStep } from '../diagnostics.ts';
import type { KnownFolder } from './folderStore.ts';

/** Holds no events, but can hold thousands of files. */
const RECENT_CLIPS = 'recentclips';
const CAR_FOLDERS = ['teslacam', 'savedclips', 'sentryclips', RECENT_CLIPS];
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
  /** Set for event folders the browser gave lasting access to. */
  directory?: FileSystemDirectoryHandle;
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

/** Lists a folder. Browsers only return the entries once they have all of them. */
async function listEntries(
  folder: FileSystemDirectoryHandle,
  /** Logs how long it took under this name. */
  label?: string,
): Promise<(FileSystemDirectoryHandle | FileSystemFileHandle)[]> {
  const start = performance.now();
  if (label) logStep(`List ${label}: started`);
  const entries = [];
  for await (const entry of folder.values()) {
    entries.push(entry as FileSystemDirectoryHandle | FileSystemFileHandle);
  }
  if (label) {
    const duration = Math.round(performance.now() - start);
    const folders = entries.filter((entry) => entry.kind === 'directory').length;
    const files = entries.length - folders;
    logStep(`List ${label}: ${duration} ms, ${folders} folders, ${files} files`);
  }
  return entries;
}

/** Enough to see in the log how the drive behaves. */
const LOGGED_EVENTS = 5;
let eventListings = 0;

/** Lists an event folder. */
async function listFiles(folder: FileSystemDirectoryHandle, path: string): Promise<SourceFile[]> {
  const label = eventListings++ < LOGGED_EVENTS ? 'an event' : undefined;
  // Chrome for Android shows a folder it failed to read as an empty one, so that is tried again.
  let entries = await listEntries(folder, label);
  if (entries.length === 0) entries = await listEntries(folder, label && `${label} again`);
  if (entries.length === 0) {
    throw new DOMException('The browser sees no files in this folder.', 'NotFoundError');
  }
  return entries
    .filter((entry) => entry.kind === 'file')
    .filter((file) => isRelevantFile(file.name))
    .map((file) => ({ path: `${path}/${file.name}`, open: () => file.getFile() }));
}

/** An event folder that was read before. Only opening a video needs the drive. */
export function rememberedFolder(
  path: string,
  { fileNames, eventText }: KnownFolder,
  findFolder: (path: string) => Promise<FileSystemDirectoryHandle>,
): FolderSource {
  // Files are not looked up one by one, because Chrome for Android lists the folder each time.
  let listing: Promise<readonly SourceFile[]> | undefined;
  const open = async (filePath: string) => {
    listing ??= findFolder(path).then((folder) => listFiles(folder, path));
    try {
      const file = (await listing).find((candidate) => candidate.path === filePath);
      if (!file) throw new DOMException('The file is not in its folder.', 'NotFoundError');
      return await file.open();
    } catch (error) {
      // The drive may be back at the next attempt.
      listing = undefined;
      throw error;
    }
  };
  const files = fileNames.map((name): SourceFile => {
    const filePath = `${path}/${name}`;
    return { path: filePath, open: () => open(filePath) };
  });
  return { path, read: async () => ({ files, eventText }) };
}

/** A folder that can hold a lot, but no events that are worth waiting for. */
function lazyFolder(folder: FileSystemDirectoryHandle, path: string, depth: number): FolderSource {
  return {
    path,
    async read() {
      const files: SourceFile[] = [];
      for await (const sources of findFolders(folder, path, depth)) {
        for (const source of sources) files.push(...(await source.read()).files);
      }
      return { files };
    },
  };
}

const isCarFolder = ({ name }: { name: string }) => CAR_FOLDERS.includes(name.toLowerCase());

/** Finds the folders with clips, and returns those of each folder as soon as it is listed. */
async function* findFolders(
  folder: FileSystemDirectoryHandle,
  path: string,
  depth: number,
): AsyncGenerator<readonly FolderSource[]> {
  const found: FolderSource[] = [];
  const files: SourceFile[] = [];
  const subfolders: FileSystemDirectoryHandle[] = [];
  // Other names can say something about the user, and do not belong in the log.
  const label = isCarFolder(folder) ? folder.name : depth === 0 ? 'the chosen folder' : undefined;
  for (const entry of await listEntries(folder, label)) {
    if (entry.name.startsWith('.')) continue;
    const entryPath = `${path}/${entry.name}`;
    if (entry.kind === 'file') {
      if (isRelevantFile(entry.name)) files.push({ path: entryPath, open: () => entry.getFile() });
    } else if (isEventFolderName(entry.name)) {
      const read = async () => ({ files: await listFiles(entry, entryPath) });
      found.push({ path: entryPath, directory: entry, read });
    } else {
      subfolders.push(entry);
    }
  }
  if (files.length > 0) found.push({ path, read: async () => ({ files }) });
  if (found.length > 0) yield found;
  if (depth === MAX_DEPTH) return;

  // Next to the folders of the car, a drive can hold anything. That is left for last.
  const hasCarFolders = subfolders.some(isCarFolder);
  const later: FolderSource[] = [];
  for (const subfolder of subfolders) {
    const subpath = `${path}/${subfolder.name}`;
    const isRecent = subfolder.name.toLowerCase() === RECENT_CLIPS;
    if (isRecent || (hasCarFolders && !isCarFolder(subfolder))) {
      later.push(lazyFolder(subfolder, subpath, depth + 1));
      continue;
    }
    try {
      yield* findFolders(subfolder, subpath, depth + 1);
    } catch (error) {
      // Folders of the operating system refuse access. Those hold no clips.
      logStep(`A folder could not be listed, ${describeError(error)}`);
    }
  }
  if (later.length > 0) yield later;
}

export interface FolderSearch {
  /** Folders that can hold clips, in the order they are found. */
  found: AsyncIterable<readonly FolderSource[]>;
  /** Finds an event folder by its path. Waits for the search if it is not known yet. */
  findDirectory(path: string): Promise<FileSystemDirectoryHandle>;
}

/**
 * Searches a folder for clips. Event folders are recognised by their name and not opened yet. The
 * search only continues when more is asked for, because browsers handle one listing at a time.
 */
export function searchDirectory(root: FileSystemDirectoryHandle): FolderSearch {
  const directories = new Map<string, FileSystemDirectoryHandle>();
  const { promise: finished, resolve: finish } = Promise.withResolvers<void>();
  async function* search() {
    try {
      for await (const sources of findFolders(root, root.name, 0)) {
        for (const { path, directory } of sources) if (directory) directories.set(path, directory);
        yield sources;
      }
    } finally {
      finish();
    }
  }
  return {
    found: search(),
    async findDirectory(path) {
      if (!directories.has(path)) await finished;
      const directory = directories.get(path);
      if (!directory) throw new DOMException('The folder is gone.', 'NotFoundError');
      return directory;
    },
  };
}
