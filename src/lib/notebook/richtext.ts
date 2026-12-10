/**
 * Moves text between the page model (runs) and an editable element.
 * Only text nodes, <br> and our own <mark> elements are ever created, and
 * reading back keeps only their text and our two known attributes, so
 * pasted or injected markup is reduced to plain text.
 */
import { HIGHLIGHTS, normalize, type Highlight, type Run } from './page';

interface Marks {
  hl?: Highlight;
  q?: true;
}

function walk(node: Node, marks: Marks, out: Run[], end?: { node: Node; offset: number }): boolean {
  for (let i = 0; i < node.childNodes.length; i++) {
    if (end && end.node === node && end.offset === i) return true;
    const child = node.childNodes[i]!;
    if (child.nodeType === Node.TEXT_NODE) {
      let text = (child.nodeValue ?? '').replace(/ /g, ' ');
      if (end && end.node === child) text = text.slice(0, end.offset);
      out.push({ t: text, ...marks });
      if (end && end.node === child) return true;
    } else if (child.nodeType === Node.ELEMENT_NODE) {
      const el = child as HTMLElement;
      if (el.tagName === 'BR') {
        if (!el.hasAttribute('data-end')) out.push({ t: '\n', ...marks });
        continue;
      }
      // Browsers wrap new lines in <div> or <p> when typing; treat as a line break.
      if ((el.tagName === 'DIV' || el.tagName === 'P') && out.length && !out[out.length - 1]!.t.endsWith('\n')) {
        out.push({ t: '\n', ...marks });
      }
      const next: Marks = { ...marks };
      if (el.tagName === 'MARK') {
        const hl = el.dataset.hl;
        if (hl && (HIGHLIGHTS as readonly string[]).includes(hl)) next.hl = hl as Highlight;
        if (el.dataset.q === '1') next.q = true;
      }
      if (walk(el, next, out, end)) return true;
    }
  }
  return false;
}

export function readRuns(root: HTMLElement): Run[] {
  const out: Run[] = [];
  walk(root, {}, out);
  return normalize(out);
}

/** Character offset of a point (container, offset) inside root. */
function offsetOf(root: HTMLElement, node: Node, offset: number): number {
  const out: Run[] = [];
  // For an element container, offset counts children; for text, characters.
  walk(root, {}, out, { node, offset });
  return out.reduce((n, r) => n + r.t.length, 0);
}

export function getSelectionOffsets(root: HTMLElement): { start: number; end: number } | null {
  const sel = document.getSelection();
  if (!sel || sel.rangeCount === 0) return null;
  const range = sel.getRangeAt(0);
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return null;
  const a = offsetOf(root, range.startContainer, range.startOffset);
  const b = offsetOf(root, range.endContainer, range.endOffset);
  return { start: Math.min(a, b), end: Math.max(a, b) };
}

export function renderRuns(root: HTMLElement, runs: Run[]): void {
  root.replaceChildren();
  for (const r of runs) {
    let parent: HTMLElement = root;
    if (r.hl || r.q) {
      const m = document.createElement('mark');
      if (r.hl) {
        m.dataset.hl = r.hl;
        m.classList.add(`hl-${r.hl}`);
      }
      if (r.q) {
        m.dataset.q = '1';
        m.classList.add('quote');
      }
      root.append(m);
      parent = m;
    }
    r.t.split('\n').forEach((line, i) => {
      if (i > 0) parent.append(document.createElement('br'));
      if (line) parent.append(document.createTextNode(line));
    });
  }
  // A text ending in a new line needs one more <br> to show the empty line.
  const all = runs.map((r) => r.t).join('');
  if (all.endsWith('\n')) {
    const br = document.createElement('br');
    br.setAttribute('data-end', '');
    root.append(br);
  }
}

/** Puts the caret or selection at character offsets. */
export function setSelectionOffsets(root: HTMLElement, start: number, end = start): void {
  const find = (target: number): [Node, number] => {
    let pos = 0;
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let n: Node | null = tw.nextNode();
    while (n) {
      if (n.nodeType === Node.TEXT_NODE) {
        const len = n.nodeValue?.length ?? 0;
        if (pos + len >= target) return [n, target - pos];
        pos += len;
      } else if ((n as HTMLElement).tagName === 'BR' && !(n as HTMLElement).hasAttribute('data-end')) {
        pos += 1;
        if (pos === target) {
          const parent = n.parentNode!;
          return [parent, [...parent.childNodes].indexOf(n as ChildNode) + 1];
        }
      }
      n = tw.nextNode();
    }
    return [root, root.childNodes.length];
  };
  const sel = document.getSelection();
  if (!sel) return;
  const [sn, so] = find(start);
  const [en, eo] = find(end);
  const range = document.createRange();
  range.setStart(sn, so);
  range.setEnd(en, eo);
  sel.removeAllRanges();
  sel.addRange(range);
}
