import { forEachLimited } from '../concurrency.ts';
import { isEventFolderName, splitPath } from '../domain/buildClips.ts';
import type { Clip } from '../domain/clip.ts';
import { describeError, logStep } from '../diagnostics.ts';

const PARALLEL_CLIPS = 8;
const ATTEMPTS = 5;
const RETRY_DELAY_MS = 200;

type Entry = FileSystemDirectoryHandle | FileSystemFileHandle;

interface Listing {
  folder: FileSystemDirectoryHandle;
  entries: ReadonlyMap<string, Entry>;
}

async function removeEntry(entry: Entry): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      await entry.remove();
      return;
    } catch (error) {
      // Files stay locked for a moment after the player has let go of them.
      if (attempt === ATTEMPTS) throw error;
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    }
  }
}

/**
 * Lists folders by their path, which starts with the name of the root itself. Every folder is
 * listed once, because that can take many seconds on a phone.
 */
function createLister(root: FileSystemDirectoryHandle) {
  const listings = new Map<string, Promise<Listing | undefined>>();

  const list = async (path: string): Promise<Listing | undefined> => {
    const { folder: parentPath, name } = splitPath(path);
    const parent = parentPath ? await listOnce(parentPath) : undefined;
    const folder = parentPath ? parent?.entries.get(name) : root;
    if (folder?.kind !== 'directory') return undefined;

    const entries = new Map<string, Entry>();
    for await (const entry of (folder as FileSystemDirectoryHandle).values()) {
      entries.set(entry.name, entry as Entry);
    }
    // Chrome for Android shows a folder it failed to read as an empty one.
    if (entries.size === 0) throw new Error('The browser sees no files in this folder.');
    return { folder: folder as FileSystemDirectoryHandle, entries };
  };

  /** Returns nothing if the folder is no longer there. */
  const listOnce = (path: string) => {
    const listing = listings.get(path) ?? list(path);
    listings.set(path, listing);
    return listing;
  };
  return listOnce;
}

async function deleteClip(list: ReturnType<typeof createLister>, clip: Clip): Promise<void> {
  const namesByFolder = Map.groupBy(clip.files, (file) => splitPath(file.path).folder);
  for (const [path, files] of namesByFolder) {
    const listing = await list(path);
    if (!listing) continue;
    const names = new Set(files.map((file) => splitPath(file.path).name));
    const others = new Set(listing.entries.keys()).difference(names);
    for (const name of names) {
      const entry = listing.entries.get(name);
      if (entry) await removeEntry(entry);
    }
    // If the user keeps other files in the folder, it has to stay.
    if (others.size === 0 && isEventFolderName(splitPath(path).name)) {
      await removeEntry(listing.folder);
    }
  }
}

/** Permanently deletes clips from the disk. Returns the ids of those that could not be deleted. */
export async function deleteClips(
  root: FileSystemDirectoryHandle,
  clips: readonly Clip[],
): Promise<ReadonlySet<string>> {
  const list = createLister(root);
  const failed = new Set<string>();
  await forEachLimited(clips, PARALLEL_CLIPS, async (clip) => {
    try {
      await deleteClip(list, clip);
    } catch (error) {
      console.error(`Could not delete ${clip.id}`, error);
      logStep(`A clip could not be deleted, ${describeError(error)}`);
      failed.add(clip.id);
    }
  });
  return failed;
}
