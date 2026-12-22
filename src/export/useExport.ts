import { useEffect, useRef, useState } from 'react';
import type { CameraId } from '../domain/cameras.ts';
import type { TimeRange, Timeline } from '../domain/timeline.ts';
import { describeError, logStep } from '../diagnostics.ts';
import type { ExportRequest, ExportResponse } from './export.worker.ts';
import { planExport, type ExportPiece } from './exportPlan.ts';
import type { ExportState } from './exportState.ts';

/** Writing straight to a file is untested on phones, so Android gets a normal download. */
const canChooseFile = 'showSaveFilePicker' in window && !navigator.userAgent.includes('Android');

/** Whether several cameras can become one picture. A single camera can always be exported. */
export const canCombineCameras =
  'VideoEncoder' in window && 'VideoDecoder' in window && 'OffscreenCanvas' in window;

function suggestName(timeline: Timeline, section: TimeRange, cameras: readonly CameraId[]): string {
  const start = new Date(timeline.startTime + section.start * 1000).toISOString();
  const stamp = start.slice(0, 19).replace('T', '_').replaceAll(':', '-');
  return `${stamp}-${cameras.length === 1 ? cameras[0] : `${cameras.length}-cameras`}.mp4`;
}

async function openFiles(pieces: readonly ExportPiece[]): Promise<ExportPiece<File>[]> {
  return Promise.all(
    pieces.map(async (piece) => ({
      ...piece,
      parts: await Promise.all(
        piece.parts.map(async (part) => ({ ...part, source: await part.source.open() })),
      ),
    })),
  );
}

interface RunningExport {
  worker: Worker;
  isCancelled: boolean;
}

function send(worker: Worker, request: ExportRequest): void {
  worker.postMessage(request);
}

export interface Exporter {
  /** Undefined when nothing was started, or the result was closed. */
  state?: ExportState;
  /** Has to be called from a click, as browsers only then ask where to save the file. */
  start(timeline: Timeline, section: TimeRange, cameras: readonly CameraId[]): Promise<void>;
  cancel(): void;
  close(): void;
}

/** Makes a video in the background, and lets the user save it. */
export function useExport(): Exporter {
  const [state, setState] = useState<ExportState>();
  const running = useRef<RunningExport>(undefined);
  const downloadUrl = useRef<string>(undefined);

  const releaseDownload = () => {
    if (downloadUrl.current) URL.revokeObjectURL(downloadUrl.current);
    downloadUrl.current = undefined;
  };

  const cancel = () => {
    const current = running.current;
    running.current = undefined;
    if (current) {
      // The worker first cleans up the unfinished file, and is stopped when it reports back.
      current.isCancelled = true;
      send(current.worker, { type: 'cancel' });
    }
    setState(undefined);
  };

  useEffect(
    () => () => {
      if (running.current) {
        running.current.isCancelled = true;
        send(running.current.worker, { type: 'cancel' });
      }
      releaseDownload();
    },
    [],
  );

  const start: Exporter['start'] = async (timeline, section, cameras) => {
    const name = suggestName(timeline, section, cameras);
    let target: FileSystemFileHandle | undefined;
    if (canChooseFile) {
      try {
        target = await window.showSaveFilePicker!({
          id: 'teslacam-export',
          startIn: 'videos',
          suggestedName: name,
          types: [{ description: 'MP4 video', accept: { 'video/mp4': ['.mp4'] } }],
        });
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setState({ status: 'failed', message: describeError(error) });
        return;
      }
    }

    const worker = new Worker(new URL('./export.worker.ts', import.meta.url), { type: 'module' });
    const current: RunningExport = { worker, isCancelled: false };
    running.current = current;
    setState({ status: 'running', progress: 0 });
    logStep(
      `Export: started, ${Math.round(section.end - section.start)} s, ${cameras.length} cameras`,
    );

    const settle = (next: ExportState | undefined, result: string) => {
      worker.terminate();
      logStep(`Export: ${result}`);
      if (current.isCancelled) return;
      running.current = undefined;
      setState(next);
    };
    const fail = (message: string) => settle({ status: 'failed', message }, `failed, ${message}`);

    worker.onerror = (event) => fail(event.message || 'The export could not start');
    worker.onmessage = ({ data }: MessageEvent<ExportResponse>) => {
      switch (data.type) {
        case 'progress':
          if (!current.isCancelled) setState({ status: 'running', progress: data.progress });
          break;
        case 'failed':
          fail(data.message);
          break;
        case 'cancelled':
          settle(undefined, 'cancelled');
          break;
        case 'done': {
          if (!data.video || current.isCancelled) {
            settle({ status: 'done' }, 'done');
            break;
          }
          releaseDownload();
          downloadUrl.current = URL.createObjectURL(data.video);
          settle({ status: 'done', download: { url: downloadUrl.current, name } }, 'done');
        }
      }
    };

    try {
      const pieces = await openFiles(planExport(timeline, section, cameras));
      // The worker removes the empty file if the user cancelled in the meantime.
      send(worker, { type: 'start', pieces, target });
    } catch (error) {
      fail(describeError(error));
      // Choosing a new file name already created an empty file.
      await target?.remove().catch(() => {});
    }
  };

  const close = () => {
    releaseDownload();
    setState(undefined);
  };

  return { state, start, cancel, close };
}
