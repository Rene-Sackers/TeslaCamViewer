import { forEachLimited } from '../concurrency.ts';
import { isEventFolderName, splitPath } from '../domain/buildClips.ts';
import type { Clip } from '../domain/clip.ts';

const PARALLEL_CLIPS = 8;
const ATTEMPTS = 5;
const RETRY_DELAY_MS = 200;

function isMissing(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'NotFoundError';
}

/** Removes a file or an empty folder. It counts as removed if it was already gone. */
async function removeEntry(folder: FileSystemDirectoryHandle, name: string): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      await folder.removeEntry(name);
      return;
    } catch (error) {
      if (isMissing(error)) return;
      // Files stay locked for a moment after the player has let go of them.
      if (attempt === ATTEMPTS) throw error;
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    }
  }
}

/** Finds a folder by its path, which starts with the name of the root itself. */
async function openFolder(
  root: FileSystemDirectoryHandle,
  path: string,
): Promise<FileSystemDirectoryHandle> {
  let folder = root;
  for (const name of path.split('/').slice(1)) folder = await folder.getDirectoryHandle(name);
  return folder;
}

async function deleteClip(root: FileSystemDirectoryHandle, clip: Clip): Promise<void> {
  const folderPaths = new Set(clip.files.map((file) => splitPath(file.path).folder));
  for (const path of folderPaths) {
    let folder: FileSystemDirectoryHandle;
    try {
      folder = await openFolder(root, path);
    } catch (error) {
      if (isMissing(error)) continue;
      throw error;
    }
    for (const file of clip.files) {
      const { folder: filePath, name } = splitPath(file.path);
      if (filePath === path) await removeEntry(folder, name);
    }

    const { folder: parentPath, name } = splitPath(path);
    if (parentPath && isEventFolderName(name)) {
      const parent = await openFolder(root, parentPath);
      // This fails if the user keeps other files in the folder, which then have to stay.
      await removeEntry(parent, name).catch(() => undefined);
    }
  }
}

/** Permanently deletes clips from the disk. Returns the ids of those that could not be deleted. */
export async function deleteClips(
  root: FileSystemDirectoryHandle,
  clips: readonly Clip[],
): Promise<ReadonlySet<string>> {
  const failed = new Set<string>();
  await forEachLimited(clips, PARALLEL_CLIPS, async (clip) => {
    try {
      await deleteClip(root, clip);
    } catch (error) {
      console.error(`Could not delete ${clip.id}`, error);
      failed.add(clip.id);
    }
  });
  return failed;
}
