import { memo, useMemo } from 'react';
import { isValidPosition, type GeoPoint } from '../../domain/event.ts';
import {
  fitProjection,
  scaleBar,
  simplifyLines,
  toPathData,
  type Point,
  type ScaleBar,
} from './projection.ts';
import styles from './RouteSketch.module.css';

const SIZE = 200;
const PADDING = 26;
const MAX_POINTS = 500;
const MAX_SCALE_BAR = 80;

interface RouteSketchProps {
  /**
   * Driven stretches. Points of different stretches are not connected. Pass the same array on every
   * render, because a new one makes the whole drawing start over.
   */
  route: readonly (readonly GeoPoint[])[];
  /** Current position of the car. */
  position?: GeoPoint & { heading: number };
  /** Where the event happened. */
  event?: GeoPoint;
}

export function RouteSketch({ route, position, event }: RouteSketchProps) {
  const drawing = useMemo(() => drawRoute(route, event), [route, event]);
  if (!drawing) return null;

  const car = position && isValidPosition(position) ? drawing.project(position) : undefined;

  return (
    <svg
      className={styles.sketch}
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      role="img"
      aria-label="Driven route, north up"
    >
      <Background path={drawing.path} event={drawing.event} scale={drawing.scale} />
      {position && car && (
        <path
          className={styles.car}
          d="M0 -10L7 8L0 4L-7 8Z"
          transform={`translate(${car.x} ${car.y}) rotate(${position.heading})`}
        />
      )}
    </svg>
  );
}

function drawRoute(route: RouteSketchProps['route'], event: GeoPoint | undefined) {
  // Without a GPS fix the car reports 0,0, which would shrink the actual route to a dot.
  const stretches = route.map((stretch) => stretch.filter(isValidPosition));
  const points = stretches.flat();
  if (points.length === 0) return undefined;

  const { project, unitsPerMetre } = fitProjection(
    event ? [...points, event] : points,
    SIZE,
    PADDING,
  );
  const lines = stretches.map((stretch) => stretch.map(project));
  return {
    project,
    path: toPathData(simplifyLines(lines, MAX_POINTS)),
    event: event && project(event),
    scale: scaleBar(unitsPerMetre, MAX_SCALE_BAR),
  };
}

interface BackgroundProps {
  path: string;
  event: Point | undefined;
  scale: ScaleBar;
}

/** Everything that stays the same while the car moves. */
const Background = memo(function Background({ path, event, scale }: BackgroundProps) {
  return (
    <>
      <path className={styles.route} d={path} />
      {event && <circle className={styles.event} cx={event.x} cy={event.y} r="6" />}
      <g className={styles.legend}>
        <path d="M186 20V8M182.5 12L186 7L189.5 12" />
        <text x="186" y="32" textAnchor="middle">
          N
        </text>
        <path d={`M10 186v4h${scale.length}v-4`} />
        <text x={16 + scale.length} y="191">
          {scale.label}
        </text>
      </g>
    </>
  );
});
