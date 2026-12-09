/**
 * M11: The energy — type colors and 30-day consumption mix.
 *
 * The energy mixes the colours of your genres by how much of each you finished
 * in the last 30 days. Items with no genre count by their type's colour.
 * When nothing is logged yet, it enters the dark eclipse empty state.
 */
import { TYPE_LABELS, today, type Item, type ItemType } from './model';
import { genreColor, loadCustomGenreList } from './genres';

export type RGB = [number, number, number];

export interface EnergyColor {
  hex: string;
  rgb: RGB;
}

export const TYPE_ENERGY_COLORS: Record<ItemType, EnergyColor> = {
  book: { hex: '#7c3aed', rgb: [0.486, 0.227, 0.929] },       // deep purple
  fanfiction: { hex: '#c026d3', rgb: [0.753, 0.149, 0.827] }, // plum magenta
  movie: { hex: '#dc2626', rgb: [0.863, 0.149, 0.149] },      // crimson red
  series: { hex: '#65c828', rgb: [0.396, 0.784, 0.157] },     // electric lime
  podcast: { hex: '#f5c842', rgb: [0.961, 0.784, 0.259] },    // butter yellow
  article: { hex: '#f4a261', rgb: [0.957, 0.635, 0.38] },     // warm apricot
  game: { hex: '#2563eb', rgb: [0.145, 0.388, 0.922] },       // cobalt blue
  album: { hex: '#14b8a6', rgb: [0.078, 0.722, 0.651] },      // sea teal
  course: { hex: '#fb7185', rgb: [0.984, 0.443, 0.522] },     // rose coral
  other: { hex: '#f5ebd6', rgb: [0.961, 0.922, 0.839] },      // warm cream
};

const CREAM: EnergyColor = { hex: '#f7efd9', rgb: [0.969, 0.937, 0.851] };

export interface EnergySlice {
  /** Genre (lower case), or "type:<type>" for items with no genre. */
  key: string;
  label: string;
  /** Set when the slice is a type (no genre). */
  type?: ItemType;
  count: number;
  weight: number;
  hex: string;
  rgb: RGB;
}

export interface EnergyMix {
  empty: boolean;
  recentCount: number;
  totalCount: number;
  slices: EnergySlice[];
  /** Four RGB colors passed to the WebGL shader, weighted by consumption. */
  colors: [RGB, RGB, RGB, RGB];
  /** Four hex colors for the CSS fallback gradient. */
  hexes: [string, string, string, string];
  /** Normalized weights for the four shader colors. */
  weights: [number, number, number, number];
  /** Plain-language summary for screen readers and subtle captions. */
  description: string;
}

export const ENERGY_WINDOW_DAYS = 30;

function cutoffDate(now: Date, days: number): string {
  const d = new Date(now);
  d.setDate(d.getDate() - days);
  return today(d);
}

/**
 * Computes the 30-day color mix for the home screen energy.
 * Falls back to all active items if nothing was finished in the last 30 days.
 */
export function hexToRgb(hex: string): RGB {
  const n = parseInt(hex.slice(1, 7), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export function computeEnergyMix(
  items: Item[],
  now = new Date(),
  colorOf: (genre: string) => string = (() => {
    const custom = loadCustomGenreList();
    return (g: string) => genreColor(g, custom);
  })(),
): EnergyMix {
  const active = items.filter((i) => i.deletedAt === undefined);
  if (active.length === 0) {
    return {
      empty: true,
      recentCount: 0,
      totalCount: 0,
      slices: [],
      colors: [
        TYPE_ENERGY_COLORS.book.rgb,
        TYPE_ENERGY_COLORS.movie.rgb,
        TYPE_ENERGY_COLORS.series.rgb,
        CREAM.rgb,
      ],
      hexes: [
        TYPE_ENERGY_COLORS.book.hex,
        TYPE_ENERGY_COLORS.movie.hex,
        TYPE_ENERGY_COLORS.series.hex,
        CREAM.hex,
      ],
      weights: [0.25, 0.25, 0.25, 0.25],
      description: 'An eclipse waiting for your first item.',
    };
  }

  const start = cutoffDate(now, ENERGY_WINDOW_DAYS);
  const end = cutoffDate(now, -1); // allow tomorrow for timezone edge cases
  const recentFinished = active.filter(
    (i) => i.status === 'finished' && i.dateFinished >= start && i.dateFinished <= end,
  );
  const source = recentFinished.length > 0 ? recentFinished : active;

  const groups = new Map<string, { label: string; type?: ItemType; count: number }>();
  for (const item of source) {
    const g = item.genre?.trim();
    const key = g ? g.toLowerCase() : `type:${item.type}`;
    const hit = groups.get(key);
    if (hit) hit.count++;
    else groups.set(key, g ? { label: g, count: 1 } : { label: TYPE_LABELS[item.type], type: item.type, count: 1 });
  }

  const total = source.length;
  const slices: EnergySlice[] = [...groups.entries()]
    .sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0]))
    .map(([key, g]) => {
      const hex = g.type ? TYPE_ENERGY_COLORS[g.type].hex : colorOf(g.label);
      return {
        key,
        label: g.label,
        ...(g.type ? { type: g.type } : {}),
        count: g.count,
        weight: g.count / total,
        hex,
        rgb: g.type ? TYPE_ENERGY_COLORS[g.type].rgb : hexToRgb(hex),
      };
    });

  // Build 4 shader stops: repeat dominant colors softly and include a warm cream accent
  // so even a single-type month feels dimensional and alive.
  const s0 = slices[0]!;
  const s1 = slices[1] ?? s0;
  const s2 = slices[2] ?? (slices.length === 1 ? { ...s0, rgb: lighten(s0.rgb, 0.22), hex: s0.hex } : s0);
  const s3: EnergySlice = slices[3] ?? { key: 'cream', label: '', count: 0, weight: 0.12, hex: CREAM.hex, rgb: CREAM.rgb };

  const rawW: [number, number, number, number] = [
    s0.weight,
    slices[1] ? s1.weight : s0.weight * 0.6,
    slices[2] ? s2.weight : 0.2,
    slices[3] ? s3.weight : 0.14,
  ];
  const sumW = rawW[0] + rawW[1] + rawW[2] + rawW[3];
  const weights: [number, number, number, number] = [
    rawW[0] / sumW,
    rawW[1] / sumW,
    rawW[2] / sumW,
    rawW[3] / sumW,
  ];

  const topNames = slices.slice(0, 2).map((s) => s.label.toLowerCase());
  const description =
    recentFinished.length > 0
      ? `Your last 30 days: ${recentFinished.length} finished, mostly ${topNames.join(' and ')}.`
      : `Your energy from ${active.length} ${active.length === 1 ? 'item' : 'items'}, mostly ${topNames.join(' and ')}.`;

  return {
    empty: false,
    recentCount: recentFinished.length,
    totalCount: active.length,
    slices,
    colors: [s0.rgb, s1.rgb, s2.rgb, s3.rgb],
    hexes: [s0.hex, s1.hex, s2.hex, s3.hex],
    weights,
    description,
  };
}

function lighten(rgb: RGB, amount: number): RGB {
  return [
    Math.min(1, rgb[0] + (1 - rgb[0]) * amount),
    Math.min(1, rgb[1] + (1 - rgb[1]) * amount),
    Math.min(1, rgb[2] + (1 - rgb[2]) * amount),
  ];
}
