import { describe, expect, it } from 'vitest';
import { LETTER_DROP_ORDER, decideOpeningMode, getOpeningTimings } from './opening';

describe('opening animation (M12)', () => {
  it('drops letters in the exact order D, M, S, N, C', () => {
    expect([...LETTER_DROP_ORDER]).toEqual(['D', 'M', 'S', 'N', 'C']);
  });

  it('plays full sequence under 4s on first launch and short version afterwards', () => {
    expect(decideOpeningMode(false, false)).toBe('full');
    expect(decideOpeningMode(false, true)).toBe('short');
    expect(decideOpeningMode(true, false)).toBe('reduced');
    expect(decideOpeningMode(true, true)).toBe('reduced');

    const full = getOpeningTimings('full');
    const short = getOpeningTimings('short');
    const reduced = getOpeningTimings('reduced');

    expect(full.totalMs).toBeLessThan(4000);
    expect(full.totalMs).toBeGreaterThan(2500);
    expect(short.totalMs).toBeLessThan(1500);
    expect(reduced.totalMs).toBeLessThan(500);
  });
});
