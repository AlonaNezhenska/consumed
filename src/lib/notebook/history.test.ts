import { describe, expect, it } from 'vitest';
import { History, copyPage } from './history';
import { blankPage, newImage, newText, type Page, type TextBlock } from './page';

const text = (p: Page, i = 0) => (p.blocks[i] as TextBlock).runs.map((r) => r.t).join('');
function start(): Page[] {
  return [{ ...blankPage(), blocks: [newText({ runs: [{ t: 'one' }] })] }, blankPage(), blankPage()];
}

describe('undo and redo in a notebook', () => {
  it('goes back and forth, and says which page to show', () => {
    const pages = start();
    const h = new History(pages);
    expect([h.canUndo, h.canRedo]).toEqual([false, false]);
    pages[2]!.blocks.push(newText({ runs: [{ t: 'two' }] }));
    expect(h.record(pages)).toBe(true);
    const back = h.undo()!;
    expect(back.index).toBe(2);
    expect(back.pages[2]!.blocks).toEqual([]);
    const again = h.redo()!;
    expect(text(again.pages[2]!)).toBe('two');
    expect(again.index).toBe(2);
    expect(h.redo()).toBeNull();
  });

  it('brings back a deleted page with its photo, and undoes a move', () => {
    const image = new Blob(['x'], { type: 'image/jpeg' });
    const pages = start();
    pages[1]!.blocks.push(newImage(image));
    const ids = pages.map((p) => p.id);
    const h = new History(pages);
    pages.splice(1, 1);
    h.record(pages);
    const back = h.undo()!;
    expect(back.pages.map((p) => p.id)).toEqual(ids);
    expect(back.index).toBe(1);
    expect((back.pages[1]!.blocks[0] as { image: Blob }).image).toBe(image);
    const moved = [back.pages[2]!, back.pages[0]!, back.pages[1]!];
    expect(h.record(moved)).toBe(true);
    expect(h.undo()!.pages.map((p) => p.id)).toEqual(ids);
  });

  it('makes typing one step until you pause or do something else', () => {
    const pages = start();
    const h = new History(pages);
    const type = (t: string, now: number) => {
      (pages[0]!.blocks[0] as TextBlock).runs = [{ t }];
      h.record(pages, { key: 'text:a', only: 0, now });
    };
    type('one t', 1000);
    type('one tw', 1300);
    type('one two', 1600);
    type('one two three', 9000);
    expect(text(h.undo()!.pages[0]!)).toBe('one two');
    expect(text(h.undo()!.pages[0]!)).toBe('one');
    expect(h.undo()).toBeNull();
  });

  it('ignores calls that change nothing, and later edits never reach into old steps', () => {
    const pages = start();
    const h = new History(pages);
    expect(h.record(pages)).toBe(false);
    pages[0]!.blocks[0]!.x = 50;
    h.record(pages);
    pages[0]!.blocks[0]!.x = 70; // not recorded
    const back = h.undo()!.pages;
    expect(back[0]!.blocks[0]!.x).toBe(10);
    back[0]!.blocks[0]!.x = 99;
    expect(h.redo()!.pages[0]!.blocks[0]!.x).toBe(50);
  });

  it('forgets what was undone once you change something new, and copies share nothing', () => {
    const pages = start();
    const h = new History(pages);
    pages[0]!.paper = 'grid';
    h.record(pages);
    const back = h.undo()!.pages;
    back[0]!.bg = '#112233';
    h.record(back);
    expect(h.canRedo).toBe(false);
    const p = { ...blankPage(), strokes: [{ pen: 'ink' as const, size: 4, p: [1, 2, 3, 4] }] };
    const c = copyPage(p);
    c.strokes[0]!.p[0] = 9;
    expect(p.strokes[0]!.p[0]).toBe(1);
  });

  it('leaves no step behind for a box opened and left empty', () => {
    const pages = start();
    const h = new History(pages);
    const box = newText();
    pages[0]!.blocks.push(box);
    h.record(pages, { key: 'text:b', now: 1000 });
    pages[0]!.blocks.pop();
    h.record(pages, { key: 'text:b', now: 1100 });
    expect(h.canUndo).toBe(false);
  });
});
