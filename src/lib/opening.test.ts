import { describe, expect, it } from 'vitest';
import { LETTER_DROP_ORDER, decideOpeningMode, getOpeningTimings, layoutPoster } from './opening';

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

  it('fills a phone screen with C N / S M / D and a wide screen with C N S / M D', () => {
    const phone = layoutPoster(390, 844);
    expect(phone.map((l) => l.letter)).toEqual(['C', 'N', 'S', 'M', 'D']);
    const d = phone.find((l) => l.letter === 'D')!;
    expect(d.w).toBeGreaterThan(360); // D has the bottom row to itself
    expect(d.y + d.h).toBeGreaterThan(844); // bleeds off the bottom edge

    const desk = layoutPoster(1280, 800);
    const top = desk.filter((l) => l.y < 100).map((l) => l.letter);
    expect(top).toEqual(['C', 'N', 'S']);
    for (const l of desk) expect(l.h).toBeGreaterThan(350);
  });

  it('lands the last letter before the opening fades', () => {
    const full = getOpeningTimings('full');
    const lastLands = full.lettersStartMs + (LETTER_DROP_ORDER.length - 1) * full.letterStepMs + full.dropMs;
    expect(lastLands).toBeLessThan(full.fadeOutAtMs);
  });
});
