/**
 * What the app was opened with: a home-screen shortcut (?add=book) or a
 * shared link (?share_title=…&share_text=…&share_url=…). Shared data comes
 * from another app, so it is treated like any other input: only expected
 * keys, plain strings, length-limited, links must be http(s). The query is
 * then removed from the address bar so it doesn't linger in history.
 */
import { ITEM_TYPES, LIMITS, type ItemType } from './model';

export interface Launch {
  type?: ItemType;
  title?: string;
  note?: string;
}

const clean = (v: string | null, max: number) => {
  if (v === null) return undefined;
  // Drop control characters, collapse whitespace.
  const t = v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  return t ? t.slice(0, max) : undefined;
};

function safeUrl(v: string | undefined): string | undefined {
  if (!v) return undefined;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href.slice(0, 2000) : undefined;
  } catch {
    return undefined;
  }
}

export function parseLaunch(search: string): Launch | null {
  const p = new URLSearchParams(search);
  const out: Launch = {};
  const add = p.get('add');
  if (add && (ITEM_TYPES as readonly string[]).includes(add)) out.type = add as ItemType;

  const title = clean(p.get('share_title'), LIMITS.title);
  const text = clean(p.get('share_text'), 1000);
  // Many apps put the link in "text" instead of "url".
  const url = safeUrl(clean(p.get('share_url'), 2000)) ?? safeUrl(text?.match(/https?:\/\/\S+/)?.[0]);
  const textWithoutUrl = url && text ? text.replace(url, '').trim() || undefined : text;

  if (title || text || url) {
    out.title = title ?? (textWithoutUrl && textWithoutUrl.length <= LIMITS.title ? textWithoutUrl : undefined) ?? '';
    const noteParts = [title && textWithoutUrl && textWithoutUrl !== title ? textWithoutUrl : undefined, url].filter(Boolean);
    if (noteParts.length) out.note = noteParts.join('\n').slice(0, LIMITS.note);
  }
  return Object.keys(out).length ? out : null;
}
