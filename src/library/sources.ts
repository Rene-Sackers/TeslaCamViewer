import { isEventFolderName, isRelevantFile, splitPath } from '../domain/buildClips.ts';
import type { SourceFile } from '../domain/clip.ts';
import type { FolderCache } from './folderStore.ts';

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

/**
 * Finds all folders that can hold clips. Event folders are recognised by their name and not opened
 * yet, which makes this fast even with hundreds of events.
 */
export async function foldersFromDirectory(
  root: FileSystemDirectoryHandle,
  cache: FolderCache,
): Promise<FolderSource[]> {
  const found: FolderSource[] = [];

  const visit = async (folder: FileSystemDirectoryHandle, path: string, depth: number) => {
    const files: SourceFile[] = [];
    const subfolders: Promise<void>[] = [];
    for await (const entry of folder.values()) {
      if (entry.name.startsWith('.')) continue;
      const entryPath = `${path}/${entry.name}`;
      if (entry.kind === 'file') {
        const handle = entry as FileSystemFileHandle;
        if (isRelevantFile(handle.name)) {
          files.push({ path: entryPath, open: () => handle.getFile() });
        }
      } else if (isEventFolderName(entry.name)) {
        found.push(eventFolder(entry as FileSystemDirectoryHandle, entryPath, cache));
      } else if (depth < MAX_DEPTH) {
        // Folders of the operating system refuse access. Those hold no clips.
        const subfolder = visit(entry as FileSystemDirectoryHandle, entryPath, depth + 1);
        subfolders.push(subfolder.catch(() => undefined));
      }
    }
    if (files.length > 0) found.push({ path, read: async () => ({ files }) });
    await Promise.all(subfolders);
  };

  await visit(root, root.name, 0);
  return found;
}
