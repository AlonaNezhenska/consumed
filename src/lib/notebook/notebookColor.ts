export const COVERS = ['red', 'green', 'navy', 'plum', 'tan'] as const;
export type CoverColor = (typeof COVERS)[number];
export const COVER_LABELS: Record<CoverColor, string> = { red: 'Burgundy', green: 'Olive', navy: 'Navy', plum: 'Plum', tan: 'Tan' };
const KEY = 'consumed:notebook-color';

export function loadCover(): CoverColor {
  try {
    const v = localStorage.getItem(KEY);
    return (COVERS as readonly string[]).includes(v ?? '') ? (v as CoverColor) : 'red';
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
