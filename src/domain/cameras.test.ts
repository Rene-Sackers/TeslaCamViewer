import { describe, expect, it } from 'vitest';
import { cameraFromCode, cameraLabel, compareCameras } from './cameras.ts';

describe('cameras', () => {
  it('only maps codes with a known meaning', () => {
    expect(cameraFromCode('5')).toBe('left_repeater');
    expect(cameraFromCode('6')).toBe('right_repeater');
    expect(cameraFromCode('0')).toBeUndefined();
    expect(cameraFromCode(undefined)).toBeUndefined();
  });

  it('gives unknown cameras a readable name', () => {
    expect(cameraLabel('front_bumper')).toBe('Front bumper');
  });

  it('puts the front camera first and unknown cameras last', () => {
    expect(['cabin', 'back', 'front'].toSorted(compareCameras)).toEqual(['front', 'back', 'cabin']);
  });
});
