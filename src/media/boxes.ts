/** Minimal reader for the box structure of MP4 files. */

export interface Box {
  type: string;
  /** Start of the contents, after the header. */
  start: number;
  end: number;
}

export interface BoxHeader {
  type: string;
  headerSize: number;
  /** Total size including the header, or 0 if the box runs to the end of the file. */
  size: number;
}

/** Bytes needed to read any box header. */
export const MAX_HEADER_SIZE = 16;

export function readBoxHeader(view: DataView, offset: number): BoxHeader | undefined {
  if (offset + 8 > view.byteLength) return undefined;
  const type = String.fromCharCode(
    view.getUint8(offset + 4),
    view.getUint8(offset + 5),
    view.getUint8(offset + 6),
    view.getUint8(offset + 7),
  );
  const size = view.getUint32(offset);
  if (size !== 1) return size === 0 || size >= 8 ? { type, headerSize: 8, size } : undefined;

  if (offset + MAX_HEADER_SIZE > view.byteLength) return undefined;
  const largeSize = Number(view.getBigUint64(offset + 8));
  return largeSize >= MAX_HEADER_SIZE
    ? { type, headerSize: MAX_HEADER_SIZE, size: largeSize }
    : undefined;
}

export function* iterateBoxes(view: DataView, start: number, end: number): Generator<Box> {
  let offset = start;
  while (offset < end) {
    const header = readBoxHeader(view, offset);
    if (!header) return;
    const boxEnd = header.size === 0 ? end : offset + header.size;
    yield { type: header.type, start: offset + header.headerSize, end: Math.min(boxEnd, end) };
    offset = boxEnd;
  }
}

/** Follows a path of box types down from `parent`. */
export function findBox(view: DataView, parent: Box, ...path: string[]): Box | undefined {
  let current: Box | undefined = parent;
  for (const type of path) {
    if (!current) return undefined;
    current = iterateBoxes(view, current.start, current.end).find((box) => box.type === type);
  }
  return current;
}
