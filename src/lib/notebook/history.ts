/**
 * Undo and redo for a notebook. Each step is the whole list of pages, but
 * pages, blocks and strokes that didn't change are shared between steps, and
 * photos are never copied, so a long history stays small.
 */
import type { Block, Page, Stroke } from './page';

const LIMIT = 100;
/** Changes with the same key this close together are one step (typing, nudging, a colour slider). */
const PAUSE = 1500;

const plain = (b: Block) => JSON.stringify(Object.entries({ ...b, image: undefined }).sort(([a], [c]) => (a < c ? -1 : 1)));
const imageOf = (b: Block) => (b.kind === 'image' ? b.image : undefined);
const sameBlock = (a: Block, b: Block) => imageOf(a) === imageOf(b) && plain(a) === plain(b);
const sameStroke = (a: Stroke, b: Stroke) => a.pen === b.pen && a.size === b.size && a.p.length === b.p.length && a.p.every((v, i) => v === b.p[i]);

/** A copy that shares nothing but the photos themselves. */
export function copyBlock<B extends Block>(b: B): B {
  return b.kind === 'text' ? { ...b, runs: b.runs.map((r) => ({ ...r })) } : { ...b };
}
export function copyPage(p: Page): Page {
  return { ...p, blocks: p.blocks.map(copyBlock), strokes: p.strokes.map((s) => ({ ...s, p: [...s.p] })) };
}

/** The page as it is now; `before` itself when nothing on it changed. */
function keep(p: Page, before: Page | undefined): Page {
  if (!before) return copyPage(p);
  const old = new Map(before.blocks.map((b) => [b.id, b]));
  const blocks = p.blocks.map((b) => {
    const o = old.get(b.id);
    return o && sameBlock(o, b) ? o : copyBlock(b);
  });
  const strokes = p.strokes.map((s, i) => {
    const o = before.strokes[i];
    return o && sameStroke(o, s) ? o : { ...s, p: [...s.p] };
  });
  const same = p.paper === before.paper && p.bg === before.bg && sameList(blocks, before.blocks) && sameList(strokes, before.strokes);
  return same ? before : { ...p, blocks, strokes };
}
const sameList = (a: readonly unknown[], b: readonly unknown[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/** Where two versions first differ, to show the page a step was about. */
function firstChange(a: readonly Page[], b: readonly Page[]): number {
  const i = a.findIndex((p, n) => p !== b[n]);
  return Math.max(0, Math.min(a.length - 1, i < 0 ? a.length - 1 : i));
}

export interface Step {
  pages: Page[];
  /** The page to show. */
  index: number;
}

export class History {
  private past: Page[][] = [];
  private future: Page[][] = [];
  private present: Page[];
  private key: string | null = null;
  private at = 0;

  constructor(pages: readonly Page[]) {
    this.present = pages.map(copyPage);
  }

  get canUndo() {
    return this.past.length > 0;
  }
  get canRedo() {
    return this.future.length > 0;
  }

  /**
   * Remembers the pages as they are now. Returns false if nothing changed.
   * `only` is the one page that may have changed, so the others needn't be read.
   */
  record(pages: readonly Page[], { key = null, only, now = Date.now() }: { key?: string | null; only?: number; now?: number } = {}): boolean {
    const byId = new Map(this.present.map((p) => [p.id, p]));
    const one = only !== undefined && pages.length === this.present.length && pages[only]?.id === this.present[only]?.id;
    const next = one ? this.present.map((p, i) => (i === only ? keep(pages[i]!, p) : p)) : pages.map((p) => keep(p, byId.get(p.id)));
    if (sameList(next, this.present)) return false;
    const joined = !!key && key === this.key && now - this.at < PAUSE;
    const top = this.past.at(-1);
    if (joined && top && next.length === top.length && next.every((p, i) => p.id === top[i]!.id && keep(p, top[i]) === top[i])) {
      // Back to how it was before this step (a box opened and left empty): no step at all.
      this.past.pop();
      this.present = top;
      this.key = null;
      return true;
    }
    if (!joined) {
      this.past.push(this.present);
      if (this.past.length > LIMIT) this.past.shift();
    }
    this.present = next;
    this.future = [];
    this.key = key;
    this.at = now;
    return true;
  }

  undo(): Step | null {
    return this.go(this.past, this.future);
  }
  redo(): Step | null {
    return this.go(this.future, this.past);
  }
  private go(from: Page[][], to: Page[][]): Step | null {
    const next = from.pop();
    if (!next) return null;
    to.push(this.present);
    const index = firstChange(next, this.present);
    this.present = next;
    this.key = null;
    return { pages: next.map(copyPage), index };
  }
}
