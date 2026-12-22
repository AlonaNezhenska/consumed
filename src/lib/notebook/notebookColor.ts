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
const HEX = /^#[0-9a-f]{6}$/i;

export const coverHex = (c: CoverColor): string => (HEX.test(c) ? c : COVER_HEX[c as CoverPreset] ?? COVER_HEX.red);
