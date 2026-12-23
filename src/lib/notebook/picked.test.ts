import { describe, expect, it } from 'vitest';
import { blankPage, newImage, newSticker, newText, PAGE_LIMITS, type Page } from './page';
import { copyPicked, countLabel, everything, paste, removePicked, shift, whyNot } from './picked';

const full = (): Page => ({
  ...blankPage('lines'),
  blocks: [newText({ x: 10, y: 10, z: 5, runs: [{ t: 'Fiero' }] }), newSticker('★', { x: 60, y: 20, z: 2 }), newImage(new Blob(['x']), { x: 20, y: 50, z: 3 })],
  strokes: [{ pen: 'ink', size: 4, p: [100, 100, 200, 200] }],
});

describe('picking several things', () => {
  it('copies a whole page to another, in the same places and order, as new things', () => {
    const from = full();
    const to = { ...blankPage(), blocks: [newText({ z: 9 })] };
    const added = paste(to, copyPicked(from, everything(from)));
    expect(to.blocks).toHaveLength(4);
    const [star, photo, text] = to.blocks.slice(1);
    expect([star!.kind, photo!.kind, text!.kind]).toEqual(['sticker', 'image', 'text']);
    expect(star!.z).toBeGreaterThan(9);
    expect(text).toMatchObject({ x: 10, y: 10 });
    expect(to.strokes).toEqual(from.strokes);
    expect(added.blocks.some((id) => from.blocks.some((b) => b.id === id))).toBe(false);
    (text as { runs: { t: string }[] }).runs[0]!.t = 'Changed';
    expect((from.blocks[0] as { runs: { t: string }[] }).runs[0]!.t).toBe('Fiero');
  });

  it('puts a copy on the same page a little to the side', () => {
    const p = full();
    const added = paste(p, copyPicked(p, { blocks: [p.blocks[0]!.id], ink: [0] }));
    expect(p.blocks.find((b) => b.id === added.blocks[0])).toMatchObject({ x: 14, y: 14 });
    expect(p.strokes[1]!.p[0]).toBe(140);
    expect(p.strokes[0]!.p[0]).toBe(100);
  });

  it('moves together and stops together at the edge', () => {
    const p = full();
    const all = everything(p);
    const was = copyPicked(p, all);
    shift(p, all, was, 500, 0);
    expect(p.blocks[1]!.x - p.blocks[0]!.x).toBe(50);
    expect(Math.max(...p.blocks.map((b) => b.x))).toBe(95);
    shift(p, all, was, 0, 0);
    expect(p.blocks[0]!.x).toBe(10);
    expect(p.strokes[0]!.p).toEqual([100, 100, 200, 200]);
  });

  it('deletes only what is picked, and refuses what does not fit', () => {
    const p = full();
    const clip = copyPicked(p, everything(p));
    expect(whyNot(p, clip, 2)).toBeNull();
    expect(whyNot(p, clip, PAGE_LIMITS.images + 1)).toMatch(/photos/);
    expect(whyNot({ ...p, blocks: Array.from({ length: PAGE_LIMITS.blocks }, () => newText()) }, clip, 2)).toMatch(/fits/);
    removePicked(p, { blocks: [p.blocks[0]!.id], ink: [0] });
    expect([p.blocks.length, p.strokes.length]).toEqual([2, 0]);
    expect([countLabel(1, 0), countLabel(2, 9)]).toEqual(['1 thing', '3 things']);
  });
});
