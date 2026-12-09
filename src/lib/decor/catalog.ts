/**
 * Shelf decorations: what you can put on a shelf, the themes that inspire them,
 * and the few that unlock as your collection grows. Most are there from the start.
 */

export type DecorGroup = 'cozy' | 'collectibles' | 'personal' | 'accessories';

/** How a decoration is drawn. Most are a single glyph; a few are drawn shapes. */
export type DecorRender =
  | 'glyph'
  | 'lights'
  | 'garland'
  | 'ivy'
  | 'polaroid'
  | 'frame'
  | 'note'
  | 'sign'
  | 'postcard'
  | 'bookends'
  | 'stack'
  | 'box';

/** A gentle movement, only when moving details are on. */
export type DecorMotion = 'glow' | 'flicker' | 'sway' | 'twinkle';

export type ThemeId =
  | 'autumn'
  | 'forest'
  | 'bookstore'
  | 'academia'
  | 'cottage'
  | 'retro'
  | 'christmas'
  | 'minimal'
  | 'fantasy';

export interface Unlock {
  /** Finished items needed. */
  finished?: number;
  /** Finished items of one type needed, e.g. films. */
  ofType?: { type: string; count: number; label: string };
  /** Months (1–12) when a seasonal piece is offered. */
  months?: number[];
}

export interface DecorDef {
  id: string;
  name: string;
  group: DecorGroup;
  render: DecorRender;
  glyph?: string;
  motion?: DecorMotion;
  /** Colour variations; the first is the default. */
  colors?: string[];
  /** Spans part of the shelf (lights, garlands, vines) rather than standing on it. */
  wide?: boolean;
  /** Hangs from the top of the shelf rather than standing on the board. */
  hangs?: boolean;
  /** Takes a photo of yours. */
  photo?: boolean;
  /** Takes a few words of yours. */
  text?: string;
  themes: ThemeId[];
  unlock?: Unlock;
}

const warm = ['#ffcf7a', '#ffe8b0', '#ff9f6b', '#f7a8d8', '#a8d8ff', '#b8f2a8'];
const wood = ['#8a5a36', '#5b3a22', '#c8a27a', '#2f2a26', '#b33a3a', '#4a6b3a'];
const paper = ['#fffaf0', '#f8e7c9', '#fde2e4', '#e3f0e1', '#e6e9f5'];

export const DECOR: readonly DecorDef[] = [
  // ---------- Cozy ----------
  { id: 'fairy-lights', name: 'Fairy lights', group: 'cozy', render: 'lights', wide: true, hangs: true, motion: 'twinkle', colors: warm, themes: ['autumn', 'cottage', 'christmas', 'forest'] },
  { id: 'garland', name: 'Garland', group: 'cozy', render: 'garland', wide: true, hangs: true, colors: ['#c0392b', '#d4a017', '#6b8e23', '#e48aa8', '#8e6bbf'], themes: ['autumn', 'christmas', 'cottage'] },
  { id: 'ivy', name: 'Hanging ivy', group: 'cozy', render: 'ivy', wide: true, hangs: true, motion: 'sway', colors: ['#4f7a3a', '#6b9a4a', '#3c5e2e'], themes: ['forest', 'cottage', 'academia'] },
  { id: 'candle', name: 'Candle', group: 'cozy', render: 'glyph', glyph: '🕯️', motion: 'flicker', themes: ['autumn', 'academia', 'christmas', 'bookstore'] },
  { id: 'lantern', name: 'Lantern', group: 'cozy', render: 'glyph', glyph: '🏮', motion: 'glow', themes: ['autumn', 'fantasy', 'forest'] },
  { id: 'lamp', name: 'Little lamp', group: 'cozy', render: 'glyph', glyph: '🛋️', motion: 'glow', themes: ['bookstore', 'retro'] },
  { id: 'desk-lamp', name: 'Reading light', group: 'cozy', render: 'glyph', glyph: '💡', motion: 'glow', themes: ['academia', 'minimal', 'retro'] },
  { id: 'plant', name: 'Potted plant', group: 'cozy', render: 'glyph', glyph: '🪴', motion: 'sway', themes: ['cottage', 'minimal', 'bookstore'] },
  { id: 'succulent', name: 'Succulent', group: 'cozy', render: 'glyph', glyph: '🌵', themes: ['minimal', 'retro'] },
  { id: 'flowers', name: 'Flowers', group: 'cozy', render: 'glyph', glyph: '💐', motion: 'sway', themes: ['cottage'] },
  { id: 'tulip', name: 'Tulip', group: 'cozy', render: 'glyph', glyph: '🌷', motion: 'sway', themes: ['cottage', 'minimal'] },
  { id: 'sunflower', name: 'Sunflower', group: 'cozy', render: 'glyph', glyph: '🌻', motion: 'sway', themes: ['autumn', 'cottage'] },
  { id: 'herbs', name: 'Sprig', group: 'cozy', render: 'glyph', glyph: '🌿', motion: 'sway', themes: ['forest', 'cottage'] },
  { id: 'mushroom', name: 'Tiny mushroom', group: 'cozy', render: 'glyph', glyph: '🍄', themes: ['forest', 'fantasy', 'cottage'] },
  { id: 'leaf', name: 'Autumn leaf', group: 'cozy', render: 'glyph', glyph: '🍁', themes: ['autumn'] },
  { id: 'acorn', name: 'Acorn', group: 'cozy', render: 'glyph', glyph: '🌰', themes: ['autumn', 'forest'] },
  { id: 'tea', name: 'Cup of tea', group: 'cozy', render: 'glyph', glyph: '🍵', themes: ['academia', 'cottage', 'bookstore'] },
  { id: 'pumpkin', name: 'Pumpkin', group: 'cozy', render: 'glyph', glyph: '🎃', motion: 'glow', themes: ['autumn'], unlock: { months: [9, 10, 11] } },
  { id: 'tree', name: 'Little tree', group: 'cozy', render: 'glyph', glyph: '🎄', motion: 'twinkle', themes: ['christmas'], unlock: { months: [11, 12, 1] } },
  { id: 'snowman', name: 'Snowman', group: 'cozy', render: 'glyph', glyph: '☃️', themes: ['christmas'], unlock: { months: [11, 12, 1, 2] } },
  { id: 'blossom', name: 'Cherry blossom', group: 'cozy', render: 'glyph', glyph: '🌸', motion: 'sway', themes: ['cottage'], unlock: { months: [3, 4, 5] } },

  // ---------- Collectibles ----------
  { id: 'cat', name: 'Cat', group: 'collectibles', render: 'glyph', glyph: '🐈', themes: ['bookstore', 'cottage', 'academia'] },
  { id: 'black-cat', name: 'Black cat', group: 'collectibles', render: 'glyph', glyph: '🐈‍⬛', themes: ['academia', 'fantasy', 'autumn'] },
  { id: 'fox', name: 'Fox', group: 'collectibles', render: 'glyph', glyph: '🦊', themes: ['forest', 'autumn'] },
  { id: 'owl', name: 'Owl', group: 'collectibles', render: 'glyph', glyph: '🦉', themes: ['academia', 'forest', 'fantasy'] },
  { id: 'frog', name: 'Frog', group: 'collectibles', render: 'glyph', glyph: '🐸', themes: ['forest', 'cottage'] },
  { id: 'snail', name: 'Snail', group: 'collectibles', render: 'glyph', glyph: '🐌', themes: ['forest', 'cottage'] },
  { id: 'bunny', name: 'Bunny', group: 'collectibles', render: 'glyph', glyph: '🐇', themes: ['cottage'] },
  { id: 'bear', name: 'Teddy bear', group: 'collectibles', render: 'glyph', glyph: '🧸', themes: ['cottage', 'retro'] },
  { id: 'ghost', name: 'Little ghost', group: 'collectibles', render: 'glyph', glyph: '👻', themes: ['autumn', 'fantasy'] },
  { id: 'unicorn', name: 'Unicorn', group: 'collectibles', render: 'glyph', glyph: '🦄', themes: ['fantasy'] },
  { id: 'wizard', name: 'Wizard', group: 'collectibles', render: 'glyph', glyph: '🧙', themes: ['fantasy', 'academia'] },
  { id: 'fairy', name: 'Fairy', group: 'collectibles', render: 'glyph', glyph: '🧚', motion: 'glow', themes: ['fantasy', 'forest'] },
  { id: 'robot', name: 'Robot', group: 'collectibles', render: 'glyph', glyph: '🤖', themes: ['retro', 'minimal'] },
  { id: 'alien', name: 'Alien', group: 'collectibles', render: 'glyph', glyph: '👾', themes: ['retro'] },
  { id: 'crystal', name: 'Crystal ball', group: 'collectibles', render: 'glyph', glyph: '🔮', motion: 'glow', themes: ['fantasy', 'academia'] },
  { id: 'potion', name: 'Potion', group: 'collectibles', render: 'glyph', glyph: '🧪', motion: 'glow', themes: ['fantasy'] },
  { id: 'key', name: 'Old key', group: 'collectibles', render: 'glyph', glyph: '🗝️', themes: ['academia', 'bookstore', 'fantasy'] },
  { id: 'castle', name: 'Tiny castle', group: 'collectibles', render: 'glyph', glyph: '🏰', themes: ['fantasy'] },
  { id: 'statue', name: 'Bust', group: 'collectibles', render: 'glyph', glyph: '🗿', themes: ['academia', 'minimal'] },
  { id: 'vase', name: 'Amphora', group: 'collectibles', render: 'glyph', glyph: '🏺', themes: ['academia', 'bookstore'] },
  { id: 'globe', name: 'Globe', group: 'collectibles', render: 'glyph', glyph: '🌍', themes: ['academia', 'bookstore'] },
  { id: 'skull', name: 'Skull', group: 'collectibles', render: 'glyph', glyph: '💀', themes: ['academia', 'autumn'] },
  { id: 'quill', name: 'Quill', group: 'collectibles', render: 'glyph', glyph: '🪶', themes: ['academia', 'bookstore'] },
  { id: 'clapper', name: 'Film clapper', group: 'collectibles', render: 'glyph', glyph: '🎬', themes: ['retro'], unlock: { ofType: { type: 'movie', count: 5, label: 'films' } } },
  { id: 'popcorn', name: 'Popcorn', group: 'collectibles', render: 'glyph', glyph: '🍿', themes: ['retro'] },
  { id: 'controller', name: 'Game controller', group: 'collectibles', render: 'glyph', glyph: '🎮', themes: ['retro'], unlock: { ofType: { type: 'game', count: 3, label: 'games' } } },
  { id: 'headphones', name: 'Headphones', group: 'collectibles', render: 'glyph', glyph: '🎧', themes: ['retro', 'minimal'], unlock: { ofType: { type: 'podcast', count: 3, label: 'podcasts' } } },
  { id: 'scroll', name: 'Ancient scroll', group: 'collectibles', render: 'glyph', glyph: '📜', themes: ['fantasy', 'academia'], unlock: { ofType: { type: 'book', count: 20, label: 'books' } } },
  { id: 'trophy', name: 'Trophy', group: 'collectibles', render: 'glyph', glyph: '🏆', motion: 'glow', themes: ['retro'], unlock: { finished: 10 } },
  { id: 'dragon', name: 'Dragon', group: 'collectibles', render: 'glyph', glyph: '🐉', themes: ['fantasy'], unlock: { finished: 25 } },
  { id: 'crown', name: 'Crown', group: 'collectibles', render: 'glyph', glyph: '👑', motion: 'glow', themes: ['fantasy'], unlock: { finished: 50 } },
  { id: 'gem', name: 'Rare gem', group: 'collectibles', render: 'glyph', glyph: '💎', motion: 'twinkle', themes: ['fantasy', 'minimal'], unlock: { finished: 100 } },

  // ---------- Personal ----------
  { id: 'polaroid', name: 'Polaroid', group: 'personal', render: 'polaroid', photo: true, text: 'a good day', themes: ['cottage', 'retro', 'minimal'] },
  { id: 'frame', name: 'Framed photo', group: 'personal', render: 'frame', photo: true, colors: ['#b08d57', '#2f2a26', '#fffaf0', '#8a5a36', '#c0392b'], themes: ['bookstore', 'academia', 'cottage'] },
  { id: 'postcard', name: 'Postcard', group: 'personal', render: 'postcard', photo: true, text: 'wish you were here', themes: ['bookstore', 'retro', 'cottage'] },
  { id: 'note', name: 'Handwritten note', group: 'personal', render: 'note', text: 'read again', colors: ['#fff4a8', '#ffd6e0', '#cdeffd', '#d8f5c4', '#fffaf0'], themes: ['minimal', 'cottage', 'academia'] },
  { id: 'sign', name: 'Little sign', group: 'personal', render: 'sign', text: 'comfort shelf', colors: wood, themes: ['bookstore', 'cottage', 'autumn'] },
  { id: 'heart', name: 'Heart sticker', group: 'personal', render: 'glyph', glyph: '💖', themes: ['cottage', 'retro'] },
  { id: 'star', name: 'Star sticker', group: 'personal', render: 'glyph', glyph: '⭐', motion: 'twinkle', themes: ['retro', 'fantasy'] },
  { id: 'sparkles', name: 'Sparkles', group: 'personal', render: 'glyph', glyph: '✨', motion: 'twinkle', themes: ['fantasy', 'christmas'] },
  { id: 'moon', name: 'Moon', group: 'personal', render: 'glyph', glyph: '🌙', motion: 'glow', themes: ['fantasy', 'academia'] },
  { id: 'shell', name: 'Seashell', group: 'personal', render: 'glyph', glyph: '🐚', themes: ['cottage', 'minimal'] },
  { id: 'ticket', name: 'Old ticket', group: 'personal', render: 'glyph', glyph: '🎟️', themes: ['retro', 'bookstore'] },
  { id: 'letter', name: 'Sealed letter', group: 'personal', render: 'glyph', glyph: '💌', themes: ['academia', 'cottage'] },
  { id: 'camera', name: 'Old camera', group: 'personal', render: 'glyph', glyph: '📷', themes: ['retro'] },

  // ---------- Accessories ----------
  { id: 'bookends', name: 'Bookends', group: 'accessories', render: 'bookends', colors: ['#b08d57', '#2f2a26', '#8a5a36', '#556b2f', '#7a1f2b'], themes: ['bookstore', 'academia', 'minimal'] },
  { id: 'stack', name: 'Stack of books', group: 'accessories', render: 'stack', colors: ['#7a1f2b', '#556b2f', '#5b3a22', '#2f4a6b', '#b08d57'], themes: ['bookstore', 'academia'] },
  { id: 'box', name: 'Storage box', group: 'accessories', render: 'box', colors: ['#c8a27a', '#e6d3b3', '#7a1f2b', '#556b2f', '#2f2a26'], themes: ['minimal', 'cottage'] },
  { id: 'basket', name: 'Basket', group: 'accessories', render: 'glyph', glyph: '🧺', themes: ['cottage', 'autumn'] },
  { id: 'clock', name: 'Vintage clock', group: 'accessories', render: 'glyph', glyph: '🕰️', themes: ['academia', 'bookstore'] },
  { id: 'alarm', name: 'Alarm clock', group: 'accessories', render: 'glyph', glyph: '⏰', themes: ['retro'] },
  { id: 'hourglass', name: 'Hourglass', group: 'accessories', render: 'glyph', glyph: '⏳', themes: ['academia', 'fantasy'] },
  { id: 'radio', name: 'Radio', group: 'accessories', render: 'glyph', glyph: '📻', themes: ['retro'] },
  { id: 'tv', name: 'Tiny TV', group: 'accessories', render: 'glyph', glyph: '📺', themes: ['retro'] },
  { id: 'typewriter', name: 'Typewriter', group: 'accessories', render: 'glyph', glyph: '⌨️', themes: ['academia', 'minimal'] },
  { id: 'magnifier', name: 'Magnifying glass', group: 'accessories', render: 'glyph', glyph: '🔍', themes: ['academia', 'bookstore'] },
  { id: 'candy', name: 'Jar of sweets', group: 'accessories', render: 'glyph', glyph: '🍬', themes: ['retro', 'christmas'] },
] as const;

export const GROUP_LABELS: Record<DecorGroup, string> = {
  cozy: 'Cozy',
  collectibles: 'Figurines',
  personal: 'Personal',
  accessories: 'Shelf things',
};

export interface Theme {
  id: ThemeId;
  name: string;
  /** Shelf board and back wall. */
  wood: string;
  woodDark: string;
  wall: string;
  ink: string;
  /** Warm light falling on the shelf. */
  light: string;
}

export const THEMES: readonly Theme[] = [
  { id: 'autumn', name: 'Cozy autumn library', wood: '#8a5a36', woodDark: '#5b3a22', wall: '#f3e3cf', ink: '#3b2618', light: 'rgb(255 190 110 / 0.28)' },
  { id: 'forest', name: 'Magical forest', wood: '#6b5a3a', woodDark: '#3f3522', wall: '#dfe8d4', ink: '#22301c', light: 'rgb(190 255 170 / 0.22)' },
  { id: 'bookstore', name: 'Vintage bookstore', wood: '#7a4e2d', woodDark: '#4e301a', wall: '#efe4d0', ink: '#3a2616', light: 'rgb(255 214 150 / 0.24)' },
  { id: 'academia', name: 'Dark academia', wood: '#3e2a1e', woodDark: '#22160f', wall: '#2b2522', ink: '#eadcc6', light: 'rgb(255 180 90 / 0.18)' },
  { id: 'cottage', name: 'Cottagecore', wood: '#c8a27a', woodDark: '#9a7652', wall: '#fbf1ea', ink: '#4a3326', light: 'rgb(255 220 200 / 0.26)' },
  { id: 'retro', name: 'Retro media room', wood: '#a0522d', woodDark: '#6b3419', wall: '#f6e2b8', ink: '#3a1f12', light: 'rgb(255 140 90 / 0.2)' },
  { id: 'christmas', name: 'Christmas library', wood: '#6b3a26', woodDark: '#41210f', wall: '#efe0d6', ink: '#3b1d12', light: 'rgb(255 120 90 / 0.22)' },
  { id: 'minimal', name: 'Minimalist archive', wood: '#d9d3ca', woodDark: '#b4ada3', wall: '#f7f6f3', ink: '#2b2b2b', light: 'rgb(255 255 255 / 0)' },
  { id: 'fantasy', name: 'Fantasy collection', wood: '#4b3a5e', woodDark: '#2d2140', wall: '#e9e1f3', ink: '#2a1f3a', light: 'rgb(200 160 255 / 0.24)' },
] as const;

export function themeById(id: string | undefined): Theme {
  return THEMES.find((t) => t.id === id) ?? THEMES[2]!;
}

export function decorById(id: string): DecorDef | undefined {
  return DECOR.find((d) => d.id === id);
}

export interface Progress {
  finished: number;
  byType: Record<string, number>;
  /** 1–12 */
  month: number;
}

/** Whether a piece can be used now, and if not, what unlocks it. */
export function unlockState(def: DecorDef, p: Progress): { open: true } | { open: false; hint: string } {
  const u = def.unlock;
  if (!u) return { open: true };
  if (u.finished !== undefined && p.finished < u.finished) {
    return { open: false, hint: `Finish ${u.finished} things to unlock (${p.finished} so far).` };
  }
  if (u.ofType && (p.byType[u.ofType.type] ?? 0) < u.ofType.count) {
    return { open: false, hint: `Finish ${u.ofType.count} ${u.ofType.label} to unlock.` };
  }
  if (u.months && !u.months.includes(p.month)) {
    return { open: false, hint: 'A seasonal piece: it comes back in its season.' };
  }
  return { open: true };
}
