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
import { afterUrgent } from '../driveQueue.ts';
import { describeError, logged, logStep } from '../diagnostics.ts';
import type { FolderCache } from './folderStore.ts';
import type { FolderSource } from './sources.ts';

/** Browsers handle these one by one. A long queue would delay the clip the user opens. */
const PARALLEL_FILES = 4;
/** Showing every single clip as it comes in would make the page slow. */
const REPORT_INTERVAL_MS = 200;

export interface Progress {
  done: number;
  /** Undefined while the drive is still being searched. */
  total?: number;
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

/** Events first, newest first. Other folders keep their order. */
function byImportance(a: FolderSource, b: FolderSource): number {
  const [nameA, nameB] = [splitPath(a.path).name, splitPath(b.path).name];
  const [isEventA, isEventB] = [isEventFolderName(nameA), isEventFolderName(nameB)];
  if (isEventA !== isEventB) return isEventA ? -1 : 1;
  if (!isEventA || nameA === nameB) return 0;
  return nameA < nameB ? 1 : -1;
}

export interface LibraryChange {
  added: readonly Clip[];
  /** What became of pending clips, by id. Undefined if there turned out to be no videos. */
  completed: ReadonlyMap<string, Clip | undefined>;
  /** Ids of remembered clips that are no longer on the drive. */
  removed: ReadonlySet<string>;
}

/** Returns the clips after a change, newest first. Clips deleted in the meantime stay away. */
export function applyChange(
  clips: readonly Clip[],
  { added, completed, removed }: LibraryChange,
): readonly Clip[] {
  const updated = clips
    .filter((clip) => !removed.has(clip.id))
    .flatMap((clip) =>
      isPending(clip) && completed.has(clip.id) ? (completed.get(clip.id) ?? []) : clip,
    );
  return [...updated, ...added].toSorted((a, b) => b.time - a.time);
}

/** Folders to read. The preferred ones are looked up at each step, because they change. */
function* inReadingOrder(
  sources: readonly FolderSource[],
  getPreferred: () => readonly string[],
): Generator<FolderSource> {
  const waiting = new Map(sources.toSorted(byImportance).map((source) => [source.path, source]));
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

export interface FoundFolders {
  /** Event folders from an earlier visit, which can be shown without reading anything. */
  remembered: readonly FolderSource[];
  /** The folders that are there now, as they are found. */
  present: AsyncIterable<readonly FolderSource[]>;
}

/**
 * Reports remembered clips right away. New events are reported as soon as they are found, with what
 * the names of their folders tell. Reading those folders to complete them starts with the ids from
 * `getPreferred`, followed by the newest.
 */
export async function loadClips(
  { remembered, present }: FoundFolders,
  cache: FolderCache,
  getPreferred: () => readonly string[],
  onProgress: (change: LibraryChange, progress: Progress) => void,
  signal: AbortSignal,
): Promise<void> {
  let added: Clip[] = [];
  let completed = new Map<string, Clip | undefined>();
  let removed = new Set<string>();
  const progress: Progress = { done: 0 };
  let lastReport = 0;
  const report = () => {
    onProgress({ added, completed, removed }, { ...progress });
    added = [];
    completed = new Map();
    removed = new Set();
    lastReport = performance.now();
  };

  if (remembered.length > 0) {
    added = (await Promise.all(remembered.map((source) => readFolder(source, cache)))).flat();
    logStep(`Remembered ${added.length} clips`);
    report();
  }

  const rememberedPaths = new Set(remembered.map((source) => source.path));
  const presentPaths = new Set<string>();
  const unread = new Map<string, FolderSource>();
  const pending = new Map<string, Clip>();
  let slowest = 0;
  let failures = 0;

  const read = async (source: FolderSource) => {
    unread.delete(source.path);
    const start = performance.now();
    const clip = pending.get(source.path);
    try {
      if (clip) {
        const details = await clip.readDetails!();
        completed.set(source.path, details);
      } else {
        const clips = await readFolder(source, cache);
        // Only looked up now, because `added` can be replaced while the folder is being read.
        added.push(...clips);
      }
    } catch (error) {
      console.warn(`Could not read ${source.path}`, error);
      if (failures++ === 0) logStep(`A folder could not be read, ${describeError(error)}`);
      if (clip) {
        const problem = describeError(error);
        completed.set(source.path, { ...clip, readDetails: undefined, problem });
      }
    }
    slowest = Math.max(slowest, performance.now() - start);
    progress.done++;
  };

  for await (const sources of present) {
    if (signal.aborted) return;
    for (const source of sources) {
      presentPaths.add(source.path);
      // This leaves out clips that were deleted in the meantime, because those were remembered.
      if (rememberedPaths.has(source.path)) {
        progress.done++;
        continue;
      }
      const readDetails = once(async () => (await readFolder(source, cache))[0]);
      const clip = pendingClip(source.path, readDetails);
      if (clip) {
        pending.set(source.path, clip);
        added.push(clip);
      }
      unread.set(source.path, source);
    }
    report();
    // The search can go on for long, so there should be something to watch in the meantime.
    const [first] = inReadingOrder([...unread.values()], getPreferred);
    if (first && pending.has(first.path)) {
      await logged('Read the first clip', read(first));
      report();
      // Remembered clips need the search to find their folder, so it cannot wait for those.
      if (remembered.length === 0) await afterUrgent();
    }
  }

  // A drive that fails looks empty, which is no reason to forget everything that was on it.
  const parentOf = (path: string) => splitPath(path).folder;
  const parents = new Set(Array.from(presentPaths, parentOf));
  const missing = [...rememberedPaths.difference(presentPaths)];
  removed = new Set(missing.filter((path) => parents.has(parentOf(path))));
  for (const path of removed) cache.delete(path);
  progress.total = progress.done + unread.size;
  report();

  const readAll = forEachLimited(
    inReadingOrder([...unread.values()], getPreferred),
    PARALLEL_FILES,
    async (source) => {
      await read(source);
      if (performance.now() - lastReport >= REPORT_INTERVAL_MS) report();
    },
    signal,
  );
  await logged(
    `Read ${unread.size} more folders`,
    readAll,
    () => `slowest ${Math.round(slowest)} ms, ${failures} failed`,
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
