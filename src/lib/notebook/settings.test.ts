import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanShared, mergeShared, sameShared, takeShared } from '../shared';
import { changeSettings, lastTextStyle, readSettings, rememberTextStyle, settingsOf } from './settings';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

beforeEach(() => {
  const m = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    key: (i: number) => [...m.keys()][i] ?? null,
    get length() { return m.size; },
  });
});

describe('notebook settings', () => {
  it('belong to one notebook each', () => {
    changeSettings(A, { cover: 'navy', layout: 'two', paper: 'grid', bg: '#ffffff' });
    expect(settingsOf(A)).toMatchObject({ cover: 'navy', layout: 'two', paper: 'grid', bg: '#ffffff' });
    expect(settingsOf(B).cover).toBe('red');
    expect(settingsOf(B).layout).toBeUndefined(); // not chosen: depends on the pages and the screen
    changeSettings(A, { paper: undefined });
    expect(settingsOf(A).paper).toBeUndefined();
  });

  it('keep the cover and layout chosen before', () => {
    localStorage.setItem('consumed:notebook-color', 'plum');
    localStorage.setItem(`consumed:notebook-layout:${A}`, 'two');
    expect(settingsOf(A)).toMatchObject({ cover: 'plum', layout: 'two' });
    changeSettings(B, { cover: 'tan' });
    expect(settingsOf(A)).toMatchObject({ cover: 'plum', layout: 'two' });
  });

  it('travel in backups and sync, newest first per notebook, whatever else is newer', () => {
    changeSettings(A, { cover: 'navy' }, 100);
    changeSettings(B, { cover: 'tan' }, 100);
    const from = cleanShared({ at: 1, genres: [], universeNames: {}, notebooks: { [A]: { at: 50, cover: 'pink' }, [B]: { at: 200, cover: '#123456' }, nope: { at: 1, cover: 'red' }, [`${A}x`]: 3 } })!;
    expect(Object.keys(from.notebooks!)).toEqual([A, B]);
    const next = takeShared(from);
    expect(readSettings()[A]!.cover).toBe('navy');
    expect(readSettings()[B]!.cover).toBe('#123456');
    expect(sameShared(next, from)).toBe(false);
    expect(mergeShared(from, next).notebooks).toEqual(next.notebooks);
  });

  it('drop anything odd', () => {
    expect(cleanShared({ notebooks: { [A]: { at: 'x', cover: 'url(evil)', layout: 'five', paper: 'x', bg: 'red' } } })).toBeUndefined();
  });

  it('remember the last text style, checked', () => {
    rememberTextStyle({ font: 'serif', size: 3, pen: '#aabbcc', align: 'center' });
    expect(lastTextStyle()).toEqual({ font: 'serif', size: 3, pen: '#aabbcc', align: 'center' });
    localStorage.setItem('consumed:notebook-text', '{"font":"x","size":99,"pen":"javascript"}');
    expect(lastTextStyle()).toEqual({});
  });
});
