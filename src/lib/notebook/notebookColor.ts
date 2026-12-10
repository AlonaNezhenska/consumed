export const COVERS = ['red', 'green', 'navy', 'plum', 'tan', 'black', 'pink', 'sage'] as const;
export type CoverPreset = (typeof COVERS)[number];
/** A preset name, or any colour as #rrggbb. */
export type CoverColor = CoverPreset | `#${string}`;
export const COVER_LABELS: Record<CoverPreset, string> = {
  red: 'Burgundy', green: 'Olive', navy: 'Navy', plum: 'Plum', tan: 'Tan', black: 'Black', pink: 'Rose', sage: 'Sage',
};
export const COVER_HEX: Record<CoverPreset, string> = {
  red: '#7d1f24', green: '#3f5a3a', navy: '#2b3a5c', plum: '#5b3352', tan: '#8a6a46', black: '#1d1b1f', pink: '#c26b85', sage: '#7c8f74',
};
const KEY = 'consumed:notebook-color';
const HEX = /^#[0-9a-f]{6}$/i;

export const coverHex = (c: CoverColor): string => (HEX.test(c) ? c : COVER_HEX[c as CoverPreset] ?? COVER_HEX.red);

export function loadCover(): CoverColor {
  try {
    const v = localStorage.getItem(KEY) ?? '';
    if (HEX.test(v)) return v as CoverColor;
    return (COVERS as readonly string[]).includes(v) ? (v as CoverColor) : 'red';
  } catch {
    return 'red';
  }
}

export function saveCover(c: CoverColor): void {
  try {
    localStorage.setItem(KEY, c);
  } catch {
    /* not remembered */
  }
}

/** How a book's notebook is edited: one page at a time, or a two-page spread. */
export type Layout = 'one' | 'two';
const LAYOUT_KEY = 'consumed:notebook-layout:';

export function loadLayout(itemId: string): Layout {
  try {
    return localStorage.getItem(LAYOUT_KEY + itemId) === 'two' ? 'two' : 'one';
  } catch {
    return 'one';
  }
}

export function saveLayout(itemId: string, layout: Layout): void {
  try {
    localStorage.setItem(LAYOUT_KEY + itemId, layout);
  } catch {
    /* not remembered */
  }
}
