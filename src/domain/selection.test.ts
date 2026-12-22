import { describe, expect, it } from 'vitest';
import { moveEnd, moveStart } from './selection.ts';

const selection = { start: 10, end: 20 };

describe('selection', () => {
  it('moves one edge and keeps the other', () => {
    expect(moveStart(selection, 5)).toEqual({ start: 5, end: 20 });
    expect(moveEnd(selection, 30, 60)).toEqual({ start: 10, end: 30 });
  });

  it('keeps the edges a second apart', () => {
    expect(moveStart(selection, 25)).toEqual({ start: 19, end: 20 });
    expect(moveEnd(selection, 0, 60)).toEqual({ start: 10, end: 11 });
  });

  it('stays inside the clip', () => {
    expect(moveStart(selection, -5)).toEqual({ start: 0, end: 20 });
    expect(moveEnd(selection, 90, 60)).toEqual({ start: 10, end: 60 });
  });

  it('copes with a clip shorter than the minimum', () => {
    const short = { start: 0, end: 0.5 };
    expect(moveStart(short, 0.3)).toEqual(short);
    expect(moveEnd(short, 0.2, 0.5)).toEqual(short);
  });
});
