import type { GeoPoint } from '../../domain/event.ts';

export interface Point {
  x: number;
  y: number;
}

export interface Projection {
  /** Position in the drawing, with y pointing down. */
  project(point: GeoPoint): Point;
  unitsPerMetre: number;
}

const METRES_PER_DEGREE = 111_320;
/** Smallest distance the drawing covers, so that a parked car is not zoomed in on endlessly. */
const MIN_EXTENT_METRES = 100;

/** Difference in longitude, taking the short way around the 180° meridian. */
function longitudeDelta(from: number, to: number): number {
  return ((to - from + 540) % 360) - 180;
}

/**
 * Equirectangular projection, north up, that centres the points in a square of `size` units and
 * leaves `padding` units free on every side. Accurate enough for the length of a drive.
 */
export function fitProjection(
  points: readonly GeoPoint[],
  size: number,
  padding: number,
): Projection {
  const origin = points[0] ?? { latitude: 0, longitude: 0 };
  const metresPerDegreeEast = METRES_PER_DEGREE * Math.cos((origin.latitude * Math.PI) / 180);

  const toMetres = ({ latitude, longitude }: GeoPoint): Point => ({
    x: longitudeDelta(origin.longitude, longitude) * metresPerDegreeEast,
    y: (origin.latitude - latitude) * METRES_PER_DEGREE,
  });

  let [minX, maxX, minY, maxY] = [0, 0, 0, 0];
  for (const point of points) {
    const { x, y } = toMetres(point);
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }

  const extent = Math.max(maxX - minX, maxY - minY, MIN_EXTENT_METRES);
  const unitsPerMetre = (size - 2 * padding) / extent;
  const centre = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };

  return {
    unitsPerMetre,
    project(point) {
      const { x, y } = toMetres(point);
      return {
        x: size / 2 + (x - centre.x) * unitsPerMetre,
        y: size / 2 + (y - centre.y) * unitsPerMetre,
      };
    },
  };
}

function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/**
 * Thins out the lines to about `maxPoints` in total, evenly spread over the distance rather than
 * over time. The first and last point of every line are kept.
 */
export function simplifyLines(
  lines: readonly (readonly Point[])[],
  maxPoints: number,
): readonly (readonly Point[])[] {
  let count = 0;
  let length = 0;
  for (const line of lines) {
    count += line.length;
    for (let i = 1; i < line.length; i++) length += distance(line[i - 1]!, line[i]!);
  }
  if (count <= maxPoints) return lines;

  const spacing = length / maxPoints;
  return lines.map((line) => {
    let previous: Point | undefined;
    return line.filter((point, index) => {
      const isEnd = index === 0 || index === line.length - 1;
      if (!isEnd && previous && distance(previous, point) <= spacing) return false;
      previous = point;
      return true;
    });
  });
}

/** SVG path data. A line of a single point becomes a dot, given round line caps. */
export function toPathData(lines: readonly (readonly Point[])[]): string {
  return lines
    .filter((line) => line.length > 0)
    .map((line) => {
      const points = line.map(({ x, y }) => `${x.toFixed(1)} ${y.toFixed(1)}`);
      return points.length === 1 ? `M${points[0]}h0` : `M${points.join('L')}`;
    })
    .join('');
}

export interface ScaleBar {
  /** Length in drawing units. */
  length: number;
  label: string;
}

/** Longest scale bar of 1, 2 or 5 times a power of ten metres that fits in `maxLength` units. */
export function scaleBar(unitsPerMetre: number, maxLength: number): ScaleBar {
  const maxMetres = maxLength / unitsPerMetre;
  const magnitude = 10 ** Math.floor(Math.log10(maxMetres));
  const step = [5, 2, 1].find((candidate) => candidate * magnitude <= maxMetres) ?? 1;
  const metres = step * magnitude;
  return {
    length: metres * unitsPerMetre,
    label: metres >= 1000 ? `${metres / 1000} km` : `${metres} m`,
  };
}
