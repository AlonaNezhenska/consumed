import { describe, expect, it } from 'vitest';
import { WHOLE, keepFold, moveCorner, moveRect, splitAt, turnRect } from './photoCrop';

const r = { x: 0.2, y: 0.2, w: 0.5, h: 0.5 };

describe('cropping a photo of a notebook', () => {
  it('moves one corner and keeps the opposite one', () => {
    const a = moveCorner(WHOLE, 'tl', 0.25, 0.1);
    expect(a).toEqual({ x: 0.25, y: 0.1, w: 0.75, h: 0.9 });
    const b = moveCorner(r, 'br', 0.1, -0.1);
    expect([b.x, b.y]).toEqual([0.2, 0.2]);
    expect(b.w).toBeCloseTo(0.6);
    expect(b.h).toBeCloseTo(0.4);
  });

  it('turns with the photo, and four turns are none', () => {
    expect(turnRect({ x: 0, y: 0, w: 0.5, h: 0.25 })).toEqual({ x: 0.75, y: 0, w: 0.25, h: 0.5 });
    const round = [1, 2, 3, 4].reduce((a) => turnRect(a), r);
    for (const k of ['x', 'y', 'w', 'h'] as const) expect(round[k]).toBeCloseTo(r[k]);
  });

  it('stays inside the photo and never closes up', () => {
    expect(moveCorner(WHOLE, 'tr', 5, -5)).toEqual(WHOLE);
    const tiny = moveCorner(r, 'tl', 5, 5);
    expect(tiny.w).toBeCloseTo(0.1);
    expect(tiny.h).toBeCloseTo(0.1);
    expect(moveRect(r, 5, -5)).toEqual({ x: 0.5, y: 0, w: 0.5, h: 0.5 });
  });

  it('splits an open notebook at the fold, with nothing lost or repeated', () => {
    const [left, right] = splitAt(r, 0.4);
    expect(left.x).toBe(0.2);
    expect(left.x + left.w).toBeCloseTo(right.x);
    expect(right.x).toBe(0.4);
    expect(right.x + right.w).toBeCloseTo(0.7);
    expect([left.y, left.h, right.y, right.h]).toEqual([0.2, 0.5, 0.2, 0.5]);
    expect(keepFold(r, 0)).toBeCloseTo(0.25);
    expect(keepFold(r, 1)).toBeCloseTo(0.65);
  });
});
