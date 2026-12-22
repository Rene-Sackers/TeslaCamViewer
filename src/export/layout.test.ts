import { describe, expect, it } from 'vitest';
import { arrangeCameras, fitInside } from './layout.ts';

const TILE = { width: 1280, height: 960 };
const LIMIT = { width: 3840, height: 2160 };

function rows(cameras: string[]) {
  const { tiles } = arrangeCameras(cameras, TILE, LIMIT);
  return Object.values(Object.groupBy(tiles, ([, { y }]) => y)).map((row) =>
    row!.toSorted(([, a], [, b]) => a.x - b.x).map(([camera]) => camera),
  );
}

describe('arrangeCameras', () => {
  it('places cameras as they are on the car', () => {
    expect(rows(['front', 'left_repeater', 'back', 'right_repeater'])).toEqual([
      ['front', 'back'],
      ['left_repeater', 'right_repeater'],
    ]);
    expect(
      rows(['front', 'left_pillar', 'right_pillar', 'left_repeater', 'back', 'right_repeater']),
    ).toEqual([
      ['left_pillar', 'front', 'right_pillar'],
      ['left_repeater', 'back', 'right_repeater'],
    ]);
  });

  it('centres a shorter first row', () => {
    const { tiles } = arrangeCameras(['front', 'left_repeater', 'right_repeater'], TILE, LIMIT);
    expect(tiles.get('front')).toMatchObject({ x: 640, y: 0 });
    expect(tiles.get('left_repeater')).toMatchObject({ x: 0, y: 960 });
    expect(tiles.get('right_repeater')).toMatchObject({ x: 1280, y: 960 });
  });

  it('stays within the limit and uses even sizes', () => {
    const layout = arrangeCameras(
      ['a', 'b', 'c', 'd', 'e', 'f'],
      { width: 2896, height: 1876 },
      LIMIT,
    );
    expect(layout.width).toBeLessThanOrEqual(3840);
    expect(layout.height).toBeLessThanOrEqual(2160);
    for (const { width, height } of layout.tiles.values())
      expect([width % 2, height % 2]).toEqual([0, 0]);
  });
});

it('fits a wide picture in a tile', () => {
  const tile = { x: 100, y: 0, width: 1280, height: 960 };
  expect(fitInside(tile, { width: 1152, height: 720 })).toEqual({
    x: 100,
    y: 80,
    width: 1280,
    height: 800,
  });
});
