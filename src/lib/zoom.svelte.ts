import { tick } from 'svelte';

/**
 * Zoom for the notebook and the shelf: pinch on a touchpad (browsers report it
 * as the wheel with Ctrl held) or Ctrl + mouse wheel. What's under the pointer
 * stays there. The size is remembered on this device.
 */
export class Zoom {
  value = $state(1);

  constructor(private name: string, readonly min: number, readonly max: number) {
    try {
      this.set(Number(localStorage.getItem(this.key)) || 1);
    } catch { /* storage blocked: starts at 100% */ }
  }

  private get key() {
    return `consumed.zoom.${this.name}`;
  }

  set(to: number) {
    const near = Math.abs(to - 1) < 0.03 ? 1 : to;
    this.value = Math.round(Math.min(this.max, Math.max(this.min, near)) * 100) / 100;
    try {
      localStorage.setItem(this.key, String(this.value));
    } catch { /* kept for now only */ }
  }

  /** Zoom, then scroll so the same spot of `anchor` is at (x, y) again. */
  async at(to: number, x: number, y: number, anchor: Element) {
    const a = anchor.getBoundingClientRect();
    const within = (n: number) => Math.min(1, Math.max(0, n));
    x = Math.min(a.right, Math.max(a.left, x));
    y = Math.min(a.bottom, Math.max(a.top, y));
    const [fx, fy] = [within((x - a.left) / a.width), within((y - a.top) / a.height)];
    this.set(to);
    await tick();
    // The shelf counts its columns once its new width is known.
    await new Promise(requestAnimationFrame);
    const b = anchor.getBoundingClientRect();
    if (!b.width) return;
    anchor.closest('[data-zoom-scroll]')?.scrollBy({ left: b.left + fx * b.width - x, behavior: 'instant' });
    window.scrollBy({ top: b.top + fy * b.height - y, behavior: 'instant' });
  }
}

export const shelfZoom = new Zoom('shelf', 0.5, 2.5);
export const notebookZoom = new Zoom('notebook', 0.5, 4);

/**
 * Pinch or Ctrl + wheel anywhere on the screen `node` is on, so it still works
 * when the pointer ends up beside it. `anchorOf` picks what stays under the pointer.
 */
export function wheelZoom(node: HTMLElement, opts: { zoom: Zoom; anchorOf: (t: Element) => Element }) {
  let want = 0;
  let busy = false;
  async function wheel(e: WheelEvent) {
    const over = e.target as Element;
    if (!e.ctrlKey || over.closest?.('dialog, [role="dialog"]')) return; // a plain wheel scrolls
    e.preventDefault(); // or the browser zooms the whole page
    const by = Math.max(-15, Math.min(15, e.deltaMode ? e.deltaY * 15 : e.deltaY));
    const { zoom } = opts;
    want = Math.min(zoom.max, Math.max(zoom.min, (busy ? want : zoom.value) * Math.exp(-by * 0.01)));
    if (busy) return;
    busy = true;
    try {
      const anchor = opts.anchorOf(over);
      // Pinches send many small steps: keep up with the latest, one frame at a time.
      let last = 0;
      while (want !== last) {
        last = want;
        await zoom.at(want, e.clientX, e.clientY, anchor);
      }
    } finally {
      busy = false;
    }
  }
  const page = node.ownerDocument;
  page.addEventListener('wheel', wheel, { passive: false });
  return { destroy: () => page.removeEventListener('wheel', wheel) };
}
