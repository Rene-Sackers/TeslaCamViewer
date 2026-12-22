import { forEachLimited } from '../concurrency.ts';
import {
  clipsFromFolder,
  groupFolders,
  isEventFolderName,
  pendingClip,
  splitPath,
} from '../domain/buildClips.ts';
import { isPending, type Clip, type SourceFile } from '../domain/clip.ts';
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
  const clips: Clip[] = [];
  for (const folder of groupFolders(files)) {
    const eventText = knownText ?? (await readText(folder.eventFile));
    clips.push(
      ...clipsFromFolder(folder, eventText === undefined ? undefined : parseEvent(eventText)),
    );

    // An event file that could not be read is tried again next time.
    const isComplete = eventText !== undefined || !folder.eventFile;
    if (isEventFolderName(splitPath(source.path).name) && isComplete && !cache.has(source.path)) {
      const fileNames = files.map((file) => splitPath(file.path).name);
      cache.set(source.path, { fileNames, eventText });
    }
  }
  return clips;
}

/** Newest first. RecentClips comes before all events, whose folders are named after their time. */
function byNewest(a: FolderSource, b: FolderSource): number {
  const [nameA, nameB] = [splitPath(a.path).name, splitPath(b.path).name];
  return nameA < nameB ? 1 : nameA > nameB ? -1 : 0;
}

export interface LibraryChange {
  added: readonly Clip[];
  /** Complete versions of pending clips by id. Undefined if there turned out to be no videos. */
  completed: ReadonlyMap<string, Clip | undefined>;
}

/** Returns the clips after a change, newest first. Clips deleted in the meantime stay away. */
export function applyChange(
  clips: readonly Clip[],
  { added, completed }: LibraryChange,
): readonly Clip[] {
  const updated = clips.flatMap((clip) =>
    isPending(clip) && completed.has(clip.id) ? (completed.get(clip.id) ?? []) : clip,
  );
  return [...updated, ...added].toSorted((a, b) => b.time - a.time);
}

/** Folders to read. The preferred ones are looked up at each step, because they change. */
function* inReadingOrder(
  sources: readonly FolderSource[],
  getPreferred: () => readonly string[],
): Generator<FolderSource> {
  const waiting = new Map(sources.toSorted(byNewest).map((source) => [source.path, source]));
  while (waiting.size > 0) {
    const preferred = getPreferred().find((path) => waiting.has(path));
    const path = preferred ?? waiting.keys().next().value!;
    const source = waiting.get(path)!;
    waiting.delete(path);
    yield source;
  }
}

function once<T>(task: () => Promise<T>): () => Promise<T> {
  let result: Promise<T> | undefined;
  return () => (result ??= task());
}

/**
 * Reports all events right away with what the names of their folders tell, and then reads the
 * folders to complete them. Starts with the ids from `getPreferred`, followed by the newest.
 */
export async function loadClips(
  sources: readonly FolderSource[],
  cache: FolderCache,
  getPreferred: () => readonly string[],
  onProgress: (change: LibraryChange, progress: Progress) => void,
  signal: AbortSignal,
): Promise<void> {
  const isKnown = (source: FolderSource) => cache.has(source.path);
  const known = sources.filter(isKnown);
  const unknown = sources.filter((source) => !isKnown(source));

  // Nothing has to be read from the drive for these.
  let added = (await Promise.all(known.map((source) => readFolder(source, cache)))).flat();
  let completed = new Map<string, Clip | undefined>();
  let done = known.length;
  let lastReport = 0;
  const report = () => {
    onProgress({ added, completed }, { done, total: sources.length });
    added = [];
    completed = new Map();
    lastReport = performance.now();
  };

  const pending = new Map<string, Clip>();
  for (const source of unknown) {
    const readDetails = once(async () => (await readFolder(source, cache))[0]);
    const clip = pendingClip(source.path, readDetails);
    if (clip) pending.set(source.path, clip);
  }
  added.push(...pending.values());
  report();

  await forEachLimited(
    inReadingOrder(unknown, getPreferred),
    PARALLEL_FILES,
    async (source) => {
      const { readDetails } = pending.get(source.path) ?? {};
      try {
        if (readDetails) {
          const clip = await readDetails();
          completed.set(source.path, clip);
        } else {
          const clips = await readFolder(source, cache);
          // Only looked up now, because `added` can be replaced while the folder is being read.
          added.push(...clips);
        }
      } catch (error) {
        console.warn(`Could not read ${source.path}`, error);
        completed.set(source.path, undefined);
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
