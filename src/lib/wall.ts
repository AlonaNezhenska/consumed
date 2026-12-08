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
  totalHeight: number;
  maxScrollY: number;
}

export function getWallMetrics(count: number, viewportW: number, viewportH: number): WallMetrics {
  const cols = viewportW < 520 ? 3 : viewportW < 900 ? 4 : 5;
  const cellW = Math.min(185, Math.max(118, Math.floor((viewportW - 24) / cols)));
  const cellH = Math.round(cellW * 1.28);
  const rows = Math.max(1, Math.ceil(count / cols));
  const totalHeight = rows * cellH + viewportH * 0.6;
  const maxScrollY = Math.max(0, totalHeight - viewportH);
  return { cols, cellW, cellH, totalHeight, maxScrollY };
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

  const { cols, cellW, cellH } = getWallMetrics(items.length, viewportW, viewportH);
  const halfW = viewportW / 2;
  const halfH = viewportH / 2;
  const gridWidth = cols * cellW;
  const topPad = Math.max(84, halfH - cellH * 1.15);

  const firstRow = Math.max(0, Math.floor((scrollY - topPad - cellH) / cellH));
  const lastRow = Math.min(
    Math.ceil(items.length / cols) - 1,
    Math.ceil((scrollY + viewportH - topPad + cellH) / cellH),
  );

  const cards: WallCard[] = [];
  const startIdx = firstRow * cols;
  const endIdx = Math.min(items.length - 1, (lastRow + 1) * cols - 1);

  for (let i = startIdx; i <= endIdx; i++) {
    const item = items[i]!;
    const row = Math.floor(i / cols);
    const col = i % cols;
    // Slight brick stagger on odd rows so the wall feels organic, not rigid.
    const staggerX = row % 2 === 1 ? cellW * 0.24 : -cellW * 0.12;
    const baseX = (col + 0.5) * cellW - gridWidth / 2 + staggerX + scrollX;
    const baseY = topPad + (row + 0.5) * cellH - scrollY - halfH;

    // Skip anything far outside the vertical viewport.
    if (Math.abs(baseY) > halfH + cellH * 1.1) continue;

    // Repel gently away from the central energy orb so cards orbit around it.
    const dist = Math.hypot(baseX, baseY);
    const safeRadius = orbRadius + Math.min(cellW, cellH) * 0.58;
    let x = baseX;
    let y = baseY;
    if (dist < safeRadius) {
      const angle = dist > 0.001 ? Math.atan2(baseY, baseX) : (i % 6) * (Math.PI / 3);
      const push = (safeRadius - dist) * 0.92;
      x += Math.cos(angle) * push;
      y += Math.sin(angle) * push;
    }

    // Normalized position for curved-wall 3D bend.
    const nx = Math.max(-1.4, Math.min(1.4, x / Math.max(180, halfW)));
    const ny = Math.max(-1.4, Math.min(1.4, y / Math.max(180, halfH)));
    const radial = Math.min(1.3, Math.hypot(nx, ny));

    const rotateY = -nx * 24;
    const rotateX = ny * 16;
    const scale = Math.max(0.76, 1.02 - radial * 0.16);
    const opacity = Math.max(0.45, 1 - Math.max(0, radial - 0.85) * 0.75);

    cards.push({ item, index: i, x, y, rotateY, rotateX, scale, opacity });
  }

  return cards;
}
