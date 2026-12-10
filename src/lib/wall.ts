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
  /** Grid slot, stable while scrolling: use it as the key. */
  slot: number;
  /** A repeat of an item shown elsewhere, only there to keep the wall full. */
  copy: boolean;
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
  rows: number;
  cellW: number;
  cellH: number;
  /** Tile width in px. */
  cardW: number;
  /** Offset of the first row: the row at centreRow sits on the ball before any scrolling. */
  topPad: number;
  centreRow: number;
  /** Full scroll height of the wall: the page scrolls this far. */
  totalHeight: number;
  maxScrollY: number;
}

export function getWallMetrics(count: number, viewportW: number, viewportH: number): WallMetrics {
  // A fine grid of square tiles, wider than the screen, so the lens always has cards to bend at the edges.
  const cellW = viewportW < 520 ? 74 : viewportW < 1100 ? 100 : 118;
  const cols = Math.ceil(viewportW / cellW) + 2;
  const cardW = Math.round(cellW * 0.86);
  const cellH = cellW;
  // Always enough rows to fill the screen; a small library is repeated to fill them.
  const fillRows = Math.ceil(viewportH / cellH) + 4;
  const rows = Math.max(fillRows, Math.ceil(count / cols) + 1);
  const centreRow = Math.floor((fillRows - 1) / 2);
  const topPad = Math.round(viewportH / 2 - (centreRow + 0.5) * cellH);
  const totalHeight = Math.round(viewportH + (rows - fillRows) * cellH);
  const maxScrollY = Math.max(0, totalHeight - viewportH);
  return { cols, rows, cellW, cellH, cardW, topPad, centreRow, totalHeight, maxScrollY };
}

/**
 * Which item each grid slot shows: items are laid out from the ball outwards,
 * nearest slots first, so your latest things sit closest to the centre.
 * The slot right under the ball stays empty (-1).
 */
const rankCache = new Map<string, Int32Array>();
function slotRanks(m: WallMetrics): Int32Array {
  const key = `${m.rows}x${m.cols}x${m.centreRow}x${m.cellW}`;
  const hit = rankCache.get(key);
  if (hit) return hit;
  const midCol = (m.cols - 1) / 2;
  const slots: { slot: number; d: number; a: number }[] = [];
  for (let r = 0; r < m.rows; r++) {
    for (let c = 0; c < m.cols; c++) {
      const dx = (c - midCol) * m.cellW;
      const dy = (r - m.centreRow) * m.cellH;
      slots.push({ slot: r * m.cols + c, d: Math.hypot(dx, dy), a: Math.atan2(dy, dx) });
    }
  }
  slots.sort((p, q) => p.d - q.d || p.a - q.a);
  const ranks = new Int32Array(m.rows * m.cols).fill(-1);
  let next = 0;
  for (const s of slots) {
    if (s.d < m.cellW * 0.5) continue;
    ranks[s.slot] = next++;
  }
  if (rankCache.size > 8) rankCache.clear();
  rankCache.set(key, ranks);
  return ranks;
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
  /** Repeat the items to keep the wall full. Off when filtering: leave the gaps. */
  repeat = true,
): WallCard[] {
  if (items.length === 0 || viewportW <= 0 || viewportH <= 0) return [];

  const m = getWallMetrics(items.length, viewportW, viewportH);
  const { cols, rows, cellW, cellH, topPad } = m;
  const ranks = slotRanks(m);
  const halfW = viewportW / 2;
  const halfH = viewportH / 2;
  const gridWidth = cols * cellW;
  // Lens radius: the half-diagonal of the screen.
  const R = Math.hypot(halfW, halfH);

  // The lens squeezes the middle, so rows a little beyond the screen can still show.
  const firstRow = Math.max(0, Math.floor((scrollY - topPad - viewportH * 0.25) / cellH) - 1);
  const lastRow = Math.min(rows - 1, Math.ceil((scrollY + viewportH * 1.25 - topPad) / cellH) + 1);

  const cards: WallCard[] = [];
  for (let row = firstRow; row <= lastRow; row++) {
    for (let col = 0; col < cols; col++) {
      const slot = row * cols + col;
      const rank = ranks[slot]!;
      if (rank < 0 || (!repeat && rank >= items.length)) continue;
      const index = rank % items.length;
      const item = items[index]!;

      const baseX = (col + 0.5) * cellW - gridWidth / 2 + scrollX;
      const baseY = topPad + (row + 0.5) * cellH - scrollY - halfH;

      const r = Math.hypot(baseX, baseY);
      const u = Math.min(1.6, r / R);
      const angle = r > 0.001 ? Math.atan2(baseY, baseX) : 0;
      // Mapped distance: starts just outside the ball, compressed near it, stretched at the rim.
      const mapped = orbRadius * 1.05 + r * (0.55 + 0.7 * u);
      const x = Math.cos(angle) * mapped;
      const y = Math.sin(angle) * mapped;

      const scale = Math.min(1.7, 0.55 + 1.05 * u);
      // Off screen once the lens has moved and grown it? Skip it.
      const reach = (m.cardW * scale) / 2 + 12;
      if (Math.abs(x) - reach > halfW || Math.abs(y) - reach > halfH) continue;

      const rotate = Math.max(-22, Math.min(22, ((x * y) / (R * R)) * 46));
      const nx = x / R;
      const ny = y / R;
      cards.push({
        item,
        index,
        slot,
        copy: rank >= items.length,
        x,
        y,
        rotateY: nx * 10,
        rotateX: -ny * 8,
        rotate,
        scale,
        opacity: 1,
      });
    }
  }
  return cards;
}
