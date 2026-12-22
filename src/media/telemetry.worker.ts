import type { TelemetrySample } from '../domain/telemetry.ts';
import { extractTelemetry } from './extractTelemetry.ts';

export interface TelemetryRequest {
  id: number;
  file: File;
}

export interface TelemetryResponse {
  id: number;
  samples: TelemetrySample[];
}

self.onmessage = async ({ data }: MessageEvent<TelemetryRequest>) => {
  let samples: TelemetrySample[] = [];
  try {
    samples = await extractTelemetry(data.file);
  } catch (error) {
    console.warn(`Could not read driving data from ${data.file.name}`, error);
  }
  const response: TelemetryResponse = { id: data.id, samples };
  self.postMessage(response);
};
