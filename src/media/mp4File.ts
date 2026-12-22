import type { MediaInfo } from '../domain/timeline.ts';
import { findBox, MAX_HEADER_SIZE, readBoxHeader, type Box } from './boxes.ts';

/** Seconds between the MP4 epoch (1904) and the Unix epoch. */
const MP4_EPOCH_OFFSET = 2_082_844_800;
/** Enough to hold the movie header, which is the first box inside `moov`. */
const MOVIE_HEADER_BYTES = 256;

export async function readRange(
  file: Blob,
  start: number,
  end: number,
): Promise<DataView<ArrayBuffer>> {
  return new DataView(await file.slice(start, end).arrayBuffer());
}

/** Encrypted clips keep the .mp4 name, but do not start with an MP4 file type box. */
export async function isPlayableMp4(file: Blob): Promise<boolean> {
  return readBoxHeader(await readRange(file, 0, MAX_HEADER_SIZE), 0)?.type === 'ftyp';
}

/** Finds the `moov` box. The car writes it last, so this skips over the video data. */
export async function locateMovie(file: Blob): Promise<Box | undefined> {
  let offset = 0;
  while (offset < file.size) {
    const header = readBoxHeader(await readRange(file, offset, offset + MAX_HEADER_SIZE), 0);
    if (!header) return undefined;
    const end = header.size === 0 ? file.size : offset + header.size;
    if (header.type === 'moov') return { type: 'moov', start: offset + header.headerSize, end };
    offset = end;
  }
  return undefined;
}

/** Reads start time and length without loading the rest of the file. */
export async function readMediaInfo(file: Blob): Promise<MediaInfo | undefined> {
  const movie = await locateMovie(file);
  if (!movie) return undefined;

  const view = await readRange(
    file,
    movie.start,
    Math.min(movie.end, movie.start + MOVIE_HEADER_BYTES),
  );
  const header = findBox(view, { type: 'moov', start: 0, end: view.byteLength }, 'mvhd');
  if (!header) return undefined;

  const long = view.getUint8(header.start) === 1;
  const created = long
    ? Number(view.getBigUint64(header.start + 4))
    : view.getUint32(header.start + 4);
  const timescale = view.getUint32(header.start + (long ? 20 : 12));
  const duration = long
    ? Number(view.getBigUint64(header.start + 24))
    : view.getUint32(header.start + 16);
  if (timescale === 0) return undefined;

  return {
    createdAt: created > MP4_EPOCH_OFFSET ? (created - MP4_EPOCH_OFFSET) * 1000 : undefined,
    duration: duration / timescale,
  };
}
