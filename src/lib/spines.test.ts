import { describe, expect, it } from 'vitest';
import { clothOf, mainColor, packRows, spineSize } from './spines';

describe('spines', () => {
  it('fills each board by thickness, never past its end, and loses nothing', () => {
    const list = Array.from({ length: 50 }, (_, i) => ({ id: `i${i}`, type: 'book' as const }));
    const rows = packRows(list, (i) => spineSize(i, false, false).w, 380);
    expect(rows.flat()).toEqual(list);
    for (const r of rows) expect(r.reduce((n, i) => n + spineSize(i, false, false).w + 3, -3)).toBeLessThanOrEqual(380);
    expect(packRows([], () => 1, 100)).toEqual([[]]);
    expect(packRows([9], () => 500, 100)).toEqual([[9]]);
  });

  it('keeps the same size and cloth for the same thing', () => {
    const i = { id: 'x', type: 'movie' as const };
    expect(spineSize(i, false, true)).toEqual(spineSize(i, false, true));
    expect(clothOf('x')).toBe(clothOf('x'));
    expect(spineSize(i, true, false).w).toBeGreaterThan(spineSize(i, false, false).w);
  });

  it('takes the strongest colour of a cover, dark enough to read on', () => {
    const px = [...Array(10).fill([250, 250, 250, 255]), ...Array(10).fill([220, 30, 40, 255])].flat();
    const c = mainColor(px)!;
    expect(parseInt(c.slice(1, 3), 16)).toBeGreaterThan(parseInt(c.slice(3, 5), 16) * 2);
    expect(mainColor([0, 0, 0, 0])).toBeNull();
    const white = mainColor([255, 255, 255, 255])!;
    expect(parseInt(white.slice(1, 3), 16)).toBeLessThan(110);
  });
});
