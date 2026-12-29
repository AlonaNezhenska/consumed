import { describe, expect, it } from 'vitest';
import { DECOR, GROUP_LABELS, THEMES, decorById, unlockState } from './catalog';
import { SHAPES, alive, glowOf, hueOf, levelAt, turnHue, type GlowStyle } from './glow';
import { SPRITES } from './sprites';
import {
  MAX_PER_SHELF, addOwnShelf, addPiece, applyOrder, current, moveInOrder, ownShelfOf, removeOwnShelf, defaultState, deleteLayout, makePiece, parseState, removePiece, saveLayoutAs, updatePiece,
} from './store';

describe('decoration catalogue', () => {
  it('has a good choice from the start, in every group, and nine themes', () => {
    const open = DECOR.filter((d) => unlockState(d, { finished: 0, byType: {}, month: 6 }).open);
    expect(open.length).toBeGreaterThan(50);
    for (const g of Object.keys(GROUP_LABELS)) {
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


describe('arranging the shelves', () => {
  const items = ['a', 'b', 'c', 'd'].map((id) => ({ id }));

  it('keeps your order, with new things first', () => {
    const s = defaultState();
    moveInOrder(s, 'genre:X', ['a', 'b', 'c'], 'a', 2);
    expect(current(s).order['genre:X']).toEqual(['b', 'c', 'a']);
    expect(applyOrder(items, current(s).order['genre:X']).map((i) => i.id)).toEqual(['d', 'b', 'c', 'a']);
  });

  it('puts things on your own shelves, and back on the first when a shelf goes', () => {
    const s = defaultState();
    const own = current(s).own;
    const shelf = addOwnShelf(s, 'Comfort reads')!;
    expect(ownShelfOf(own, 'a')).toBe('main');
    own.place['a'] = shelf.id;
    expect(ownShelfOf(own, 'a')).toBe(shelf.id);
    removeOwnShelf(s, shelf.id);
    expect(ownShelfOf(current(s).own, 'a')).toBe('main');
  });

  it('remembers which board a decoration is on, and old saves default to the top one', () => {
    const s = parseState(JSON.stringify({ active: 'x', layouts: { x: { shelves: { a: [{ kind: 'cat', row: 3 }, { kind: 'owl' }] } } } }));
    expect(s.layouts['x']!.shelves['a']!.map((p) => p.row)).toEqual([3, 0]);
    expect(s.layouts['x']!.own.shelves[0]!.name).toBe('My shelf');
  });
});

describe('light', () => {
  const styles = Object.keys(SHAPES) as GlowStyle[];

  it('finds a picture for every sprite, and keeps the pieces people already have', () => {
    for (const d of DECOR) {
      if (d.render === 'sprite') expect(SPRITES[d.sprite!], d.id).toBeDefined();
      if (d.render === 'glyph') expect(d.glyph, d.id).toBeTruthy();
    }
    for (const id of ['fairy-lights', 'garland', 'ivy', 'candle', 'lantern', 'lamp', 'cat', 'potion', 'moon', 'stack', 'box', 'frame', 'candy']) expect(decorById(id), id).toBeDefined();
  });

  it('gives each piece its own light, which can be changed and switched off', () => {
    const def = decorById('candle')!;
    expect(glowOf(decorById('cat'), {})).toBeNull();
    expect(glowOf(def, {})).toMatchObject({ style: 'candle', intensity: 1, animation: 'own', speed: 1 });
    expect(glowOf(def, { glowEnabled: false })).toBeNull();
    expect(glowOf(def, { glowColour: '#5fb0ff', glowRadius: 2 })).toMatchObject({ color: '#5fb0ff', radius: def.glow!.radius * 2 });
    expect(glowOf(decorById('fairy-lights'), { color: '#a8d8ff' })!.color).toBe('#a8d8ff');
  });

  it('never flashes or goes out, whatever the light', () => {
    for (const style of styles) for (const animation of ['own', 'pulse', 'flicker', 'twinkle', 'shift'] as const) {
      let before = levelAt({ style, animation, speed: 2 }, 0, 'seed').i;
      for (let t = 1 / 12; t < 40; t += 1 / 12) {
        const v = levelAt({ style, animation, speed: 2 }, t, 'seed');
        expect(v.i).toBeGreaterThan(0.55);
        expect(v.i).toBeLessThan(1.2);
        expect(v.r).toBeGreaterThan(0.8);
        expect(Math.abs(v.i - before), `${style} ${animation}`).toBeLessThan(0.3);
        before = v.i;
      }
    }
  });

  it('lets each kind of light live in its own way', () => {
    const at = (style: GlowStyle, k = 0) => Array.from({ length: 60 }, (_, t) => levelAt({ style, animation: 'own', speed: 1 }, t / 4, 'a', k).i);
    const swing = (v: number[]) => Math.max(...v) - Math.min(...v);
    expect(swing(at('lamp'))).toBe(0);
    expect(swing(at('neon'))).toBe(0);
    expect(swing(at('moon'))).toBeLessThan(0.05);
    expect(swing(at('candle'))).toBeGreaterThan(swing(at('lantern')));
    // Fairy lights: every bulb on its own, and some hold still.
    const bulbs = Array.from({ length: 11 }, (_, k) => at('fairy', k));
    expect(new Set(bulbs.map((b) => b.join())).size).toBe(11);
    expect(bulbs.some((b) => swing(b) === 0)).toBe(true);
    expect(bulbs.some((b) => swing(b) > 0.1)).toBe(true);
    // The same light has the same character next time.
    expect(at('candle')).toEqual(at('candle'));
    expect(alive(glowOf(decorById('lamp'), {})!)).toBe(false);
    expect(alive(glowOf(decorById('candle'), { glowAnimation: 'steady' })!)).toBe(false);
  });

  it('lights a candle upwards and a mushroom downwards', () => {
    expect(SHAPES.candle.dy).toBeLessThan(0);
    expect(SHAPES.mushroom.dy).toBeGreaterThan(0);
  });

  it('turns colours round the wheel', () => {
    expect(turnHue('#ff0000', 120)).toBe('#00ff00');
    expect(turnHue('#a85cff', 0)).toBe('#a85cff');
    expect(hueOf('#0000ff')).toBe(240);
  });

  it('keeps the light settings through saving, and repairs bad ones', () => {
    const s = defaultState();
    const p = makePiece('crystals')!;
    addPiece(s, 'a', p);
    updatePiece(s, 'a', p.uid, { glowIntensity: 0.6, glowRadius: 1.4, glowSpeed: 0.5, glowAnimation: 'shift', glowColour: '#5fb0ff', x: 30, scale: 2 });
    s.room = 'night';
    const back = parseState(JSON.stringify(s));
    expect(back.room).toBe('night');
    expect(back.layouts['My shelves']!.shelves['a']![0]).toMatchObject({ glowIntensity: 0.6, glowRadius: 1.4, glowSpeed: 0.5, glowAnimation: 'shift', glowColour: '#5fb0ff', x: 30, scale: 2 });
    updatePiece(s, 'a', p.uid, { glowColour: undefined, glowAnimation: 'own', glowIntensity: 99, glowSpeed: Number.NaN });
    const now = current(s).shelves['a']![0]!;
    expect(now.glowColour).toBeUndefined();
    expect(now.glowAnimation).toBeUndefined();
    expect(now.glowIntensity).toBe(1.6);
    expect(now.glowSpeed).toBeUndefined();
    const odd = parseState(JSON.stringify({ active: 'x', layouts: { x: { shelves: { a: [{ kind: 'candle', glowColour: 'url(evil)', glowAnimation: 'strobe', glowEnabled: 'no' }, { kind: 'cat', glowIntensity: 1 }] } } } }));
    for (const q of odd.layouts['x']!.shelves['a']!) expect(Object.keys(q).filter((k) => k.startsWith('glow'))).toEqual([]);
  });
});
