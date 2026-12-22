import { describe, expect, it } from 'vitest';
import { displaySpeed, otherSpeedUnit } from './speed.ts';

describe('displaySpeed', () => {
  it('converts metres per second', () => {
    expect(displaySpeed(27.78, 'kmh')).toBe(100);
    expect(displaySpeed(26.82, 'mph')).toBe(60);
  });

  it('shows reversing as a positive speed', () => {
    expect(displaySpeed(-2, 'kmh')).toBe(7);
    expect(displaySpeed(-0.01, 'kmh')).toBe(0);
  });
});

it('switches between the two units', () => {
  expect(otherSpeedUnit('kmh')).toBe('mph');
  expect(otherSpeedUnit('mph')).toBe('kmh');
});
