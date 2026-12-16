/**
 * Reads the spreadsheet (CSV) that Settings exports, also after it has been
 * opened and saved again in Excel, Numbers or Sheets. The values are only
 * turned into the right shape here; portability.ts checks every one.
 */
export type CsvRow = Record<string, unknown>;

const TEXT = ['title', 'creator', 'genre', 'note', 'collection'];
const NUMBERS = ['rating', 'pages', 'words', 'minutes', 'episodes'];

/** Rows of cells. Quoted cells may hold separators, quotes ("") and line breaks. */
function cells(text: string, sep: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === sep) {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) rows.push([...row, cell]);
  return rows.filter((r) => r.some((v) => v.trim() !== ''));
}

/** 2026-12-16, or 16.12.2026 as some spreadsheets rewrite it. Anything else is left for the check to refuse. */
function date(v: string): string {
  const m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(v);
  return m ? `${m[3]}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}` : v;
}

/** The rows of a consumed spreadsheet, or null if it isn't one. Empty cells are left out. */
export function readCsv(text: string): CsvRow[] | null {
  const body = text.replace(/^\uFEFF/, '');
  const first = body.slice(0, body.search(/[\r\n]|$/));
  // Excel saves with semicolons in countries that write 1,5.
  const sep = [',', ';', '\t'].find((s) => first.split(s).length > 1);
  if (!sep) return null;
  const [head, ...rows] = cells(body, sep);
  const names = (head ?? []).map((h) => h.trim().toLowerCase());
  if (!names.includes('type') || !names.includes('title')) return null;
  return rows.map((r) => {
    const out: CsvRow = {};
    names.forEach((name, i) => {
      // The export puts ' before = + - @ so spreadsheets don't run the cell as a formula.
      const v = (r[i] ?? '').replace(/^'(?=[=+\-@\t\r])/, '').trim();
      if (v === '') return;
      if (TEXT.includes(name)) out[name] = v;
      else if (NUMBERS.includes(name)) out[name] = /^\d+([.,]0+)?$/.test(v) ? parseInt(v, 10) : v;
      else if (name === 'type' || name === 'status') out[name] = v.toLowerCase().replace(/ /g, '_');
      else if (name === 'datefinished') out.dateFinished = date(v);
      else if (name === 'tags') out.tags = v.split(',').map((t) => t.trim()).filter(Boolean);
      else if ((name === 'audiobook' || name === 'animated') && /^(yes|true)$/i.test(v)) out[name] = true;
    });
    return out;
  });
}
