import type { VideoSample, VideoTrack } from '../media/sampleTable.ts';
import { locateMovie, readRange } from '../media/mp4File.ts';
import { readVideoTrack } from '../media/sampleTable.ts';

/** Every read has a fixed cost, so frames are read in large blocks. */
const BLOCK_BYTES = 4 * 1024 * 1024;

/** Reads the frames of one file. Fast as long as they are asked for in the order of the file. */
export class SampleReader {
  private readonly file: Blob;
  private block = new Uint8Array(0);
  private blockStart = 0;

  constructor(file: Blob) {
    this.file = file;
  }

  /** The result is only valid until the next read. */
  async read({ offset, size }: VideoSample): Promise<Uint8Array<ArrayBuffer>> {
    if (offset < this.blockStart || offset + size > this.blockStart + this.block.length) {
      const view = await readRange(this.file, offset, offset + Math.max(size, BLOCK_BYTES));
      this.block = new Uint8Array(view.buffer);
      this.blockStart = offset;
      if (this.block.length < size) throw new Error('A video file ends too early');
    }
    const start = offset - this.blockStart;
    return this.block.subarray(start, start + size);
  }
}

export async function loadTrack(file: Blob): Promise<VideoTrack> {
  const movie = await locateMovie(file);
  const track = movie && readVideoTrack(await readRange(file, movie.start, movie.end));
  if (!track || track.samples.length === 0) throw new Error('A video file cannot be read');
  return track;
}

/**
 * The frames needed to show a stretch of a file. Starts at the last key frame before it, because
 * the frames in between build on that one. Frames before the first key frame cannot be shown.
 */
export function samplesBetween(
  samples: readonly VideoSample[],
  from: number,
  to: number,
): readonly VideoSample[] {
  const before = samples.findLastIndex((sample) => sample.isKey && sample.time <= from);
  const first = before === -1 ? samples.findIndex((sample) => sample.isKey) : before;
  const last = samples.findLastIndex((sample) => sample.time < to);
  return first === -1 ? [] : samples.slice(first, last + 1);
}
