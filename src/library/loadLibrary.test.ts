import { describe, expect, it, vi } from 'vitest';
import { isPending, type Clip } from '../domain/clip.ts';
import { fakeSegment } from '../domain/testing.ts';
import type { FolderCache } from './folderStore.ts';
import { applyChange, loadClips, type LibraryChange, type Progress } from './loadLibrary.ts';
import { rememberedFolder, searchDirectory, type FolderSource } from './sources.ts';

interface FakeFolder {
  [name: string]: FakeFolder | string;
}

/** Folder on disk that records which folders were listed and which files were opened. */
function fakeDirectory(name: string, entries: FakeFolder, reads: string[], path = name) {
  const file = (child: string) => ({
    kind: 'file',
    name: child,
    async getFile() {
      reads.push(`${path}/${child}`);
      return new File([entries[child] as string], child);
    },
  });
  return {
    kind: 'directory',
    name,
    async *values() {
      reads.push(path);
      for (const [child, content] of Object.entries(entries)) {
        if (typeof content === 'string') yield file(child);
        else yield fakeDirectory(child, content, reads, `${path}/${child}`);
      }
    },
  } as unknown as FileSystemDirectoryHandle;
}

const event = (city: string) => JSON.stringify({ city, reason: 'user_interaction_honk' });
const drive = (): FakeFolder => ({
  RecentClips: { '2026-01-03_10-00-00-front.mp4': '' },
  SavedClips: {
    '2026-01-01_10-05-00': { '2026-01-01_10-04-00-front.mp4': '', 'event.json': event('Old') },
    '2026-01-02_10-05-00': { '2026-01-02_10-04-00-front.mp4': '', 'event.json': event('New') },
  },
});

async function findAll(root: FileSystemDirectoryHandle): Promise<FolderSource[]> {
  const sources: FolderSource[] = [];
  for await (const found of searchDirectory(root).found) sources.push(...found);
  return sources;
}

async function* asFound(sources: readonly FolderSource[]) {
  yield sources;
}

async function load(
  present: readonly FolderSource[],
  cache: FolderCache,
  preferred: readonly string[] = [],
) {
  const findFolder = async (path: string) =>
    present.find((source) => source.path === path)!.directory!;
  const remembered = Array.from(cache, ([path, known]) =>
    rememberedFolder(path, known, findFolder),
  );
  let clips: readonly Clip[] = [];
  const changes: LibraryChange[] = [];
  let progress: Progress | undefined;
  const report = (change: LibraryChange, latest: Progress) => {
    changes.push(change);
    clips = applyChange(clips, change);
    progress = latest;
  };
  await loadClips(
    { remembered, present: asFound(present) },
    cache,
    () => preferred,
    report,
    new AbortController().signal,
  );
  return { clips, changes, progress };
}

async function open(entries: FakeFolder, cache: FolderCache, preferred?: readonly string[]) {
  const reads: string[] = [];
  const sources = await findAll(fakeDirectory('TeslaCam', entries, reads));
  return { ...(await load(sources, cache, preferred)), reads };
}

describe('loading a folder', () => {
  it('finds the clips of all folders', async () => {
    const { clips, progress } = await open(drive(), new Map());
    expect(clips.map((clip) => clip.event?.city ?? clip.type)).toEqual(['recent', 'New', 'Old']);
    expect(progress).toEqual({ done: 3, total: 3 });
  });

  it('shows events before reading their folders', async () => {
    const reads: string[] = [];
    const root = fakeDirectory('TeslaCam', drive(), reads);
    const sources = await findAll(root);
    expect(reads).toEqual(['TeslaCam', 'TeslaCam/SavedClips']);
    const { changes, clips } = await load(sources, new Map());
    expect(changes[0]!.added.map(({ id, type }) => [id, type])).toEqual([
      ['TeslaCam/SavedClips/2026-01-01_10-05-00', 'saved'],
      ['TeslaCam/SavedClips/2026-01-02_10-05-00', 'saved'],
    ]);
    expect(changes[0]!.added.every(isPending)).toBe(true);
    expect(clips.some(isPending)).toBe(false);
  });

  it('reads the clips the user is looking at first', async () => {
    const entries: FakeFolder = { SavedClips: {} };
    const pathOf = (day: number) => `TeslaCam/SavedClips/2026-01-${day}_10-05-00`;
    for (let day = 10; day < 31; day++) {
      const video = { [`2026-01-${day}_10-04-00-front.mp4`]: '' };
      (entries.SavedClips as FakeFolder)[`2026-01-${day}_10-05-00`] = video;
    }
    const { reads } = await open(entries, new Map(), [pathOf(12), pathOf(20)]);
    expect(reads.slice(2, 5)).toEqual([pathOf(12), pathOf(20), pathOf(30)]);
  });

  it('drops event folders without videos', async () => {
    const entries = drive();
    (entries.SavedClips as FakeFolder)['2026-01-04_10-05-00'] = { 'event.json': event('Empty') };
    const { changes, clips } = await open(entries, new Map());
    expect(changes[0]!.added).toHaveLength(3);
    expect(clips).toHaveLength(3);
    expect(clips.some(isPending)).toBe(false);
  });

  it('does not bring back a clip that was deleted before it was read', async () => {
    const sources = await findAll(fakeDirectory('TeslaCam', drive(), []));
    const { changes } = await load(sources, new Map());
    const [first, ...others] = changes;
    let clips = applyChange([], first!).filter((clip) => !clip.id.includes('2026-01-02'));
    for (const change of others) clips = [...applyChange(clips, change)];
    expect(clips.map((clip) => clip.event?.city ?? clip.type)).toEqual(['recent', 'Old']);
  });

  it('knows the files of a clip that is deleted before it was read', async () => {
    const reads: string[] = [];
    const sources = await findAll(fakeDirectory('TeslaCam', drive(), reads));
    const { changes } = await load(sources, new Map());
    const readBefore = reads.length;
    const details = await changes[0]!.added[0]!.readDetails!();
    expect(details!.files).toHaveLength(2);
    expect(reads).toHaveLength(readBefore);
  });

  it('does not read known event folders again', async () => {
    const cache: FolderCache = new Map();
    const first = await open(drive(), cache);
    const second = await open(drive(), cache);
    expect(second.reads).toEqual(['TeslaCam', 'TeslaCam/SavedClips', 'TeslaCam/RecentClips']);
    expect(second.changes[0]!.added.map((clip) => clip.event?.city)).toEqual(
      expect.arrayContaining(['New', 'Old']),
    );
    expect(second.clips.map((clip) => clip.event)).toEqual(first.clips.map((clip) => clip.event));
  });

  it('lists a known event folder once to open all its videos', async () => {
    const cache: FolderCache = new Map();
    await open(drive(), cache);
    const { clips, reads } = await open(drive(), cache);
    reads.length = 0;
    const [video, event] = await Promise.all(clips[1]!.files.map((file) => file.open()));
    expect([video!.name, event!.name]).toEqual(['2026-01-02_10-04-00-front.mp4', 'event.json']);
    expect(reads).toEqual([
      'TeslaCam/SavedClips/2026-01-02_10-05-00',
      'TeslaCam/SavedClips/2026-01-02_10-05-00/2026-01-02_10-04-00-front.mp4',
      'TeslaCam/SavedClips/2026-01-02_10-05-00/event.json',
    ]);
  });

  it('forgets known event folders that are gone', async () => {
    const cache: FolderCache = new Map();
    await open(drive(), cache);
    const entries = drive();
    delete (entries.SavedClips as FakeFolder)['2026-01-01_10-05-00'];
    const { clips } = await open(entries, cache);
    expect(clips.map((clip) => clip.event?.city ?? clip.type)).toEqual(['recent', 'New']);
    expect(cache.size).toBe(1);
  });

  it('leaves unrelated folders on the drive for last', async () => {
    const reads: string[] = [];
    const entries: FakeFolder = {
      Archive: { '2025-01-01_10-05-00': { '2025-01-01_10-04-00-front.mp4': '' } },
      TeslaCam: drive(),
    };
    const sources = await findAll(fakeDirectory('Drive', entries, reads));
    expect(reads).toEqual(['Drive', 'Drive/TeslaCam', 'Drive/TeslaCam/SavedClips']);
    const { clips } = await load(sources, new Map());
    expect(clips).toHaveLength(4);
    const newestEvent = 'Drive/TeslaCam/SavedClips/2026-01-02_10-05-00';
    expect(reads.indexOf('Drive/Archive')).toBeGreaterThan(reads.indexOf(newestEvent));
  });

  it('finds new event folders next to known ones', async () => {
    const cache: FolderCache = new Map();
    await open(drive(), cache);
    const entries = drive();
    (entries.SavedClips as FakeFolder)['2026-01-04_10-05-00'] = {
      '2026-01-04_10-04-00-front.mp4': '',
    };
    const { clips, reads } = await open(entries, cache);
    expect(clips).toHaveLength(4);
    expect(reads).toContain('TeslaCam/SavedClips/2026-01-04_10-05-00');
  });

  it('reports every clip once when folders finish at different times', async () => {
    vi.useFakeTimers();
    const sources = Array.from({ length: 60 }, (_, index): FolderSource => {
      const path = `TeslaCam/RecentClips/${index}`;
      const files = fakeSegment(path, '2026-01-01_10-00-00', ['front']);
      const read = async () => {
        await new Promise((resolve) => setTimeout(resolve, 50 + (index % 7) * 90));
        return { files };
      };
      return { path, read };
    });
    const loading = load(sources, new Map());
    await vi.runAllTimersAsync();
    const { clips } = await loading;
    vi.useRealTimers();
    expect(new Set(clips.map((clip) => clip.id)).size).toBe(60);
    expect(clips).toHaveLength(60);
  });

  it('keeps a clip that cannot be read, and says why', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const broken: FolderSource = {
      path: 'TeslaCam/SavedClips/2026-01-05_10-05-00',
      read: async () => Promise.reject(new Error('unplugged')),
    };
    const sources = await findAll(fakeDirectory('TeslaCam', drive(), []));
    const { clips, progress } = await load([broken, ...sources], new Map());
    expect(clips).toHaveLength(4);
    expect(clips.map((clip) => clip.problem).filter(Boolean)).toEqual(['Error: unplugged']);
    expect(progress?.done).toBe(4);
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it('shows and reads the first events while the search goes on', async () => {
    const reads: string[] = [];
    const entries = drive();
    entries.SentryClips = { '2026-01-05_10-05-00': { '2026-01-05_10-04-00-front.mp4': '' } };
    const { found } = searchDirectory(fakeDirectory('TeslaCam', entries, reads));
    const readsAtReport: (readonly string[])[] = [];
    await loadClips(
      { remembered: [], present: found },
      new Map(),
      () => [],
      () => readsAtReport.push([...reads]),
      new AbortController().signal,
    );
    expect(readsAtReport[0]).toEqual(['TeslaCam', 'TeslaCam/SavedClips']);
    expect(readsAtReport[1]).toContain('TeslaCam/SavedClips/2026-01-02_10-05-00');
    expect(readsAtReport[1]).not.toContain('TeslaCam/SentryClips');
  });

  it('keeps clips whose folder looks empty, and does not remember them as such', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const cache: FolderCache = new Map();
    const entries = drive();
    (entries.SavedClips as FakeFolder)['2026-01-02_10-05-00'] = {};
    const { clips } = await open(entries, cache);
    expect(clips).toHaveLength(3);
    expect(clips[1]!.problem).toContain('no files');
    expect(cache.size).toBe(1);
    warn.mockRestore();
  });

  it('remembers its events when their folder looks empty', async () => {
    const cache: FolderCache = new Map();
    await open(drive(), cache);
    const { clips } = await open({ SavedClips: {} }, cache);
    expect(clips).toHaveLength(2);
    expect(cache.size).toBe(2);
  });
});
