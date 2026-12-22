import { expect, it } from 'vitest';
import { codecName } from './FrameSource.ts';

it('names the video format', () => {
  const h264 = Uint8Array.from([1, 0x64, 0, 0x0a]);
  expect(codecName({ codec: 'h264', decoderConfig: h264 })).toBe('avc1.64000a');
  const h265 = Uint8Array.from([1, 1, 0x60, 0, 0, 0, 0xb0, 0, 0, 0, 0, 0, 153]);
  expect(codecName({ codec: 'h265', decoderConfig: h265 })).toBe('hvc1.1.6.L153.b0');
});
