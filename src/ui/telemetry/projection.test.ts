import { describe, expect, it } from 'vitest';
import { fitProjection, scaleBar, simplifyLines, toPathData } from './projection.ts';

const SIZE = 200;
const PADDING = 20;

describe('fitProjection', () => {
  it('draws north up and east to the right', () => {
    const southWest = { latitude: 10, longitude: 20 };
    const northEast = { latitude: 10.01, longitude: 20.01 };
    const { project } = fitProjection([southWest, northEast], SIZE, PADDING);

    expect(project(northEast).x).toBeGreaterThan(project(southWest).x);
    expect(project(northEast).y).toBeLessThan(project(southWest).y);
  });

  it('fills the square up to the padding and centres the shorter side', () => {
    const west = { latitude: 0, longitude: 20 };
    const east = { latitude: 0, longitude: 20.1 };
    const { project } = fitProjection([west, east], SIZE, PADDING);

    expect(project(west).x).toBeCloseTo(20);
    expect(project(east).x).toBeCloseTo(180);
    expect(project(west).y).toBeCloseTo(100);
  });

  it('corrects for degrees of longitude being shorter away from the equator', () => {
    const corner = { latitude: 60, longitude: 20 };
    const north = { latitude: 60.01, longitude: 20 };
    const east = { latitude: 60, longitude: 20.01 };
    const { project } = fitProjection([corner, north, east], SIZE, PADDING);

    const height = project(corner).y - project(north).y;
    const width = project(east).x - project(corner).x;
    expect(width / height).toBeCloseTo(0.5);
  });

  it('covers at least 100 metres for a parked car', () => {
    const parked = { latitude: 10, longitude: 20 };
    const { project, unitsPerMetre } = fitProjection([parked, parked], SIZE, PADDING);

    expect(project(parked)).toEqual({ x: 100, y: 100 });
    expect(unitsPerMetre).toBeCloseTo(1.6);
  });

  it('takes the short way across the 180° meridian', () => {
    const west = { latitude: 0, longitude: 179.99 };
    const east = { latitude: 0, longitude: -179.99 };
    const { project } = fitProjection([west, east], SIZE, PADDING);

    expect(project(west).x).toBeCloseTo(20);
    expect(project(east).x).toBeCloseTo(180);
  });
});

describe('simplifyLines', () => {
  const line = (start: number, count: number) =>
    Array.from({ length: count }, (_, i) => ({ x: start + i * 0.01, y: 0 }));

  it('leaves short routes alone', () => {
    const lines = [line(0, 10)];
    expect(simplifyLines(lines, 500)).toBe(lines);
  });

  it('limits the total number of points and keeps the ends of every line', () => {
    const lines = [line(0, 9000), line(100, 9000)];
    const simplified = simplifyLines(lines, 500);

    expect(simplified.flat().length).toBeLessThanOrEqual(504);
    expect(simplified.flat().length).toBeGreaterThan(200);
    simplified.forEach((result, i) => {
      expect(result[0]).toBe(lines[i]![0]);
      expect(result.at(-1)).toBe(lines[i]!.at(-1));
    });
  });

  it('reduces a parked car to the ends', () => {
    const parked = Array.from({ length: 1000 }, () => ({ x: 5, y: 5 }));
    expect(simplifyLines([parked], 500)[0]).toHaveLength(2);
  });
});

it('writes separate lines as separate subpaths', () => {
  const lines = [
    [
      { x: 1, y: 2 },
      { x: 3, y: 4.25 },
    ],
    [],
    [{ x: 5, y: 6 }],
  ];
  expect(toPathData(lines)).toBe('M1.0 2.0L3.0 4.3M5.0 6.0h0');
});

describe('scaleBar', () => {
  it('uses the longest round distance that fits', () => {
    expect(scaleBar(1, 70)).toEqual({ length: 50, label: '50 m' });
    expect(scaleBar(1, 49)).toEqual({ length: 20, label: '20 m' });
    expect(scaleBar(1, 100)).toEqual({ length: 100, label: '100 m' });
  });

  it('switches to kilometres', () => {
    expect(scaleBar(0.01, 70).label).toBe('5 km');
  });
});
