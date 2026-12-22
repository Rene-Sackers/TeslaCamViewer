import { isRelevantFile } from '../domain/buildClips.ts';
import type { SourceFile } from '../domain/clip.ts';

/** Deep enough to pick the drive itself, without walking through a whole computer. */
const MAX_DEPTH = 5;

/** Files from an `<input type="file" webkitdirectory>`. */
export function sourcesFromFileList(files: Iterable<File>): SourceFile[] {
  return Array.from(files)
    .filter((file) => isRelevantFile(file.name))
    .map((file) => ({ path: file.webkitRelativePath || file.name, open: async () => file }));
}

/** Lists the relevant files in a folder and its subfolders. */
export async function sourcesFromDirectory(
  root: FileSystemDirectoryHandle,
  onProgress: (fileCount: number) => void,
): Promise<SourceFile[]> {
  const sources: SourceFile[] = [];

  const visit = async (folder: FileSystemDirectoryHandle, path: string, depth: number) => {
    const subfolders: Promise<void>[] = [];
    for await (const entry of folder.values()) {
      if (entry.name.startsWith('.')) continue;
      const entryPath = `${path}/${entry.name}`;
      if (entry.kind === 'file') {
        const handle = entry as FileSystemFileHandle;
        if (isRelevantFile(handle.name)) {
          sources.push({ path: entryPath, open: () => handle.getFile() });
        }
      } else if (depth < MAX_DEPTH) {
        // Folders of the operating system refuse access. Those hold no clips.
        const subfolder = visit(entry as FileSystemDirectoryHandle, entryPath, depth + 1);
        subfolders.push(subfolder.catch(() => undefined));
      }
    }
    await Promise.all(subfolders);
    onProgress(sources.length);
  };

  await visit(root, root.name, 0);
  return sources;
}
