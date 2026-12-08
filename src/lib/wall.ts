/**
 * M13: Curved home wall layout & virtualization (#65, #66).
 *
 * Computes 3D-curved positions around the central energy orb and returns
 * only the cards currently inside the viewport window so libraries of
 * 500+ items stay silky smooth on mid-range phones.
 */
import type { Item } from './model';

export interface WallCard {
  item: Item;
  index: number;
  /** Screen-relative offset from center (px). */
  x: number;
  y: number;
  /** 3D bend angles (deg) and depth scale. */
  rotateY: number;
  rotateX: number;
  scale: number;
  opacity: number;
}

export interface WallMetrics {
  cols: number;
  cellW: number;
  cellH: number;
  /** Card width in px (cards are narrower than their cell so they never touch). */
  cardW: number;
  /** Space above the first row, so the first cards sit above the orb. */
  topPad: number;
  /** Full scroll height of the wall: the page scrolls this far. */
  totalHeight: number;
  maxScrollY: number;
}

export function getWallMetrics(count: number, viewportW: number, viewportH: number): WallMetrics {
  const cols = viewportW < 520 ? 3 : viewportW < 800 ? 4 : viewportW < 1100 ? 5 : 6;
  const cellW = Math.min(210, Math.max(104, Math.floor((viewportW - 8) / cols)));
  const cardW = Math.round(cellW * 0.84);
  // Cover (3:4) plus two lines of text plus breathing room.
  const cellH = Math.round((cardW * 4) / 3 + 62);
  const topPad = Math.round(Math.max(cellH * 0.55, viewportH / 2 - cellH * 1.25));
  const rows = Math.max(1, Math.ceil(count / cols));
  const totalHeight = Math.max(viewportH, topPad + rows * cellH + Math.round(viewportH * 0.5));
  const maxScrollY = Math.max(0, totalHeight - viewportH);
  return { cols, cellW, cellH, cardW, topPad, totalHeight, maxScrollY };
}

/**
 * Computes only the visible cards around the central energy orb.
 * Cards passing near the center orb curve outward and bend in 3D.
 */
export function computeVisibleWallCards(
  items: Item[],
  scrollY: number,
  scrollX: number,
  viewportW: number,
  viewportH: number,
  orbRadius = 112,
): WallCard[] {
  if (items.length === 0 || viewportW <= 0 || viewportH <= 0) return [];

  const { cols, cellW, cellH, topPad } = getWallMetrics(items.length, viewportW, viewportH);
  const halfW = viewportW / 2;
  const halfH = viewportH / 2;
  const gridWidth = cols * cellW;

  const firstRow = Math.max(0, Math.floor((scrollY - topPad) / cellH) - 1);
  const lastRow = Math.min(Math.ceil(items.length / cols) - 1, Math.ceil((scrollY + viewportH - topPad) / cellH) + 1);

  const cards: WallCard[] = [];
  const startIdx = firstRow * cols;
  const endIdx = Math.min(items.length - 1, (lastRow + 1) * cols - 1);

  for (let i = startIdx; i <= endIdx; i++) {
    const item = items[i]!;
    const row = Math.floor(i / cols);
    const col = i % cols;
    // A small brick stagger so the wall feels organic; small enough to stay on screen.
    const staggerX = (row % 2 === 1 ? 1 : -1) * cellW * 0.07;
    const baseX = (col + 0.5) * cellW - gridWidth / 2 + staggerX + scrollX;
    const baseY = topPad + (row + 0.5) * cellH - scrollY - halfH;

    // Skip anything far outside the vertical viewport.
    if (Math.abs(baseY) > halfH + cellH * 1.1) continue;

    // Near the energy orb, cards ease outward a little and shrink and fade, as if passing behind it.
    const dist = Math.hypot(baseX, baseY);
    const safeRadius = orbRadius + Math.min(cellW, cellH) * 0.58;
    let x = baseX;
    let y = baseY;
    let near = 0;
    if (dist < safeRadius) {
      near = 1 - dist / safeRadius;
      const angle = dist > 0.001 ? Math.atan2(baseY, baseX) : (i % 6) * (Math.PI / 3);
      const push = (safeRadius - dist) * 0.5;
      x += Math.cos(angle) * push;
      y += Math.sin(angle) * push;
    }

    // Normalized position for the curved-wall bend: gentle, so covers stay readable.
    const nx = Math.max(-1.4, Math.min(1.4, x / Math.max(180, halfW)));
    const ny = Math.max(-1.4, Math.min(1.4, y / Math.max(180, halfH)));
    const radial = Math.min(1.3, Math.hypot(nx, ny));

    const rotateY = -nx * 16;
    const rotateX = ny * 10;
    const scale = Math.max(0.82, 1.02 - radial * 0.13) * (1 - near * 0.38);
    const opacity = Math.max(0.6, 1 - Math.max(0, radial - 0.9) * 0.7) * (1 - near * 0.55);

    cards.push({ item, index: i, x, y, rotateY, rotateX, scale, opacity });
  }

  return cards;
}
