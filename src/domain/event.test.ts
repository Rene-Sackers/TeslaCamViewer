import { describe, expect, it } from 'vitest';
import { parseEvent } from './event.ts';

describe('event.json', () => {
  it('reads all fields', () => {
    const event = parseEvent(
      `{"timestamp":"2026-01-02T03:04:05","city":"Springfield","street":"","est_lat":"48.1234",
        "est_lon":"11.9876","reason":"user_interaction_honk","camera":"0"}`,
    );
    expect(event).toEqual({
      time: Date.UTC(2026, 0, 2, 3, 4, 5),
      city: 'Springfield',
      street: undefined,
      reason: 'user_interaction_honk',
      cameraCode: '0',
      position: { latitude: 48.1234, longitude: 11.9876 },
    });
  });

  it('survives damaged or incomplete files', () => {
    expect(parseEvent('{"timestamp":')).toBeUndefined();
    expect(parseEvent('null')).toBeUndefined();
    expect(parseEvent('{"est_lat":"0","est_lon":"0"}')?.position).toBeUndefined();
  });
});
