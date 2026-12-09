import { describe, expect, it } from 'vitest';
import { DECOR, THEMES, decorById, unlockState } from './catalog';
import {
  MAX_PER_SHELF, addPiece, current, defaultState, deleteLayout, makePiece, parseState, removePiece, saveLayoutAs, updatePiece,
} from './store';

describe('decoration catalogue', () => {
  it('has a good choice from the start, in every group, and nine themes', () => {
    const open = DECOR.filter((d) => unlockState(d, { finished: 0, byType: {}, month: 6 }).open);
    expect(open.length).toBeGreaterThan(50);
    for (const g of ['cozy', 'collectibles', 'personal', 'accessories']) {
      expect(open.some((d) => d.group === g)).toBe(true);
    }
    expect(THEMES).toHaveLength(9);
    expect(new Set(DECOR.map((d) => d.id)).size).toBe(DECOR.length);
  });

  it('unlocks milestone, category and seasonal pieces', () => {
    const p = { finished: 9, byType: { movie: 4 }, month: 7 };
    expect(unlockState(decorById('trophy')!, p).open).toBe(false);
    expect(unlockState(decorById('trophy')!, { ...p, finished: 10 }).open).toBe(true);
    expect(unlockState(decorById('clapper')!, p).open).toBe(false);
    expect(unlockState(decorById('clapper')!, { ...p, byType: { movie: 5 } }).open).toBe(true);
    expect(unlockState(decorById('pumpkin')!, p).open).toBe(false);
    expect(unlockState(decorById('pumpkin')!, { ...p, month: 10 }).open).toBe(true);
  });
});

describe('placing decorations', () => {
  it('adds, moves, resizes, rotates, layers and removes a piece on one shelf only', () => {
    const s = defaultState();
    const lamp = makePiece('candle', { x: 20, y: 90 })!;
    expect(addPiece(s, 'genre:Fantasy', lamp)).toBe(true);
    updatePiece(s, 'genre:Fantasy', lamp.uid, { x: 300, scale: 9, rot: 45, layer: 'back' });
    const placed = current(s).shelves['genre:Fantasy']![0]!;
    expect(placed).toMatchObject({ x: 100, scale: 3, rot: 45, layer: 'back' });
    expect(current(s).shelves['genre:Classics']).toBeUndefined();
    removePiece(s, 'genre:Fantasy', lamp.uid);
    expect(current(s).shelves['genre:Fantasy']).toBeUndefined();
  });

  it('keeps colour and words for the pieces that take them', () => {
    const note = makePiece('note')!;
    expect(note.text).toBe('read again');
    expect(note.color).toBe('#fff4a8');
    expect(makePiece('nope')).toBeNull();
  });

  it('stops at a sensible number per shelf', () => {
    const s = defaultState();
    for (let i = 0; i < MAX_PER_SHELF; i++) addPiece(s, 'a', makePiece('star')!);
    expect(addPiece(s, 'a', makePiece('star')!)).toBe(false);
  });

  it('saves layouts under names and switches between them', () => {
    const s = defaultState();
    addPiece(s, 'a', makePiece('cat')!);
    expect(saveLayoutAs(s, 'Christmas')).toBe('Christmas');
    addPiece(s, 'a', makePiece('tree')!);
    expect(s.layouts['My shelves']!.shelves['a']).toHaveLength(1);
    expect(s.layouts['Christmas']!.shelves['a']).toHaveLength(2);
    deleteLayout(s, 'Christmas');
    expect(s.active).toBe('My shelves');
  });
});

describe('saved data is not trusted', () => {
  it('drops unknown pieces, odd photos and bad values', () => {
    const s = parseState(JSON.stringify({
      active: 'x',
      motion: false,
      layouts: {
        x: {
          theme: 'academia',
          shelfThemes: { a: 'forest', b: 'evil' },
          shelves: {
            a: [
              { kind: 'cat', x: 'left', y: 50, scale: 100, rot: 0, layer: 'back', color: 'red', photo: 'javascript:alert(1)' },
              { kind: 'not-a-thing' },
              null,
            ],
          },
        },
      },
    }));
    expect(s.motion).toBe(false);
    const l = s.layouts['x']!;
    expect(l.theme).toBe('academia');
    expect(l.shelfThemes).toEqual({ a: 'forest' });
    expect(l.shelves['a']).toHaveLength(1);
    const cat = l.shelves['a']![0]!;
    expect(cat).toMatchObject({ kind: 'cat', x: 50, scale: 3, layer: 'back' });
    expect(cat.color).toBeUndefined();
    expect(cat.photo).toBeUndefined();
    expect(parseState('{not json')).toEqual(defaultState());
  });
});
