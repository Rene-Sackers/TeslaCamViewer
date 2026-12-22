import { clipsFromFolder, groupFolders, type ClipFolder } from '../domain/buildClips.ts';
import type { Clip, SourceFile } from '../domain/clip.ts';
import { parseEvent, type ClipEvent } from '../domain/event.ts';
import { isPlayableMp4 } from '../media/mp4File.ts';
import { forEachLimited } from '../concurrency.ts';

const PARALLEL_FILES = 16;

async function readEvent(folder: ClipFolder): Promise<ClipEvent | undefined> {
  if (!folder.eventFile) return undefined;
  try {
    return parseEvent(await (await folder.eventFile.open()).text());
  } catch {
    return undefined;
  }
}

/** Builds the list of clips, newest first. Videos themselves are not opened yet. */
export async function loadClips(
  sources: readonly SourceFile[],
  onProgress: (done: number, total: number) => void,
): Promise<Clip[]> {
  const folders = groupFolders(sources);
  const clips: Clip[] = [];
  let done = 0;
  await forEachLimited(folders, PARALLEL_FILES, async (folder) => {
    clips.push(...clipsFromFolder(folder, await readEvent(folder)));
    onProgress(++done, folders.length);
  });
  return clips.toSorted((a, b) => b.time - a.time);
}

/** Finds clips the car encrypted, by checking the start of one video of each. */
export async function findLockedClips(
  clips: readonly Clip[],
  signal: AbortSignal,
): Promise<ReadonlySet<string>> {
  const locked = new Set<string>();
  await forEachLimited(
    clips,
    PARALLEL_FILES,
    async (clip) => {
      const source = clip.segments[0]?.cameras.values().next().value;
      if (!source) return;
      try {
        if (!(await isPlayableMp4(await source.open()))) locked.add(clip.id);
      } catch {
        // An unreadable file is reported when the clip is opened.
      }
    },
    signal,
  );
  return locked;
}
