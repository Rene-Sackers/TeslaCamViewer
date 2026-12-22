import { forEachLimited } from '../concurrency.ts';
import {
  clipsFromFolder,
  groupFolders,
  isEventFolderName,
  splitPath,
} from '../domain/buildClips.ts';
import type { Clip, SourceFile } from '../domain/clip.ts';
import { parseEvent } from '../domain/event.ts';
import { isPlayableMp4 } from '../media/mp4File.ts';
import type { FolderCache } from './folderStore.ts';
import type { FolderSource } from './sources.ts';

const PARALLEL_FILES = 16;
/** Showing every single clip as it comes in would make the page slow. */
const REPORT_INTERVAL_MS = 200;

export interface Progress {
  done: number;
  total: number;
}

async function readText(file: SourceFile | undefined): Promise<string | undefined> {
  if (!file) return undefined;
  try {
    return await (await file.open()).text();
  } catch {
    return undefined;
  }
}

async function readFolder(source: FolderSource, cache: FolderCache): Promise<Clip[]> {
  const { files, eventText: knownText } = await source.read();
  const [folder] = groupFolders(files);
  if (!folder) return [];
  const eventText = knownText ?? (await readText(folder.eventFile));

  // An event file that could not be read is tried again next time.
  const isComplete = eventText !== undefined || !folder.eventFile;
  if (isEventFolderName(splitPath(source.path).name) && isComplete && !cache.has(source.path)) {
    const fileNames = files.map((file) => splitPath(file.path).name);
    cache.set(source.path, { fileNames, eventText });
  }
  return clipsFromFolder(folder, eventText === undefined ? undefined : parseEvent(eventText));
}

/** Newest first. RecentClips comes before all events, whose folders are named after their time. */
function byNewest(a: FolderSource, b: FolderSource): number {
  const [nameA, nameB] = [splitPath(a.path).name, splitPath(b.path).name];
  return nameA < nameB ? 1 : nameA > nameB ? -1 : 0;
}

/** Reads all folders and reports the clips in them bit by bit, starting with the newest. */
export async function loadClips(
  sources: readonly FolderSource[],
  cache: FolderCache,
  onProgress: (clips: readonly Clip[], progress: Progress) => void,
  signal: AbortSignal,
): Promise<void> {
  let found: Clip[] = [];
  let done = 0;
  let lastReport = performance.now();
  const report = () => {
    onProgress(found, { done, total: sources.length });
    found = [];
    lastReport = performance.now();
  };

  await forEachLimited(
    sources.toSorted(byNewest),
    PARALLEL_FILES,
    async (source) => {
      try {
        const clips = await readFolder(source, cache);
        // Only looked up now, because `found` can be replaced while the folder is being read.
        found.push(...clips);
      } catch (error) {
        console.warn(`Could not read ${source.path}`, error);
      }
      done++;
      if (performance.now() - lastReport >= REPORT_INTERVAL_MS) report();
    },
    signal,
  );
  report();
}

/** Finds clips the car encrypted, by checking the start of one video of each. */
export async function findLockedClips(
  clips: readonly Clip[],
  cache: FolderCache,
  signal: AbortSignal,
): Promise<ReadonlySet<string>> {
  const locked = new Set<string>();
  await forEachLimited(
    clips,
    PARALLEL_FILES,
    async (clip) => {
      const known = cache.get(clip.id);
      let isLocked = known?.isLocked;
      const video = clip.segments[0]?.cameras.values().next().value;
      if (isLocked === undefined && video) {
        try {
          isLocked = !(await isPlayableMp4(await video.open()));
        } catch {
          // An unreadable file is reported when the clip is opened.
        }
        if (known && isLocked !== undefined) cache.set(clip.id, { ...known, isLocked });
      }
      if (isLocked) locked.add(clip.id);
    },
    signal,
  );
  return locked;
}
