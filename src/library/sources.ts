import { isEventFolderName, isRelevantFile, splitPath } from '../domain/buildClips.ts';
import type { SourceFile } from '../domain/clip.ts';
import { logged } from '../diagnostics.ts';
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

async function listFiles(folder: FileSystemDirectoryHandle, path: string): Promise<SourceFile[]> {
  const files: SourceFile[] = [];
  for await (const entry of folder.values()) {
    if (entry.kind !== 'file' || !isRelevantFile(entry.name)) continue;
    const handle = entry as FileSystemFileHandle;
    files.push({ path: `${path}/${handle.name}`, open: () => handle.getFile() });
  }
  return files;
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
      for (const source of await findFolders(folder, path, depth)) {
        files.push(...(await source.read()).files);
      }
      return { files };
    },
  };
}

const count = (found: readonly FolderSource[]) => `${found.length} folders with clips`;

async function findFolders(
  folder: FileSystemDirectoryHandle,
  path: string,
  depth: number,
): Promise<FolderSource[]> {
  const events: FolderSource[] = [];
  const files: SourceFile[] = [];
  const subfolders: FileSystemDirectoryHandle[] = [];
  for await (const entry of folder.values()) {
    if (entry.name.startsWith('.')) continue;
    const entryPath = `${path}/${entry.name}`;
    if (entry.kind === 'directory') {
      const directory = entry as FileSystemDirectoryHandle;
      if (isEventFolderName(entry.name)) {
        const read = async () => ({ files: await listFiles(directory, entryPath) });
        events.push({ path: entryPath, directory, read });
      } else {
        subfolders.push(directory);
      }
    } else if (isRelevantFile(entry.name)) {
      const handle = entry as FileSystemFileHandle;
      files.push({ path: entryPath, open: () => handle.getFile() });
    }
  }
  const own: FolderSource[] = files.length > 0 ? [{ path, read: async () => ({ files }) }] : [];
  if (depth === MAX_DEPTH) return [...events, ...own];

  // Next to the folders of the car, a drive can hold anything. That is left for last.
  const isCarFolder = ({ name }: { name: string }) => CAR_FOLDERS.includes(name.toLowerCase());
  const hasCarFolders = subfolders.some(isCarFolder);
  const later: FolderSource[] = [];
  const nested: FolderSource[] = [];
  for (const subfolder of subfolders) {
    const { name } = subfolder;
    const subpath = `${path}/${name}`;
    const isRecent = name.toLowerCase() === RECENT_CLIPS;
    if (isRecent || (hasCarFolders && !isCarFolder(subfolder))) {
      later.push(lazyFolder(subfolder, subpath, depth + 1));
      continue;
    }
    // One at a time, so that a clip the user opens does not have to wait for all of them.
    const listing = findFolders(subfolder, subpath, depth + 1);
    try {
      nested.push(
        ...(await (isCarFolder(subfolder) ? logged(`List ${name}`, listing, count) : listing)),
      );
    } catch {
      // Folders of the operating system refuse access. Those hold no clips.
    }
  }
  return [...events, ...own, ...nested, ...later];
}

/**
 * Finds all folders that can hold clips. Event folders are recognised by their name and not opened
 * yet, which makes this fast even with hundreds of events.
 */
export function foldersFromDirectory(root: FileSystemDirectoryHandle): Promise<FolderSource[]> {
  return logged('List the chosen folder', findFolders(root, root.name, 0), count);
}
