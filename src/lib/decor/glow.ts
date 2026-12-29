/**
 * Light from decorations. Each kind of light has its own shape and its own way
 * of living: a flame flickers, a crystal breathes, fairy lights twinkle one by
 * one. Nothing here touches the page, so it can be tested on its own.
 */
import type { DecorDef } from './catalog';

export type GlowStyle = 'candle' | 'fire' | 'lantern' | 'lamp' | 'moon' | 'crystal' | 'potion' | 'mushroom' | 'neon' | 'fairy' | 'orb';
/** 'own' is the light's own personality; the others replace it. */
export type GlowAnimation = 'own' | 'steady' | 'pulse' | 'flicker' | 'twinkle' | 'shift';

export interface GlowDef {
  style: GlowStyle;
  color: string;
  /** Reach of the light, in em (the size decorations are measured in). */
  radius: number;
  /** Where the light comes from, as parts of the picture's width and height. */
  at: readonly (readonly [number, number])[];
  /** The picture itself changes colour with the light (crystals, neon, potions). */
  recolor?: boolean;
}

/** What you can set on a glowing piece. Anything left out keeps the default. */
export interface GlowSettings {
  glowEnabled?: boolean;
  glowColour?: string;
  glowIntensity?: number;
  glowRadius?: number;
  glowAnimation?: GlowAnimation;
  glowSpeed?: number;
}

export const GLOW_ANIMATIONS: readonly GlowAnimation[] = ['own', 'steady', 'pulse', 'flicker', 'twinkle', 'shift'];
export const GLOW_LIMITS = { glowIntensity: [0.2, 1.6], glowRadius: [0.5, 2], glowSpeed: [0.25, 2] } as const;
export const GLOW_COLOURS = [
  ['#ffd070', 'Yellow'], ['#ff8fb0', 'Pink'], ['#a86bff', 'Purple'], ['#5fb0ff', 'Blue'], ['#7fe0a0', 'Mint'], ['#a6d84a', 'Olive'], ['#fff2d8', 'Cream'],
] as const;

export const OWN_LABEL: Record<GlowStyle, string> = {
  candle: 'Candle flicker', fire: 'Crackling fire', lantern: 'Lantern flicker', lamp: 'Steady lamp', moon: 'Moon breathing', crystal: 'Slow crystal pulse',
  potion: 'Bubbling', mushroom: 'Soft pulse', neon: 'Neon, flickers on', fairy: 'Bulbs twinkle one by one', orb: 'Floating glow',
};

/**
 * How light leaves each thing. dx/dy move the pool of light away from its source
 * and sx/sy stretch it (both in parts of the radius): a candle lights upwards,
 * a mushroom underneath itself. `floor` is the soft pool on the board below.
 */
export const SHAPES: Record<GlowStyle, { dy: number; sx: number; sy: number; floor: number }> = {
  candle: { dy: -0.3, sx: 0.82, sy: 1.08, floor: 0.4 },
  fire: { dy: 0.08, sx: 1.15, sy: 0.85, floor: 0.9 },
  lantern: { dy: 0.04, sx: 1, sy: 1, floor: 0.85 },
  lamp: { dy: 0.22, sx: 1.05, sy: 0.95, floor: 0.9 },
  moon: { dy: -0.05, sx: 1.15, sy: 1.15, floor: 0.35 },
  crystal: { dy: -0.12, sx: 0.95, sy: 1.05, floor: 0.6 },
  potion: { dy: 0.05, sx: 0.9, sy: 0.95, floor: 0.65 },
  mushroom: { dy: 0.28, sx: 1.2, sy: 0.85, floor: 1 },
  neon: { dy: 0, sx: 1.12, sy: 0.92, floor: 0.4 },
  fairy: { dy: 0.1, sx: 1, sy: 1, floor: 0 },
  orb: { dy: 0, sx: 1, sy: 1, floor: 0.45 },
};

export interface Glow {
  style: GlowStyle;
  color: string;
  intensity: number;
  radius: number;
  animation: GlowAnimation;
  speed: number;
}

/** The light a piece gives now, or null when it has none or it's switched off. */
export function glowOf(def: DecorDef | undefined, p: GlowSettings & { color?: string }): Glow | null {
  if (!def?.glow || p.glowEnabled === false) return null;
  return {
    style: def.glow.style,
    color: p.glowColour ?? (def.colors ? p.color : undefined) ?? def.glow.color,
    intensity: p.glowIntensity ?? 1,
    radius: def.glow.radius * (p.glowRadius ?? 1),
    animation: p.glowAnimation ?? 'own',
    speed: p.glowSpeed ?? 1,
  };
}

/** Brightness and reach right now (1 is the usual), sideways drift in parts of the radius, and hue in degrees. */
export interface Level { i: number; r: number; dx: number; hue: number }

/** The same number between 0 and 1 for the same seed, so a light keeps its character when it's moved or reloaded. */
export function chance(seed: string, k = 0): number {
  let h = 2166136261 ^ k;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

const wave = (t: number, hz: number, ph: number) => Math.sin((t * hz + ph) * Math.PI * 2);

/** Never regular: three waves that don't line up. Small steps only, so nothing flashes. */
function flame(t: number, ph: number, deep: number): Level {
  const a = wave(t, 0.83, ph) * 0.5 + wave(t, 1.37, ph * 3.1) * 0.32 + wave(t, 2.21, ph * 7.7) * 0.18;
  const b = wave(t, 0.61, ph * 5.3) * 0.6 + wave(t, 1.13, ph * 2.3) * 0.4;
  return { i: 1 - deep * 0.4 + a * deep, r: 1 + b * deep * 0.45, dx: b * deep * 0.35, hue: 0 };
}

/**
 * How a light behaves at `t` seconds. `seed` is the piece, `k` which of its
 * bulbs, and `age` the seconds since it was lit (a neon sign stutters once, then holds).
 */
export function levelAt(g: Pick<Glow, 'style' | 'animation' | 'speed'>, t: number, seed: string, k = 0, age = Infinity): Level {
  const ph = chance(seed, k);
  const s = t * g.speed;
  const still: Level = { i: 1, r: 1, dx: 0, hue: 0 };
  switch (g.animation) {
    case 'steady': return still;
    case 'pulse': return { ...still, i: 0.88 + wave(s, 0.22, ph) * 0.12, r: 1 + wave(s, 0.22, ph) * 0.05 };
    case 'flicker': return flame(s, ph, 0.16);
    case 'twinkle': return { ...still, i: 0.8 + wave(s, 0.3 + ph * 0.25, ph) * 0.2 };
    case 'shift': return { ...still, i: 0.94 + wave(s, 0.12, ph) * 0.06, hue: wave(s, 0.05, ph) * 60 };
  }
  switch (g.style) {
    case 'candle': return flame(s, ph, 0.16);
    case 'fire': return flame(s * 1.15, ph, 0.2);
    case 'lantern': return flame(s * 0.7, ph, 0.08);
    case 'lamp': return still;
    case 'moon': return { ...still, i: 0.985 + wave(s, 0.07, ph) * 0.015, r: 1 + wave(s, 0.07, ph) * 0.02 };
    case 'crystal': return { ...still, i: 0.88 + wave(s, 0.13, ph) * 0.12, r: 1 + wave(s, 0.13, ph) * 0.06 };
    case 'potion': return { ...still, i: 0.92 + wave(s, 0.31, ph) * 0.05 + wave(s, 0.47, ph * 3) * 0.03, dx: wave(s, 0.19, ph) * 0.03 };
    case 'mushroom': return { ...still, i: 0.9 + wave(s, 0.09, ph) * 0.1, r: 1 + wave(s, 0.09, ph) * 0.08 };
    case 'orb': return { ...still, i: 0.93 + wave(s, 0.16, ph) * 0.07, r: 1 + wave(s, 0.1, ph) * 0.07, dx: wave(s, 0.08, ph) * 0.06 };
    case 'neon': return age < 0.9 ? { ...still, i: age < 0.25 ? 0.35 : age < 0.45 ? 0.8 : age < 0.6 ? 0.5 : 0.9 } : still;
    // About a third of the bulbs hold still; the rest go at their own pace.
    case 'fairy': return ph < 0.34 ? { ...still, i: 0.85 + ph * 0.4 } : { ...still, i: 0.8 + wave(s, 0.14 + ph * 0.3, ph * 9) * 0.2 };
  }
}

/** Does this light move at all? If none does, the shelf is drawn once and left alone. */
export const alive = (g: Glow) => g.animation !== 'steady' && !(g.animation === 'own' && g.style === 'lamp');

export function rgbOf(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function hueOf(hex: string): number {
  const [r, g, b] = rgbOf(hex);
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (!d) return 0;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

/** Turns a colour round the wheel by some degrees, keeping how strong and bright it is. */
export function turnHue(hex: string, by: number): string {
  if (!by) return hex;
  const [r, g, b] = rgbOf(hex);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const h = (((hueOf(hex) + by) % 360) + 360) % 360;
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return Math.round(max - (max - min) * Math.max(0, Math.min(k, 4 - k, 1)));
  };
  return `#${[f(5), f(3), f(1)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}
