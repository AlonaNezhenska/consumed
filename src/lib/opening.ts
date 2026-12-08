/**
 * M12: Opening animation timing & mode logic.
 *
 * - First launch: full sequence (< 4 seconds)
 * - Later launches: short version (~1.1 seconds)
 * - Reduced motion: simple fade (~0.35 seconds)
 */

const SEEN_KEY = 'consumed.opening.seen.v1';

export type OpeningMode = 'full' | 'short' | 'reduced';

/** Exact drop order for the CNSMD poster letters (#63). */
export const LETTER_DROP_ORDER = ['D', 'M', 'S', 'N', 'C'] as const;

export interface OpeningTimings {
  mode: OpeningMode;
  pinkAtMs: number;
  lettersStartMs: number;
  letterStepMs: number;
  fadeOutAtMs: number;
  totalMs: number;
}

export function getOpeningTimings(mode: OpeningMode): OpeningTimings {
  if (mode === 'reduced') {
    return {
      mode,
      pinkAtMs: 0,
      lettersStartMs: 0,
      letterStepMs: 0,
      fadeOutAtMs: 220,
      totalMs: 380,
    };
  }
  if (mode === 'short') {
    return {
      mode,
      pinkAtMs: 0,
      lettersStartMs: 80,
      letterStepMs: 95,
      fadeOutAtMs: 850,
      totalMs: 1150,
    };
  }
  // Full sequence: covers gather on white -> pink-white -> D, M, S, N, C drop -> settle -> open (< 4s)
  return {
    mode,
    pinkAtMs: 1250,
    lettersStartMs: 1450,
    letterStepMs: 230,
    fadeOutAtMs: 3150,
    totalMs: 3550,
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
