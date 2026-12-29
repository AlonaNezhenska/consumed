/**
 * Shelf decorations: what you can put on a shelf, the themes that inspire them,
 * and the few that unlock as your collection grows. Most are there from the start.
 */

import type { GlowDef } from './glow';
import { BULBS, bulbAt } from './pixels';
import type { SpriteId } from './sprites';

export type DecorGroup = 'lighting' | 'fantasy' | 'nature' | 'collectibles' | 'personal' | 'furniture' | 'companions' | 'seasonal';

/**
 * How a decoration is drawn. Most are a sprite from the sheet; a glyph becomes a
 * small pixel picture on the device; a few are drawn so you can choose their colour.
 */
export type DecorRender =
  | 'sprite'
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
  sprite?: SpriteId;
  /** Height in em. Left out, a sprite has its natural size beside the others. */
  h?: number;
  /** The light it gives. */
  glow?: GlowDef;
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

/** A new collection is a few lines here (and its sprites on the sheet): nothing else needs to change. */
export const DECOR: readonly DecorDef[] = [
  // ---------- Lights ----------
  { id: 'fairy-lights', name: 'Fairy lights', group: 'lighting', render: 'lights', wide: true, hangs: true, motion: 'twinkle', colors: warm, glow: { style: 'fairy', color: '#ffcf7a', radius: 1.5, at: Array.from({ length: BULBS }, (_, i) => bulbAt(i)), recolor: true }, themes: ['autumn', 'cottage', 'christmas', 'forest'] },
  { id: 'candle', name: 'Candle', group: 'lighting', render: 'sprite', sprite: 'candle', h: 1.5, glow: { style: 'candle', color: '#ffb45a', radius: 2.6, at: [[0.48, 0.1]] }, themes: ['autumn', 'academia', 'christmas', 'bookstore'] },
  { id: 'lantern', name: 'Lantern', group: 'lighting', render: 'sprite', sprite: 'lantern', h: 1.7, glow: { style: 'lantern', color: '#ffb04a', radius: 3, at: [[0.5, 0.62]] }, themes: ['autumn', 'fantasy', 'forest'] },
  { id: 'lamp', name: 'Little lamp', group: 'lighting', render: 'sprite', sprite: 'table-lamp', h: 1.5, glow: { style: 'lamp', color: '#ffd28a', radius: 2.8, at: [[0.5, 0.25]] }, themes: ['bookstore', 'retro'] },
  { id: 'desk-lamp', name: 'Reading light', group: 'lighting', render: 'sprite', sprite: 'desk-lamp', h: 1.5, glow: { style: 'lamp', color: '#ffe2a0', radius: 2.3, at: [[0.16, 0.5]] }, themes: ['academia', 'minimal', 'retro'] },
  { id: 'star', name: 'Star sticker', group: 'lighting', render: 'glyph', glyph: '⭐', motion: 'twinkle', themes: ['retro', 'fantasy'] },
  { id: 'sparkles', name: 'Sparkles', group: 'lighting', render: 'glyph', glyph: '✨', motion: 'twinkle', themes: ['fantasy', 'christmas'] },
  { id: 'moon', name: 'Moon', group: 'lighting', render: 'sprite', sprite: 'moon-lamp', h: 1.7, glow: { style: 'moon', color: '#ffd98a', radius: 3.6, at: [[0.36, 0.42]] }, themes: ['fantasy', 'academia'] },
  { id: 'candlestick', name: 'Candlestick', group: 'lighting', render: 'sprite', sprite: 'candlestick', glow: { style: 'candle', color: '#ffb45a', radius: 2.7, at: [[0.5, 0.12]] }, themes: ['academia', 'bookstore'] },
  { id: 'candle-holder', name: 'Candle in a dish', group: 'lighting', render: 'sprite', sprite: 'candle-holder', glow: { style: 'candle', color: '#ffb45a', radius: 2.3, at: [[0.5, 0.17]] }, themes: ['academia', 'autumn'] },
  { id: 'chamberstick', name: 'Chamberstick', group: 'lighting', render: 'sprite', sprite: 'chamberstick', glow: { style: 'candle', color: '#ffb45a', radius: 2.4, at: [[0.5, 0.15]] }, themes: ['academia', 'bookstore'] },
  { id: 'tealight', name: 'Tea light', group: 'lighting', render: 'sprite', sprite: 'tealight', glow: { style: 'candle', color: '#ffb45a', radius: 1.7, at: [[0.5, 0.3]] }, themes: ['cottage', 'christmas'] },
  { id: 'star-lamp', name: 'Star lamp', group: 'lighting', render: 'sprite', sprite: 'star-lamp', glow: { style: 'moon', color: '#ffc25e', radius: 3, at: [[0.5, 0.42]] }, themes: ['cottage', 'fantasy', 'minimal'] },
  { id: 'mushroom-lamp', name: 'Mushroom lamp', group: 'lighting', render: 'sprite', sprite: 'mushroom-lamp', glow: { style: 'mushroom', color: '#ff9a66', radius: 2.9, at: [[0.5, 0.32]] }, themes: ['forest', 'fantasy', 'cottage'] },
  { id: 'crystals', name: 'Crystal lamp', group: 'lighting', render: 'sprite', sprite: 'crystals', glow: { style: 'crystal', color: '#a85cff', radius: 2.7, at: [[0.5, 0.5]], recolor: true }, themes: ['fantasy', 'academia'] },
  { id: 'crystal-blue', name: 'Blue crystals', group: 'lighting', render: 'sprite', sprite: 'crystal-blue', glow: { style: 'crystal', color: '#5f8fff', radius: 2.5, at: [[0.5, 0.42]], recolor: true }, themes: ['fantasy', 'forest'] },
  { id: 'neon-star', name: 'Neon star', group: 'lighting', render: 'sprite', sprite: 'neon-star', glow: { style: 'neon', color: '#c04dff', radius: 2.7, at: [[0.5, 0.5]], recolor: true }, themes: ['retro', 'minimal'] },
  { id: 'neon-cat', name: 'Neon cat', group: 'lighting', render: 'sprite', sprite: 'neon-cat', glow: { style: 'neon', color: '#ff4fc0', radius: 2.5, at: [[0.5, 0.5]], recolor: true }, themes: ['retro'] },
  { id: 'orb', name: 'Floating orb', group: 'lighting', render: 'sprite', sprite: 'orb', glow: { style: 'orb', color: '#a48cff', radius: 2.3, at: [[0.5, 0.5]], recolor: true }, themes: ['fantasy', 'forest'] },
  { id: 'star-string', name: 'String of stars', group: 'lighting', render: 'sprite', sprite: 'star-string', hangs: true, glow: { style: 'fairy', color: '#ffc25e', radius: 1.5, at: [[0.058, 0.71], [0.25, 0.72], [0.392, 0.6], [0.533, 0.9], [0.767, 0.9], [0.957, 0.6]] }, themes: ['cottage', 'christmas', 'fantasy'] },
  { id: 'fireplace', name: 'Tiny fireplace', group: 'lighting', render: 'sprite', sprite: 'fireplace', glow: { style: 'fire', color: '#ff8a3c', radius: 3.1, at: [[0.5, 0.68]] }, themes: ['autumn', 'christmas', 'bookstore'] },
  { id: 'cage-lantern', name: 'Birdcage lights', group: 'lighting', render: 'sprite', sprite: 'cage-lantern', glow: { style: 'lantern', color: '#ffb657', radius: 2.4, at: [[0.45, 0.66]] }, themes: ['cottage', 'academia'] },
  { id: 'rose-dome', name: 'Rose under glass', group: 'lighting', render: 'sprite', sprite: 'rose-dome', glow: { style: 'crystal', color: '#ff9a72', radius: 2.3, at: [[0.5, 0.35]] }, themes: ['fantasy', 'cottage'] },
  { id: 'star-jar', name: 'Jar of stars', group: 'lighting', render: 'sprite', sprite: 'star-jar', glow: { style: 'fairy', color: '#ffd070', radius: 1.6, at: [[0.5, 0.6], [0.3, 0.35], [0.7, 0.3], [0.65, 0.82]] }, themes: ['fantasy', 'cottage'] },

  // ---------- Fantasy ----------
  { id: 'ghost', name: 'Little ghost', group: 'fantasy', render: 'sprite', sprite: 'ghost', h: 1.45, themes: ['autumn', 'fantasy'] },
  { id: 'unicorn', name: 'Unicorn', group: 'fantasy', render: 'glyph', glyph: '🦄', themes: ['fantasy'] },
  { id: 'wizard', name: 'Wizard', group: 'fantasy', render: 'glyph', glyph: '🧙', themes: ['fantasy', 'academia'] },
  { id: 'fairy', name: 'Fairy', group: 'fantasy', render: 'glyph', glyph: '🧚', glow: { style: 'orb', color: '#ffd9f0', radius: 1.8, at: [[0.5, 0.5]] }, themes: ['fantasy', 'forest'] },
  { id: 'robot', name: 'Robot', group: 'fantasy', render: 'glyph', glyph: '🤖', themes: ['retro', 'minimal'] },
  { id: 'alien', name: 'Alien', group: 'fantasy', render: 'glyph', glyph: '👾', themes: ['retro'] },
  { id: 'potion', name: 'Potion', group: 'fantasy', render: 'sprite', sprite: 'potion-violet', h: 1.45, glow: { style: 'potion', color: '#b04dff', radius: 2, at: [[0.5, 0.65]], recolor: true }, themes: ['fantasy'] },
  { id: 'key', name: 'Old key', group: 'fantasy', render: 'sprite', sprite: 'old-key', h: 1.45, themes: ['academia', 'bookstore', 'fantasy'] },
  { id: 'castle', name: 'Tiny castle', group: 'fantasy', render: 'glyph', glyph: '🏰', themes: ['fantasy'] },
  { id: 'skull', name: 'Skull', group: 'fantasy', render: 'glyph', glyph: '💀', themes: ['academia', 'autumn'] },
  { id: 'scroll', name: 'Ancient scroll', group: 'fantasy', render: 'glyph', glyph: '📜', themes: ['fantasy', 'academia'], unlock: { ofType: { type: 'book', count: 20, label: 'books' } } },
  { id: 'crown', name: 'Crown', group: 'fantasy', render: 'sprite', sprite: 'crown', h: 1, themes: ['fantasy'], unlock: { finished: 50 } },
  { id: 'gem', name: 'Rare gem', group: 'fantasy', render: 'glyph', glyph: '💎', motion: 'twinkle', glow: { style: 'crystal', color: '#7fd0ff', radius: 1.6, at: [[0.5, 0.5]] }, themes: ['fantasy', 'minimal'], unlock: { finished: 100 } },
  { id: 'heart', name: 'Heart sticker', group: 'fantasy', render: 'sprite', sprite: 'heart', h: 0.85, themes: ['cottage', 'retro'] },
  { id: 'potion-night', name: 'Bottled night', group: 'fantasy', render: 'sprite', sprite: 'potion-night', glow: { style: 'potion', color: '#b45cff', radius: 2.5, at: [[0.5, 0.75]], recolor: true }, themes: ['fantasy', 'academia'] },
  { id: 'potion-blue', name: 'Blue potion', group: 'fantasy', render: 'sprite', sprite: 'potion-blue', glow: { style: 'potion', color: '#4fc4e8', radius: 2.1, at: [[0.5, 0.66]], recolor: true }, themes: ['fantasy'] },
  { id: 'cauldron', name: 'Cauldron', group: 'fantasy', render: 'sprite', sprite: 'cauldron', glow: { style: 'potion', color: '#b8e04a', radius: 2.4, at: [[0.5, 0.24]] }, themes: ['fantasy', 'autumn'] },
  { id: 'figurine', name: 'Caped hero', group: 'fantasy', render: 'sprite', sprite: 'figurine', themes: ['retro', 'fantasy'] },
  { id: 'witch-hat', name: 'Witch hat', group: 'fantasy', render: 'sprite', sprite: 'witch-hat', themes: ['autumn', 'fantasy'] },
  { id: 'sword', name: 'Sword', group: 'fantasy', render: 'sprite', sprite: 'sword', themes: ['fantasy'] },
  { id: 'shield', name: 'Shield', group: 'fantasy', render: 'sprite', sprite: 'shield', themes: ['fantasy'] },
  { id: 'spellbook', name: 'Spell book', group: 'fantasy', render: 'sprite', sprite: 'spellbook', themes: ['fantasy', 'academia'] },
  { id: 'star-book', name: 'Book of stars', group: 'fantasy', render: 'sprite', sprite: 'star-book', themes: ['fantasy', 'academia'] },
  { id: 'winged-orb', name: 'Winged golden ball', group: 'fantasy', render: 'sprite', sprite: 'winged-orb', themes: ['fantasy'] },
  { id: 'capsule', name: 'Red and white ball', group: 'fantasy', render: 'sprite', sprite: 'capsule', themes: ['retro'] },
  { id: 'triangles', name: 'Golden triangles', group: 'fantasy', render: 'sprite', sprite: 'triangles', themes: ['retro', 'fantasy'] },
  { id: 'handheld', name: 'Pocket console', group: 'fantasy', render: 'sprite', sprite: 'handheld', themes: ['retro'] },
  { id: 'cartridge', name: 'Game cartridge', group: 'fantasy', render: 'sprite', sprite: 'cartridge', themes: ['retro'] },
  { id: 'chest', name: 'Treasure chest', group: 'fantasy', render: 'sprite', sprite: 'chest', themes: ['fantasy'] },

  // ---------- Nature ----------
  { id: 'ivy', name: 'Hanging ivy', group: 'nature', render: 'ivy', wide: true, hangs: true, motion: 'sway', colors: ['#4f7a3a', '#6b9a4a', '#3c5e2e'], themes: ['forest', 'cottage', 'academia'] },
  { id: 'plant', name: 'Potted plant', group: 'nature', render: 'sprite', sprite: 'plant', h: 1.45, motion: 'sway', themes: ['cottage', 'minimal', 'bookstore'] },
  { id: 'succulent', name: 'Succulent', group: 'nature', render: 'glyph', glyph: '🌵', themes: ['minimal', 'retro'] },
  { id: 'flowers', name: 'Flowers', group: 'nature', render: 'sprite', sprite: 'roses', h: 1.45, motion: 'sway', themes: ['cottage'] },
  { id: 'tulip', name: 'Tulip', group: 'nature', render: 'glyph', glyph: '🌷', motion: 'sway', themes: ['cottage', 'minimal'] },
  { id: 'sunflower', name: 'Sunflower', group: 'nature', render: 'sprite', sprite: 'sunflower', h: 1.45, motion: 'sway', themes: ['autumn', 'cottage'] },
  { id: 'herbs', name: 'Sprig', group: 'nature', render: 'glyph', glyph: '🌿', motion: 'sway', themes: ['forest', 'cottage'] },
  { id: 'mushroom', name: 'Tiny mushroom', group: 'nature', render: 'sprite', sprite: 'mushrooms', h: 1.45, themes: ['forest', 'fantasy', 'cottage'] },
  { id: 'acorn', name: 'Acorn', group: 'nature', render: 'glyph', glyph: '🌰', themes: ['autumn', 'forest'] },
  { id: 'blossom', name: 'Cherry blossom', group: 'nature', render: 'glyph', glyph: '🌸', motion: 'sway', themes: ['cottage'], unlock: { months: [3, 4, 5] } },
  { id: 'fern', name: 'Little fern', group: 'nature', render: 'sprite', sprite: 'fern', themes: ['cottage', 'forest', 'minimal'] },
  { id: 'ivy-branch', name: 'Ivy branch', group: 'nature', render: 'sprite', sprite: 'ivy-branch', hangs: true, themes: ['forest', 'cottage'] },
  { id: 'ivy-trail', name: 'Trailing ivy', group: 'nature', render: 'sprite', sprite: 'ivy-trail', hangs: true, themes: ['forest', 'cottage', 'academia'] },
  { id: 'lavender', name: 'Lavender', group: 'nature', render: 'sprite', sprite: 'lavender', themes: ['cottage'] },
  { id: 'sunflower-pot', name: 'Potted sunflower', group: 'nature', render: 'sprite', sprite: 'sunflower-pot', themes: ['cottage', 'autumn'] },
  { id: 'bonsai', name: 'Bonsai', group: 'nature', render: 'sprite', sprite: 'bonsai', themes: ['minimal', 'forest'] },
  { id: 'terrarium', name: 'Terrarium', group: 'nature', render: 'sprite', sprite: 'terrarium', themes: ['forest', 'minimal'] },
  { id: 'butterfly', name: 'Butterfly', group: 'nature', render: 'sprite', sprite: 'butterfly', themes: ['cottage', 'forest', 'fantasy'] },
  { id: 'bird', name: 'Little bird', group: 'nature', render: 'glyph', glyph: '🐦', themes: ['forest', 'cottage'] },

  // ---------- Collectibles ----------
  { id: 'tea', name: 'Cup of tea', group: 'collectibles', render: 'glyph', glyph: '🍵', themes: ['academia', 'cottage', 'bookstore'] },
  { id: 'crystal', name: 'Crystal ball', group: 'collectibles', render: 'sprite', sprite: 'crystal-ball', h: 1.45, glow: { style: 'crystal', color: '#9a7bff', radius: 2.2, at: [[0.5, 0.35]], recolor: true }, themes: ['fantasy', 'academia'] },
  { id: 'statue', name: 'Bust', group: 'collectibles', render: 'glyph', glyph: '🗿', themes: ['academia', 'minimal'] },
  { id: 'vase', name: 'Amphora', group: 'collectibles', render: 'glyph', glyph: '🏺', themes: ['academia', 'bookstore'] },
  { id: 'globe', name: 'Globe', group: 'collectibles', render: 'sprite', sprite: 'globe', h: 1.45, themes: ['academia', 'bookstore'] },
  { id: 'quill', name: 'Quill', group: 'collectibles', render: 'sprite', sprite: 'quill', h: 1.45, themes: ['academia', 'bookstore'] },
  { id: 'clapper', name: 'Film clapper', group: 'collectibles', render: 'glyph', glyph: '🎬', themes: ['retro'], unlock: { ofType: { type: 'movie', count: 5, label: 'films' } } },
  { id: 'popcorn', name: 'Popcorn', group: 'collectibles', render: 'glyph', glyph: '🍿', themes: ['retro'] },
  { id: 'controller', name: 'Game controller', group: 'collectibles', render: 'glyph', glyph: '🎮', themes: ['retro'], unlock: { ofType: { type: 'game', count: 3, label: 'games' } } },
  { id: 'headphones', name: 'Headphones', group: 'collectibles', render: 'glyph', glyph: '🎧', themes: ['retro', 'minimal'], unlock: { ofType: { type: 'podcast', count: 3, label: 'podcasts' } } },
  { id: 'trophy', name: 'Trophy', group: 'collectibles', render: 'glyph', glyph: '🏆', themes: ['retro'], unlock: { finished: 10 } },
  { id: 'shell', name: 'Seashell', group: 'collectibles', render: 'glyph', glyph: '🐚', themes: ['cottage', 'minimal'] },
  { id: 'camera', name: 'Old camera', group: 'collectibles', render: 'sprite', sprite: 'camera', h: 1.15, themes: ['retro'] },
  { id: 'clock', name: 'Vintage clock', group: 'collectibles', render: 'glyph', glyph: '🕰️', themes: ['academia', 'bookstore'] },
  { id: 'alarm', name: 'Alarm clock', group: 'collectibles', render: 'glyph', glyph: '⏰', themes: ['retro'] },
  { id: 'hourglass', name: 'Hourglass', group: 'collectibles', render: 'sprite', sprite: 'hourglass', h: 1.45, themes: ['academia', 'fantasy'] },
  { id: 'radio', name: 'Radio', group: 'collectibles', render: 'glyph', glyph: '📻', themes: ['retro'] },
  { id: 'tv', name: 'Tiny TV', group: 'collectibles', render: 'glyph', glyph: '📺', themes: ['retro'] },
  { id: 'typewriter', name: 'Typewriter', group: 'collectibles', render: 'glyph', glyph: '⌨️', themes: ['academia', 'minimal'] },
  { id: 'magnifier', name: 'Magnifying glass', group: 'collectibles', render: 'glyph', glyph: '🔍', themes: ['academia', 'bookstore'] },
  { id: 'candy', name: 'Jar of sweets', group: 'collectibles', render: 'glyph', glyph: '🍬', themes: ['retro', 'christmas'] },
  { id: 'snow-globe', name: 'Snow globe', group: 'collectibles', render: 'sprite', sprite: 'snow-globe', themes: ['christmas', 'fantasy'] },
  { id: 'pocket-watch', name: 'Pocket watch', group: 'collectibles', render: 'sprite', sprite: 'pocket-watch', themes: ['academia', 'bookstore'] },
  { id: 'compass', name: 'Compass', group: 'collectibles', render: 'sprite', sprite: 'compass', themes: ['academia', 'fantasy'] },
  { id: 'gramophone', name: 'Gramophone', group: 'collectibles', render: 'sprite', sprite: 'gramophone', themes: ['retro', 'bookstore'] },
  { id: 'telescope', name: 'Telescope', group: 'collectibles', render: 'sprite', sprite: 'telescope', themes: ['academia'] },
  { id: 'teapot', name: 'Teapot', group: 'collectibles', render: 'sprite', sprite: 'teapot', themes: ['cottage', 'bookstore'] },
  { id: 'music-box', name: 'Music box', group: 'collectibles', render: 'sprite', sprite: 'music-box', themes: ['cottage', 'fantasy'] },

  // ---------- Personal ----------
  { id: 'polaroid', name: 'Polaroid', group: 'personal', render: 'polaroid', photo: true, text: 'a good day', themes: ['cottage', 'retro', 'minimal'] },
  { id: 'frame', name: 'Framed photo', group: 'personal', render: 'frame', photo: true, colors: ['#b08d57', '#2f2a26', '#fffaf0', '#8a5a36', '#c0392b'], themes: ['bookstore', 'academia', 'cottage'] },
  { id: 'postcard', name: 'Postcard', group: 'personal', render: 'postcard', photo: true, text: 'wish you were here', themes: ['bookstore', 'retro', 'cottage'] },
  { id: 'note', name: 'Handwritten note', group: 'personal', render: 'note', text: 'read again', colors: ['#fff4a8', '#ffd6e0', '#cdeffd', '#d8f5c4', '#fffaf0'], themes: ['minimal', 'cottage', 'academia'] },
  { id: 'sign', name: 'Little sign', group: 'personal', render: 'sign', text: 'comfort shelf', colors: wood, themes: ['bookstore', 'cottage', 'autumn'] },
  { id: 'ticket', name: 'Old ticket', group: 'personal', render: 'sprite', sprite: 'ticket', h: 1.05, themes: ['retro', 'bookstore'] },
  { id: 'letter', name: 'Sealed letter', group: 'personal', render: 'sprite', sprite: 'love-letter', h: 1, themes: ['academia', 'cottage'] },
  { id: 'painting', name: 'Little painting', group: 'personal', render: 'sprite', sprite: 'painting', themes: ['academia', 'bookstore'] },
  { id: 'night-painting', name: 'Night painting', group: 'personal', render: 'sprite', sprite: 'night-painting', themes: ['academia', 'fantasy'] },
  { id: 'quote-frame', name: 'Framed quote', group: 'personal', render: 'sprite', sprite: 'quote-frame', themes: ['bookstore', 'cottage'] },
  { id: 'polaroid-art', name: 'Snapshot', group: 'personal', render: 'sprite', sprite: 'polaroid-art', themes: ['retro', 'cottage'] },
  { id: 'bookmark', name: 'Bookmark', group: 'personal', render: 'sprite', sprite: 'bookmark', themes: ['bookstore', 'academia'] },
  { id: 'sealed-letter', name: 'Letter with a seal', group: 'personal', render: 'sprite', sprite: 'sealed-letter', themes: ['academia', 'fantasy'] },
  { id: 'tree-book', name: 'Old journal', group: 'personal', render: 'sprite', sprite: 'tree-book', themes: ['academia', 'forest'] },
  { id: 'bow', name: 'Bow', group: 'personal', render: 'sprite', sprite: 'bow', themes: ['cottage'] },
  { id: 'wax-seal', name: 'Wax seal', group: 'personal', render: 'sprite', sprite: 'wax-seal', themes: ['academia'] },
  { id: 'rosette', name: 'Rosette', group: 'personal', render: 'sprite', sprite: 'rosette', themes: ['cottage'] },

  // ---------- Furniture ----------
  { id: 'garland', name: 'Garland', group: 'furniture', render: 'garland', wide: true, hangs: true, colors: ['#c0392b', '#d4a017', '#6b8e23', '#e48aa8', '#8e6bbf'], themes: ['autumn', 'christmas', 'cottage'] },
  { id: 'bookends', name: 'Bookends', group: 'furniture', render: 'bookends', colors: ['#b08d57', '#2f2a26', '#8a5a36', '#556b2f', '#7a1f2b'], themes: ['bookstore', 'academia', 'minimal'] },
  { id: 'stack', name: 'Stack of books', group: 'furniture', render: 'stack', colors: ['#7a1f2b', '#556b2f', '#5b3a22', '#2f4a6b', '#b08d57'], themes: ['bookstore', 'academia'] },
  { id: 'box', name: 'Storage box', group: 'furniture', render: 'box', colors: ['#c8a27a', '#e6d3b3', '#7a1f2b', '#556b2f', '#2f2a26'], themes: ['minimal', 'cottage'] },
  { id: 'basket', name: 'Basket', group: 'furniture', render: 'glyph', glyph: '🧺', themes: ['cottage', 'autumn'] },
  { id: 'cat-bookends', name: 'Cat bookends', group: 'furniture', render: 'sprite', sprite: 'cat-bookends', themes: ['bookstore', 'academia'] },
  { id: 'ladder', name: 'Tiny ladder', group: 'furniture', render: 'sprite', sprite: 'ladder', themes: ['bookstore', 'academia'] },
  { id: 'book-stack', name: 'Pile of old books', group: 'furniture', render: 'sprite', sprite: 'book-stack', themes: ['bookstore', 'academia'] },
  { id: 'rug', name: 'Hanging rug', group: 'furniture', render: 'sprite', sprite: 'rug', themes: ['bookstore', 'academia'] },
  { id: 'curtain', name: 'Velvet curtain', group: 'furniture', render: 'sprite', sprite: 'curtain', themes: ['academia', 'fantasy'] },
  { id: 'little-box', name: 'Little trunk', group: 'furniture', render: 'sprite', sprite: 'little-box', themes: ['academia', 'bookstore'] },
  { id: 'birdhouse', name: 'Birdhouse', group: 'furniture', render: 'sprite', sprite: 'birdhouse', themes: ['cottage', 'forest'] },
  { id: 'banner', name: 'Starry banner', group: 'furniture', render: 'sprite', sprite: 'banner', hangs: true, themes: ['fantasy', 'academia'] },
  { id: 'chair', name: 'Small chair', group: 'furniture', render: 'sprite', sprite: 'chair', themes: ['cottage', 'bookstore'] },
  { id: 'little-table', name: 'Small table', group: 'furniture', render: 'sprite', sprite: 'little-table', themes: ['cottage', 'bookstore'] },

  // ---------- Companions ----------
  { id: 'cat', name: 'Cat', group: 'companions', render: 'sprite', sprite: 'cat', h: 1, themes: ['bookstore', 'cottage', 'academia'] },
  { id: 'black-cat', name: 'Black cat', group: 'companions', render: 'sprite', sprite: 'black-cat', h: 1, themes: ['academia', 'fantasy', 'autumn'] },
  { id: 'fox', name: 'Fox', group: 'companions', render: 'glyph', glyph: '🦊', themes: ['forest', 'autumn'] },
  { id: 'owl', name: 'Owl', group: 'companions', render: 'sprite', sprite: 'owl', h: 1.45, themes: ['academia', 'forest', 'fantasy'] },
  { id: 'frog', name: 'Frog', group: 'companions', render: 'sprite', sprite: 'frog', h: 0.75, themes: ['forest', 'cottage'] },
  { id: 'snail', name: 'Snail', group: 'companions', render: 'sprite', sprite: 'snail', h: 0.75, themes: ['forest', 'cottage'] },
  { id: 'bunny', name: 'Bunny', group: 'companions', render: 'sprite', sprite: 'bunny', h: 1.45, themes: ['cottage'] },
  { id: 'bear', name: 'Teddy bear', group: 'companions', render: 'glyph', glyph: '🧸', themes: ['cottage', 'retro'] },
  { id: 'dragon', name: 'Dragon', group: 'companions', render: 'sprite', sprite: 'dragon', h: 1.6, themes: ['fantasy'], unlock: { finished: 25 } },
  { id: 'slime', name: 'Sprout slime', group: 'companions', render: 'sprite', sprite: 'slime', themes: ['fantasy', 'forest'] },

  // ---------- Seasonal ----------
  { id: 'leaf', name: 'Autumn leaf', group: 'seasonal', render: 'sprite', sprite: 'maple', h: 1, themes: ['autumn'] },
  { id: 'pumpkin', name: 'Pumpkin', group: 'seasonal', render: 'sprite', sprite: 'pumpkin', h: 1.45, themes: ['autumn'], unlock: { months: [9, 10, 11] } },
  { id: 'tree', name: 'Little tree', group: 'seasonal', render: 'sprite', sprite: 'tree', h: 1.45, motion: 'twinkle', glow: { style: 'fairy', color: '#ffc766', radius: 1.3, at: [[0.5, 0.08], [0.36, 0.36], [0.62, 0.44], [0.3, 0.62], [0.7, 0.68], [0.48, 0.78]] }, themes: ['christmas'], unlock: { months: [11, 12, 1] } },
  { id: 'snowman', name: 'Snowman', group: 'seasonal', render: 'glyph', glyph: '☃️', themes: ['christmas'], unlock: { months: [11, 12, 1, 2] } },
  { id: 'snowflake', name: 'Snowflake', group: 'seasonal', render: 'sprite', sprite: 'snowflake', themes: ['christmas'] },
  { id: 'holly', name: 'Holly', group: 'seasonal', render: 'sprite', sprite: 'holly', themes: ['christmas'] },
  { id: 'mistletoe', name: 'Berry sprig', group: 'seasonal', render: 'sprite', sprite: 'mistletoe', hangs: true, themes: ['christmas'] },
  { id: 'candy-canes', name: 'Candy canes', group: 'seasonal', render: 'sprite', sprite: 'candy-canes', themes: ['christmas'] },
  { id: 'gingerbread', name: 'Gingerbread', group: 'seasonal', render: 'sprite', sprite: 'gingerbread', themes: ['christmas'] },
  { id: 'gift', name: 'Present', group: 'seasonal', render: 'sprite', sprite: 'gift', themes: ['christmas'] },
  { id: 'ornament', name: 'Ornament', group: 'seasonal', render: 'sprite', sprite: 'ornament', hangs: true, themes: ['christmas'] },
  { id: 'snow-branch', name: 'Snowy branch', group: 'seasonal', render: 'sprite', sprite: 'snow-branch', hangs: true, themes: ['christmas', 'forest'] },
];

export const GROUP_LABELS: Record<DecorGroup, string> = {
  lighting: 'Lights',
  fantasy: 'Fantasy',
  nature: 'Nature',
  collectibles: 'Collectibles',
  personal: 'Personal',
  furniture: 'Furniture',
  companions: 'Companions',
  seasonal: 'Seasonal',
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

const BY_ID = new Map(DECOR.map((d) => [d.id, d]));

export function decorById(id: string): DecorDef | undefined {
  return BY_ID.get(id);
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
