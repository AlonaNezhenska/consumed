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
  /** In-plane tilt (deg): the grid lines bend like a fish-eye lens. */
  rotate: number;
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
  // A fine grid, wider than the screen, so the lens always has cards to bend at the edges.
  const cellW = viewportW < 520 ? 92 : viewportW < 1100 ? 122 : 142;
  const cols = Math.ceil(viewportW / cellW) + 1;
  const cardW = Math.round(cellW * 0.8);
  // Cover (3:4) plus a line of title and a little room.
  const cellH = Math.round((cardW * 4) / 3 + 46);
  const topPad = Math.round(cellH * 0.4);
  const rows = Math.max(1, Math.ceil(count / cols));
  const totalHeight = Math.max(viewportH, topPad + rows * cellH + Math.round(viewportH * 0.5));
  const maxScrollY = Math.max(0, totalHeight - viewportH);
  return { cols, cellW, cellH, cardW, topPad, totalHeight, maxScrollY };
}

/**
 * Fish-eye wall (materials: OpenPurpose reference). The flat grid is seen through a lens
 * centred on the ball: cards near the middle are small and drawn in close around it,
 * cards towards the edges swell and spread, and the grid lines bend with them.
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
  // Lens radius: the half-diagonal of the screen.
  const R = Math.hypot(halfW, halfH);

  // The lens squeezes the middle, so rows a little beyond the screen can still show.
  const firstRow = Math.max(0, Math.floor((scrollY - topPad - viewportH * 0.25) / cellH) - 1);
  const lastRow = Math.min(
    Math.ceil(items.length / cols) - 1,
    Math.ceil((scrollY + viewportH * 1.25 - topPad) / cellH) + 1,
  );

  const cards: WallCard[] = [];
  const startIdx = firstRow * cols;
  const endIdx = Math.min(items.length - 1, (lastRow + 1) * cols - 1);

  for (let i = startIdx; i <= endIdx; i++) {
    const item = items[i]!;
    const row = Math.floor(i / cols);
    const col = i % cols;
    const staggerX = (row % 2 === 1 ? 1 : -1) * cellW * 0.12;
    // A short last row is centred, so a small library still gathers around the ball.
    const inRow = Math.min(cols, items.length - row * cols);
    const centring = ((cols - inRow) / 2) * cellW;
    const baseX = (col + 0.5) * cellW + centring - gridWidth / 2 + staggerX + scrollX;
    const baseY = topPad + (row + 0.5) * cellH - scrollY - halfH;

    const r = Math.hypot(baseX, baseY);
    const u = Math.min(1.6, r / R);
    const angle = r > 0.001 ? Math.atan2(baseY, baseX) : (i % 6) * (Math.PI / 3);
    // Mapped distance: starts just outside the ball, compressed near it, stretched at the rim.
    const mapped = orbRadius * 0.74 + r * (0.46 + 0.62 * u);
    const x = Math.cos(angle) * mapped;
    const y = Math.sin(angle) * mapped;

    // Off screen after the lens? Skip it.
    if (Math.abs(x) > halfW + cellW * 0.9 || Math.abs(y) > halfH + cellH * 0.9) continue;

    const scale = Math.min(1.2, 0.52 + 0.72 * u);
    const rotate = Math.max(-22, Math.min(22, ((x * y) / (R * R)) * 46));
    // A slight 3D lean away from the centre adds depth without hurting readability.
    const nx = x / R;
    const ny = y / R;
    const rotateY = nx * 10;
    const rotateX = -ny * 8;
    const opacity = Math.min(1, 0.55 + u * 0.9);

    cards.push({ item, index: i, x, y, rotateY, rotateX, rotate, scale, opacity });
  }

  return cards;
}
