import { describe, expect, it } from 'vitest';
import { categorize, describeClip, filterClips } from './categories.ts';
import type { Clip, ClipType } from './clip.ts';

function clip(type: ClipType, reason?: string): Clip {
  return {
    id: `${type}/${reason}`,
    type,
    time: 0,
    segments: [],
    cameras: [],
    files: [],
    event: { reason },
  };
}

describe('categories', () => {
  it.each([
    ['saved', 'user_interaction_dashcam_icon_tapped', 'saved.manual'],
    ['saved', 'user_interaction_dashcam_panel_save', 'saved.manual'],
    ['saved', 'user_interaction_dashcam_launcher_action_tapped', 'saved.manual'],
    ['saved', 'user_interaction_honk', 'saved.honk'],
    ['saved', 'vehicle_auto_emergency_braking', 'saved.braking'],
    ['saved', undefined, 'saved.other'],
    ['sentry', 'sentry_aware_object_detection', 'sentry.object'],
    ['sentry', 'sentry_aware_accel_0.417416', 'sentry.acceleration'],
    ['sentry', 'sentry_panic_accel', 'sentry.acceleration'],
    ['sentry', 'something_new', 'sentry.other'],
    ['recent', undefined, 'recent'],
  ] as const)('puts %s / %s in %s', (type, reason, expected) => {
    expect(categorize(clip(type, reason)).id).toBe(expected);
  });

  it('hides a category without hiding "other"', () => {
    const honk = clip('saved', 'user_interaction_honk');
    const unknown = clip('saved', 'something_new');
    expect(filterClips([honk, unknown], new Set(['saved.honk']))).toEqual([unknown]);
    expect(filterClips([honk, unknown], new Set(['saved.other']))).toEqual([honk]);
  });

  it('hides clips of an unknown category while part of their type is hidden', () => {
    const pending: Clip = { ...clip('sentry'), readDetails: async () => undefined };
    expect(filterClips([pending], new Set(['sentry.object']))).toEqual([]);
    expect(filterClips([pending], new Set(['saved.honk']))).toEqual([pending]);
  });

  it('describes unknown reasons in the words of the car', () => {
    expect(describeClip(clip('sentry', 'something_new'))).toBe('Something new');
    expect(describeClip(clip('sentry'))).toBe('Sentry');
  });
});
