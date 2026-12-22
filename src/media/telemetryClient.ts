import type { TelemetrySample } from '../domain/telemetry.ts';
import type { TelemetryRequest, TelemetryResponse } from './telemetry.worker.ts';

const pending = new Map<number, (samples: TelemetrySample[]) => void>();
let worker: Worker | undefined;
let lastId = 0;

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('./telemetry.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<TelemetryResponse>) => {
      pending.get(data.id)?.(data.samples);
      pending.delete(data.id);
    };
  }
  return worker;
}

/** Extracts driving data in a background thread, so playback stays smooth. */
export function requestTelemetry(file: File): Promise<TelemetrySample[]> {
  const request: TelemetryRequest = { id: ++lastId, file };
  return new Promise((resolve) => {
    pending.set(request.id, resolve);
    getWorker().postMessage(request);
  });
}
