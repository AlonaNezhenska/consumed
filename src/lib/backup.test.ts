import { describe, expect, it } from 'vitest';
import { shouldRemind, snoozeMonth } from './backup';

const DAY = 86_400_000;
const NOW = 100 * DAY;

describe('backup reminder', () => {
  it('waits a month after the first item, then after each backup', () => {
    expect(shouldRemind({}, 0, undefined, NOW)).toBe(false);
    expect(shouldRemind({}, 3, NOW - 10 * DAY, NOW)).toBe(false);
    expect(shouldRemind({}, 3, NOW - 31 * DAY, NOW)).toBe(true);
    expect(shouldRemind({ lastBackup: NOW - 5 * DAY }, 3, NOW - 90 * DAY, NOW)).toBe(false);
    expect(shouldRemind({ lastBackup: NOW - 40 * DAY }, 3, NOW - 90 * DAY, NOW)).toBe(true);
  });

  it('respects snooze and off', () => {
    expect(shouldRemind({ snoozedUntil: snoozeMonth(NOW) }, 3, 0, NOW)).toBe(false);
    expect(shouldRemind({ snoozedUntil: NOW - 1 }, 3, 0, NOW)).toBe(true);
    expect(shouldRemind({ off: true }, 3, 0, NOW)).toBe(false);
  });
});
