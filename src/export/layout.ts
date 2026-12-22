import type { CameraId } from '../domain/cameras.ts';

export interface Size {
  width: number;
  height: number;
}

export interface Rect extends Size {
  x: number;
  y: number;
}

export interface Layout extends Size {
  tiles: ReadonlyMap<CameraId, Rect>;
}

/** Six cameras as they are placed around the car, in two rows. */
const AROUND_CAR: readonly CameraId[] = [
  'left_pillar',
  'front',
  'right_pillar',
  'left_repeater',
  'back',
  'right_repeater',
];
/** With fewer cameras: front and back first, and left always to the left of right. */
const FRONT_FIRST: readonly CameraId[] = [
  'front',
  'back',
  'left_pillar',
  'right_pillar',
  'left_repeater',
  'right_repeater',
];

function rank(order: readonly CameraId[], camera: CameraId): number {
  const index = order.indexOf(camera);
  return index === -1 ? order.length : index;
}

/** Video encoders only accept even sizes. */
function even(value: number): number {
  return Math.floor(value / 2) * 2;
}

/** Places cameras in a grid of equal tiles that fits in `limit`. Never enlarges the picture. */
export function arrangeCameras(cameras: readonly CameraId[], tile: Size, limit: Size): Layout {
  const columns = Math.ceil(Math.sqrt(cameras.length));
  const rows = Math.ceil(cameras.length / columns);
  const scale = Math.min(
    1,
    limit.width / (columns * tile.width),
    limit.height / (rows * tile.height),
  );
  const width = even(tile.width * scale);
  const height = even(tile.height * scale);

  const order = cameras.length > 4 ? AROUND_CAR : FRONT_FIRST;
  const sorted = cameras.toSorted((a, b) => rank(order, a) - rank(order, b));
  // Without enough cameras to fill the grid, the first row is shorter and centred.
  const missing = columns * rows - cameras.length;
  const tiles = new Map(
    sorted.map((camera, index): [CameraId, Rect] => {
      const cell = index < columns - missing ? index : index + missing;
      const row = Math.floor(cell / columns);
      const indent = row === 0 ? (missing * width) / 2 : 0;
      return [camera, { x: (cell % columns) * width + indent, y: row * height, width, height }];
    }),
  );
  return { width: columns * width, height: rows * height, tiles };
}

/** The largest area inside `tile` with the proportions of `picture`. */
export function fitInside(tile: Rect, picture: Size): Rect {
  const scale = Math.min(tile.width / picture.width, tile.height / picture.height);
  const width = picture.width * scale;
  const height = picture.height * scale;
  return {
    x: tile.x + (tile.width - width) / 2,
    y: tile.y + (tile.height - height) / 2,
    width,
    height,
  };
}
