import { describe, expect, it } from 'vitest';
import { decodeFrame, removeEmulationPrevention } from './seiTelemetry.ts';

/** Part of a frame as the car writes it: an SEI unit with driving data. The position is made up. */
const SEI =
  '060548424242690801100118e89c0525e3c99e402d6766664035cdcc044159b29c9b6ecd0f4840616ce5c0d3ad' +
  'f9274069596c6f4efca373407100000300000300000300807900000300e0ccccec3f80';

function bytes(hex: string): number[] {
  return hex.match(/../g)!.map((pair) => Number.parseInt(pair, 16));
}

function frameOf(...units: number[][]): DataView {
  const contents = units.flatMap((unit) => [0, 0, unit.length >> 8, unit.length & 0xff, ...unit]);
  return new DataView(new Uint8Array(contents).buffer);
}

describe('driving data in video frames', () => {
  it('decodes an H.264 frame', () => {
    const data = decodeFrame(frameOf([0x67, 1], bytes(SEI)), { codec: 'h264', nalLengthSize: 4 })!;
    expect(data).toMatchObject({ gear: 'D', brake: false, autopilot: 'off', blinkerLeft: false });
    expect(data.speed).toBeCloseTo(4.96, 2);
    expect(data.accelerator).toBeCloseTo(3.6, 1);
    expect(data.steeringAngle).toBeCloseTo(8.3, 1);
    expect(data.latitude).toBeCloseTo(48.123456789, 8);
    expect(data.longitude).toBeCloseTo(11.987654321, 8);
    expect(data.longitudinalG).toBeCloseTo(-0.09, 2);
  });

  it('decodes the same data in H.265, which has a two-byte unit header', () => {
    const unit = [39 << 1, 1, ...bytes(SEI).slice(1)];
    const data = decodeFrame(frameOf(unit), { codec: 'h265', nalLengthSize: 4 })!;
    expect(data.speed).toBeCloseTo(4.96, 2);
  });

  it('returns nothing for frames without driving data', () => {
    const format = { codec: 'h264', nalLengthSize: 4 } as const;
    expect(decodeFrame(frameOf([0x65, 1, 2, 3]), format)).toBeUndefined();
    expect(decodeFrame(frameOf([6, 5, 3, 1, 2, 3, 0x80]), format)).toBeUndefined();
    expect(decodeFrame(new DataView(new ArrayBuffer(0)), format)).toBeUndefined();
  });

  it('removes emulation prevention bytes', () => {
    const escaped = new Uint8Array([0, 0, 3, 1, 0, 0, 3, 0, 0, 3, 3]);
    expect([...removeEmulationPrevention(escaped)]).toEqual([0, 0, 1, 0, 0, 0, 0, 3]);
  });
});
