/**
 * M12: Opening animation timing & mode logic.
 *
 * - First launch: full sequence, slow and deliberate (~9 seconds, skippable)
 * - Later launches: shorter version (~5 seconds, skippable)
 * - Reduced motion: still letters and a gentle fade
 */

const SEEN_KEY = 'consumed.opening.seen.v1';

export type OpeningMode = 'full' | 'short' | 'reduced';

/** Exact drop order for the CNSMD poster letters (#63). */
export const LETTER_DROP_ORDER = ['D', 'M', 'S', 'N', 'C'] as const;

export interface OpeningTimings {
  mode: OpeningMode;
  /** How many cover blocks stream through the middle, and how long each takes. */
  blocks: number;
  blockMs: number;
  blockStepMs: number;
  pinkAtMs: number;
  lettersStartMs: number;
  letterStepMs: number;
  /** How long one letter takes to fall and settle. */
  dropMs: number;
  fadeOutAtMs: number;
  totalMs: number;
}

export function getOpeningTimings(mode: OpeningMode): OpeningTimings {
  if (mode === 'reduced') {
    return {
      mode,
      blocks: 0,
      blockMs: 0,
      blockStepMs: 0,
      pinkAtMs: 0,
      lettersStartMs: 0,
      letterStepMs: 0,
      dropMs: 0,
      fadeOutAtMs: 900,
      totalMs: 1500,
    };
  }
  if (mode === 'short') {
    // Later launches: the same unhurried feel, fewer blocks and a quicker drop.
    return {
      mode,
      blocks: 8,
      blockMs: 1500,
      blockStepMs: 150,
      pinkAtMs: 2400,
      lettersStartMs: 2700,
      letterStepMs: 240,
      dropMs: 760,
      fadeOutAtMs: 4600,
      totalMs: 5300,
    };
  }
  // Full sequence, deliberately unhurried: cover blocks drift through the middle of a
  // white page, like thoughts passing through your head (materials/16.56.01.mp4) ->
  // the page warms to pink-white -> D, M, S, N, C settle in one by one -> a held breath -> open.
  return {
    mode,
    blocks: 14,
    blockMs: 2400,
    blockStepMs: 170,
    pinkAtMs: 4400,
    lettersStartMs: 4800,
    letterStepMs: 420,
    dropMs: 1000,
    fadeOutAtMs: 8000,
    totalMs: 8800,
  };
}

export function hasSeenOpening(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

export function markOpeningSeen(): void {
  try {
    localStorage.setItem(SEEN_KEY, '1');
  } catch {
    // Private browsing
  }
}

export function decideOpeningMode(reducedMotion: boolean, seenBefore: boolean): OpeningMode {
  if (reducedMotion) return 'reduced';
  return seenBefore ? 'short' : 'full';
}

export interface PosterLetter {
  letter: (typeof LETTER_DROP_ORDER)[number];
  /** Cell in screen pixels; the glyph is stretched to fill it. */
  x: number;
  y: number;
  w: number;
  h: number;
  rot: number;
}

const ROT: Record<PosterLetter['letter'], number> = { C: -2, N: 1.5, S: 1, M: -1.5, D: 0.8 };

/**
 * Lays CNSMD out like a poster: letters fill the screen edge to edge with thin
 * gaps, bleeding slightly off the page. Tall screens stack C N / S M / D;
 * wide screens use C N S / M D.
 */
export function layoutPoster(width: number, height: number): PosterLetter[] {
  const rows: PosterLetter['letter'][][] = height / width >= 1.15 ? [['C', 'N'], ['S', 'M'], ['D']] : [['C', 'N', 'S'], ['M', 'D']];
  const unit = Math.min(width, height);
  const bleed = unit * 0.025;
  const gap = unit * 0.012;
  const rowH = (height + 2 * bleed) / rows.length;
  const out: PosterLetter[] = [];
  rows.forEach((row, r) => {
    const cellW = (width + 2 * bleed) / row.length;
    row.forEach((letter, c) => {
      out.push({
        letter,
        x: -bleed + c * cellW + gap,
        y: -bleed + r * rowH + gap,
        w: cellW - 2 * gap,
        h: rowH - 2 * gap,
        rot: ROT[letter],
      });
    });
  });
  return out;
}
