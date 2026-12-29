import { describe, expect, it } from 'vitest';
import { addressCanChange, safetyOf, type SafetyInput } from './safety';

const base: SafetyInput = { available: true, ready: true, signedIn: false, count: 5, failing: false, snoozedUntil: 0 };

describe('saying when the library is not saved online', () => {
  it('speaks up when it is only in this browser, and can be put off', () => {
    expect(safetyOf(base, 10)).toBe('only-here');
    expect(safetyOf({ ...base, snoozedUntil: 20 }, 10)).toBeNull();
    expect(safetyOf({ ...base, count: 0 }, 10)).toBe('empty');
  });

  it('always says when syncing fails, and is quiet when all is well', () => {
    expect(safetyOf({ ...base, signedIn: true, failing: true, snoozedUntil: 20 }, 10)).toBe('failing');
    expect(safetyOf({ ...base, signedIn: true }, 10)).toBeNull();
  });

  it('waits until it knows, and stays away without accounts', () => {
    expect(safetyOf({ ...base, ready: false })).toBeNull();
    expect(safetyOf({ ...base, count: null })).toBeNull();
    expect(safetyOf({ ...base, available: false })).toBeNull();
  });

  it('knows addresses that change with the Wi-Fi', () => {
    for (const h of ['192.0.2.15', 'laptop.local', '[fe80::1]']) expect(addressCanChange(h)).toBe(true);
    for (const h of ['localhost', '127.0.0.1', '[::1]', 'consumed.example.com']) expect(addressCanChange(h)).toBe(false);
  });
});
