import { expect, it } from 'vitest';
import { stripMetadata } from './stripMetadata.ts';

const unit = (...bytes: number[]) => [0, 0, 0, bytes.length, ...bytes];

it('keeps only the picture and its parameters', () => {
  const h264 = Uint8Array.from([
    ...unit(6, 1, 2),
    ...unit(0x67, 3),
    ...unit(0x65, 4),
    ...unit(24, 5),
  ]);
  expect([...stripMetadata(h264, { codec: 'h264', nalLengthSize: 4 })]).toEqual([
    ...unit(0x67, 3),
    ...unit(0x65, 4),
  ]);

  const h265 = Uint8Array.from([
    ...unit(39 << 1, 1, 2),
    ...unit(19 << 1, 1, 3),
    ...unit(40 << 1, 1),
  ]);
  expect([...stripMetadata(h265, { codec: 'h265', nalLengthSize: 4 })]).toEqual(
    unit(19 << 1, 1, 3),
  );
});

it('drops a unit that is cut short', () => {
  const frame = Uint8Array.from([...unit(0x65, 4), 0, 0, 0, 9, 0x65]);
  expect([...stripMetadata(frame, { codec: 'h264', nalLengthSize: 4 })]).toEqual(unit(0x65, 4));
});
