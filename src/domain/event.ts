import { parseWallTime, type WallTime } from './wallTime.ts';

/** Contents of the event.json that the car writes next to saved and Sentry clips. */
export interface ClipEvent {
  time?: WallTime;
  reason?: string;
  /** Numeric id of the camera that saw the trigger. */
  cameraCode?: string;
  city?: string;
  street?: string;
  position?: GeoPoint;
}

export interface GeoPoint {
  latitude: number;
  longitude: number;
}

function text(value: unknown): string | undefined {
  if (typeof value === 'number') return String(value);
  if (typeof value !== 'string') return undefined;
  return value.trim() || undefined;
}

function position(latitude: unknown, longitude: unknown): GeoPoint | undefined {
  const point = {
    latitude: Number.parseFloat(text(latitude) ?? ''),
    longitude: Number.parseFloat(text(longitude) ?? ''),
  };
  return isValidPosition(point) ? point : undefined;
}

/** The car reports 0,0 while it has no GPS fix. */
export function isValidPosition({ latitude, longitude }: GeoPoint): boolean {
  return (
    Math.abs(latitude) <= 90 &&
    Math.abs(longitude) <= 180 &&
    !(Math.abs(latitude) < 1e-6 && Math.abs(longitude) < 1e-6)
  );
}

export function parseEvent(json: string): ClipEvent | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return undefined;
  }

  const raw: unknown = Array.isArray(parsed) ? parsed[0] : parsed;
  if (typeof raw !== 'object' || raw === null) return undefined;

  const fields = raw as Record<string, unknown>;
  return {
    time: parseWallTime(text(fields.timestamp) ?? ''),
    reason: text(fields.reason),
    cameraCode: text(fields.camera),
    city: text(fields.city),
    street: text(fields.street),
    position: position(fields.est_lat, fields.est_lon),
  };
}
