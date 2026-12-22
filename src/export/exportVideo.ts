import type { VideoTrack } from '../media/sampleTable.ts';
import { forEachLimited } from '../concurrency.ts';
import { combineCameras } from './combineCameras.ts';
import { copyFrames } from './copyFrames.ts';
import type { ExportPiece } from './exportPlan.ts';
import { Mp4Writer } from './mp4Writer.ts';
import type { Output } from './output.ts';
import { loadTrack } from './samples.ts';

const PARALLEL_FILES = 12;

/** What the two ways of exporting have in common. */
export interface ExportJob {
  pieces: readonly ExportPiece<File>[];
  tracks: ReadonlyMap<File, VideoTrack>;
  writer: Mp4Writer;
  signal: AbortSignal;
  /** Called with a number from 0 to 1. */
  onProgress(progress: number): void;
}

function isSameFormat(a: VideoTrack, b: VideoTrack): boolean {
  return (
    a.codec === b.codec &&
    a.width === b.width &&
    a.height === b.height &&
    a.decoderConfig.length === b.decoderConfig.length &&
    a.decoderConfig.every((byte, index) => byte === b.decoderConfig[index])
  );
}

/** Frames of one camera can be copied, unless the car changed its video format in between. */
function canCopy({ pieces, tracks }: ExportJob): boolean {
  const [first, ...rest] = [...tracks.values()];
  return (
    first !== undefined &&
    pieces.every((piece) => piece.parts.length === 1) &&
    new Set(pieces.flatMap((piece) => piece.parts.map((part) => part.camera))).size === 1 &&
    rest.every((track) => isSameFormat(track, first))
  );
}

export async function exportVideo(
  pieces: readonly ExportPiece<File>[],
  output: Output,
  { signal, onProgress }: Pick<ExportJob, 'signal' | 'onProgress'>,
): Promise<void> {
  const tracks = new Map<File, VideoTrack>();
  const files = pieces.flatMap((piece) => piece.parts.map((part) => part.source));
  await forEachLimited(
    files,
    PARALLEL_FILES,
    async (file) => void tracks.set(file, await loadTrack(file)),
    signal,
  );
  signal.throwIfAborted();

  const job: ExportJob = { pieces, tracks, writer: new Mp4Writer(output), signal, onProgress };
  await (canCopy(job) ? copyFrames(job) : combineCameras(job));
}
