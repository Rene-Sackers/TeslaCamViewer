import { describeError } from '../diagnostics.ts';
import type { ExportPiece } from './exportPlan.ts';
import { exportVideo } from './exportVideo.ts';
import { BlobOutput, openFileOutput } from './output.ts';

export type ExportRequest =
  | {
      type: 'start';
      pieces: ExportPiece<File>[];
      /** Without a file to write to, the finished video is sent back. */
      target?: FileSystemFileHandle;
    }
  | { type: 'cancel' };

export type ExportResponse =
  | { type: 'progress'; progress: number }
  | { type: 'done'; video?: Blob }
  | { type: 'failed'; message: string }
  | { type: 'cancelled' };

const PROGRESS_INTERVAL_MS = 100;
const cancellation = new AbortController();

function respond(response: ExportResponse): void {
  self.postMessage(response);
}

function progressReporter(): (progress: number) => void {
  let last = 0;
  return (progress) => {
    const now = performance.now();
    if (now - last < PROGRESS_INTERVAL_MS) return;
    last = now;
    respond({ type: 'progress', progress });
  };
}

async function run(pieces: ExportPiece<File>[], target?: FileSystemFileHandle): Promise<void> {
  const memory = target ? undefined : new BlobOutput();
  const output = memory ?? (await openFileOutput(target!));
  try {
    await exportVideo(pieces, output, {
      signal: cancellation.signal,
      onProgress: progressReporter(),
    });
  } catch (error) {
    // The first error is the one that matters.
    await output.abort().catch(() => {});
    throw error;
  }
  respond({ type: 'done', video: memory?.result });
}

self.onmessage = ({ data }: MessageEvent<ExportRequest>) => {
  if (data.type === 'cancel') {
    cancellation.abort();
    return;
  }
  run(data.pieces, data.target).catch((error: unknown) => {
    if (cancellation.signal.aborted) respond({ type: 'cancelled' });
    else respond({ type: 'failed', message: describeError(error) });
  });
};
