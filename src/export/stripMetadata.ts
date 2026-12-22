import type { VideoTrack } from '../media/sampleTable.ts';

/**
 * Only the picture itself and what is needed to decode it. Everything else is dropped rather than
 * just the units that are known to hold a location, so that new kinds of data do not slip through.
 */
function isPicture(codec: VideoTrack['codec'], header: number): boolean {
  if (codec === 'h264') return [1, 2, 3, 4, 5, 7, 8].includes(header & 0x1f);
  const type = (header >> 1) & 0x3f;
  return type <= 34;
}

/** Removes the driving data, including the location, that the car stores in every frame. */
export function stripMetadata(
  frame: Uint8Array,
  { codec, nalLengthSize }: Pick<VideoTrack, 'codec' | 'nalLengthSize'>,
): Uint8Array<ArrayBuffer> {
  const result = new Uint8Array(frame.length);
  let written = 0;
  let offset = 0;
  while (offset + nalLengthSize < frame.length) {
    let length = 0;
    for (let index = 0; index < nalLengthSize; index++) {
      length = length * 256 + frame[offset + index]!;
    }
    const end = offset + nalLengthSize + length;
    if (end > frame.length) break;
    if (length > 0 && isPicture(codec, frame[offset + nalLengthSize]!)) {
      result.set(frame.subarray(offset, end), written);
      written += end - offset;
    }
    offset = end;
  }
  return result.slice(0, written);
}
