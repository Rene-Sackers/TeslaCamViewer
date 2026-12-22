import { useEffect, useMemo, useState } from 'react';
import { isValidPosition, type GeoPoint } from '../domain/event.ts';
import { sampleAt, type TelemetrySample } from '../domain/telemetry.ts';
import type { CameraTrack, Timeline } from '../domain/timeline.ts';
import { requestTelemetry } from '../media/telemetryClient.ts';

type SamplesBySegment = ReadonlyMap<number, readonly TelemetrySample[]>;

export interface ClipTelemetry {
  sampleAt(segmentIndex: number, time: number): TelemetrySample | undefined;
  /** Driven route, one stretch per segment. */
  route: readonly (readonly GeoPoint[])[];
}

/** All cameras store the same data. */
function telemetryTrack(timeline: Timeline, segmentIndex: number): CameraTrack | undefined {
  const tracks = timeline.segments[segmentIndex]?.tracks;
  return tracks?.get('front') ?? tracks?.values().next().value;
}

function nearestMissing(
  timeline: Timeline,
  loaded: SamplesBySegment,
  segmentIndex: number,
): number | undefined {
  return timeline.segments
    .keys()
    .filter((index) => !loaded.has(index))
    .toArray()
    .toSorted((a, b) => Math.abs(a - segmentIndex) - Math.abs(b - segmentIndex))[0];
}

/** Reads the driving data of the whole clip in the background, starting at the current segment. */
export function useTelemetry(timeline: Timeline, segmentIndex: number): ClipTelemetry {
  const [loaded, setLoaded] = useState<SamplesBySegment>(new Map());

  const next = nearestMissing(timeline, loaded, segmentIndex);
  useEffect(() => {
    if (next === undefined) return;
    let cancelled = false;
    const read = async () => {
      const file = await telemetryTrack(timeline, next)?.source.open();
      return file && !cancelled ? requestTelemetry(file) : [];
    };
    void read()
      .catch(() => [])
      .then((samples) => {
        if (!cancelled) setLoaded((previous) => new Map(previous).set(next, samples));
      });
    return () => {
      cancelled = true;
    };
  }, [timeline, next]);

  const route = useMemo(
    () =>
      [...loaded]
        .toSorted(([a], [b]) => a - b)
        .map(([, samples]) => samples.filter(isValidPosition))
        .filter((stretch) => stretch.length > 0),
    [loaded],
  );

  return {
    route,
    sampleAt: (index, time) => {
      const samples = loaded.get(index);
      const track = telemetryTrack(timeline, index);
      if (!samples || !track) return undefined;
      return sampleAt(samples, time - timeline.segments[index]!.start - track.offset);
    },
  };
}
