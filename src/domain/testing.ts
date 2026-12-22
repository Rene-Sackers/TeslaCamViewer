import type { SourceFile } from './clip.ts';

/** A source file for tests, optionally with contents. */
export function fakeSource(path: string, contents = ''): SourceFile {
  return { path, open: async () => new File([contents], path.split('/').at(-1)!) };
}

/** The files of one segment, e.g. `fakeSegment('TeslaCam/RecentClips', '2026-01-01_10-00-00', ['front'])`. */
export function fakeSegment(folder: string, stamp: string, cameras: string[]): SourceFile[] {
  return cameras.map((camera) => fakeSource(`${folder}/${stamp}-${camera}.mp4`));
}
