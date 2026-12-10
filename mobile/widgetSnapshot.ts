/**
 * Shared contract for widget data posted from the web app's WebView to the
 * Expo shell (and stored for native iOS WidgetKit / Android AppWidget).
 */
export interface WidgetItem {
  id: string;
  title: string;
  creator?: string;
  type: string;
  icon: string;
  dateFinished: string;
}

export interface WidgetSnapshot {
  version: 1;
  updatedAt: string;
  monthLabel: string;
  monthCount: number;
  yearCount: number;
  inProgress: WidgetItem[];
  latestFinished: WidgetItem | null;
  summary: string;
}

/** Parses and validates a WebView postMessage payload from consumed. */
export function parseWidgetMessage(raw: string): WidgetSnapshot | null {
  if (raw.length > 32_768) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return null;
  const msg = data as Record<string, unknown>;
  if (msg.type !== 'consumed:widget' || typeof msg.snapshot !== 'object' || msg.snapshot === null) return null;
  const s = msg.snapshot as Record<string, unknown>;
  if (
    s.version !== 1 ||
    typeof s.updatedAt !== 'string' ||
    typeof s.monthLabel !== 'string' ||
    typeof s.monthCount !== 'number' ||
    typeof s.yearCount !== 'number' ||
    typeof s.summary !== 'string' ||
    !Array.isArray(s.inProgress)
  ) {
    return null;
  }
  return s as unknown as WidgetSnapshot;
}

/**
 * Turns a widget deep link (consumed://add or consumed://item/<id>) into a
 * URL inside the hosted web app.
 */
export function resolveWidgetLink(url: string | null, baseWebUrl: string): string | null {
  if (!url) return null;
  if (url === 'consumed://add') return `${baseWebUrl.replace(/\/$/, '')}/?add=1`;
  const m = /^consumed:\/\/item\/([0-9a-f-]{36})$/i.exec(url);
  if (m) return `${baseWebUrl.replace(/\/$/, '')}/#/item/${m[1]}`;
  return null;
}
