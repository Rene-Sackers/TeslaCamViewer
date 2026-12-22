import { describe, expect, it } from 'vitest';
import { clipsFromFolder, groupFolders } from '../domain/buildClips.ts';
import type { Clip } from '../domain/clip.ts';
import { fakeSegment, fakeSource } from '../domain/testing.ts';
import { deleteClips } from './deleteClips.ts';

type Tree = Map<string, Tree | null>;

/** Just enough of a folder on disk. Files are `null`. */
function fakeFolder(name: string, entries: Tree, locked = new Set<string>()) {
  return {
    name,
    async getDirectoryHandle(child: string) {
      const found = entries.get(child);
      if (!found) throw new DOMException('', 'NotFoundError');
      return fakeFolder(child, found, locked);
    },
    async removeEntry(child: string) {
      if (locked.has(child)) throw new DOMException('', 'NoModificationAllowedError');
      if (!entries.has(child)) throw new DOMException('', 'NotFoundError');
      if (entries.get(child)?.size) throw new DOMException('', 'InvalidModificationError');
      entries.delete(child);
    },
  } as unknown as FileSystemDirectoryHandle;
}

function treeOf(paths: string[]): Tree {
  const root: Tree = new Map();
  for (const path of paths) {
    const parts = path.split('/').slice(1);
    const name = parts.pop()!;
    let folder = root;
    for (const part of parts) {
      if (!folder.has(part)) folder.set(part, new Map());
      folder = folder.get(part)!;
    }
    folder.set(name, null);
  }
  return root;
}

function list(tree: Tree, prefix = ''): string[] {
  return [...tree].flatMap(([name, child]) =>
    child ? [`${prefix}${name}/`, ...list(child, `${prefix}${name}/`)] : [prefix + name],
  );
}

const EVENT = 'TeslaCam/SavedClips/2026-01-01_10-05-00';
const OTHER_EVENT = 'TeslaCam/SavedClips/2026-01-02_10-05-00';
const RECENT = 'TeslaCam/RecentClips';

const files = [
  ...fakeSegment(EVENT, '2026-01-01_10-00-00', ['front', 'back']),
  fakeSource(`${EVENT}/event.json`),
  fakeSource(`${EVENT}/thumb.png`),
  ...fakeSegment(OTHER_EVENT, '2026-01-02_10-00-00', ['front']),
  ...fakeSegment(RECENT, '2026-01-03_10-00-00', ['front', 'back']),
  ...fakeSegment(RECENT, '2026-01-03_12-00-00', ['front', 'back']),
  fakeSource(`${RECENT}/thumb.png`),
];
const paths = files.map((file) => file.path);
const clips = groupFolders(files).flatMap((folder) => clipsFromFolder(folder));

function clipIn(folder: string): Clip {
  return clips.find((clip) => clip.id.startsWith(folder))!;
}

describe('deleteClips', () => {
  it('removes the whole folder of an event and nothing else', async () => {
    const tree = treeOf(paths);
    const failed = await deleteClips(fakeFolder('TeslaCam', tree), [clipIn(EVENT)]);
    expect(failed.size).toBe(0);
    expect(list(tree)).toEqual(list(treeOf(paths.filter((path) => !path.startsWith(EVENT)))));
  });

  it('only removes the videos of one drive from RecentClips', async () => {
    const tree = treeOf(paths);
    await deleteClips(fakeFolder('TeslaCam', tree), [clipIn(RECENT)]);
    expect(list(tree).filter((path) => path.startsWith('RecentClips/'))).toEqual([
      'RecentClips/',
      'RecentClips/2026-01-03_12-00-00-front.mp4',
      'RecentClips/2026-01-03_12-00-00-back.mp4',
      'RecentClips/thumb.png',
    ]);
  });

  it('keeps files of the user and the folder they are in', async () => {
    const tree = treeOf([...paths, `${EVENT}/notes.txt`]);
    const failed = await deleteClips(fakeFolder('TeslaCam', tree), [clipIn(EVENT)]);
    expect(failed.size).toBe(0);
    expect(list(tree)).toContain('SavedClips/2026-01-01_10-05-00/notes.txt');
    expect(list(tree)).not.toContain('SavedClips/2026-01-01_10-05-00/event.json');
  });

  it('reports what could not be deleted and continues with the rest', async () => {
    const tree = treeOf(paths);
    const root = fakeFolder('TeslaCam', tree, new Set(['2026-01-01_10-00-00-front.mp4']));
    const failed = await deleteClips(root, [clipIn(EVENT), clipIn(OTHER_EVENT)]);
    expect([...failed]).toEqual([EVENT]);
    expect(list(tree)).not.toContain('SavedClips/2026-01-02_10-05-00/');
  });

  it('accepts clips that are already gone', async () => {
    const tree = treeOf(paths.filter((path) => !path.startsWith(EVENT)));
    expect((await deleteClips(fakeFolder('TeslaCam', tree), [clipIn(EVENT)])).size).toBe(0);
  });
});
