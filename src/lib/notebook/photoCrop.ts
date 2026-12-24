/**
 * Cropping a photo of a paper notebook. Everything is a share of the photo
 * (0 to 1), so it doesn't matter how large the photo is shown.
 */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export type Corner = 'tl' | 'tr' | 'bl' | 'br';

export const WHOLE: Rect = { x: 0, y: 0, w: 1, h: 1 };
/** The smallest crop, and how near the fold may come to an edge, as a share. */
const MIN = 0.1;

const between = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Moves one corner by dx, dy; the opposite corner stays where it is. */
export function moveCorner(r: Rect, c: Corner, dx: number, dy: number): Rect {
  let [l, t, right, b] = [r.x, r.y, r.x + r.w, r.y + r.h];
  if (c === 'tl' || c === 'bl') l = between(l + dx, 0, right - MIN);
  else right = between(right + dx, l + MIN, 1);
  if (c === 'tl' || c === 'tr') t = between(t + dy, 0, b - MIN);
  else b = between(b + dy, t + MIN, 1);
  return { x: l, y: t, w: right - l, h: b - t };
}

/** Moves the whole crop, staying inside the photo. */
export function moveRect(r: Rect, dx: number, dy: number): Rect {
  return { ...r, x: between(r.x + dx, 0, 1 - r.w), y: between(r.y + dy, 0, 1 - r.h) };
}

/** The same part of the photo after a quarter turn clockwise. */
export function turnRect(r: Rect): Rect {
  return { x: Math.max(0, 1 - r.y - r.h), y: r.x, w: r.h, h: r.w };
}

/** Keeps the fold inside the crop, with some page on both sides. */
export function keepFold(r: Rect, fold: number): number {
  return between(fold, r.x + r.w * MIN, r.x + r.w * (1 - MIN));
}

/** The left and right page of an open notebook, divided at the fold. */
export function splitAt(r: Rect, fold: number): [Rect, Rect] {
  const f = keepFold(r, fold);
  return [{ ...r, w: f - r.x }, { ...r, x: f, w: r.x + r.w - f }];
}
