/**
 * Home-screen widget data (M9).
 *
 * Builds a small, JSON-serializable snapshot of what you're reading/watching
 * right now and what you finished this month. When consumed runs inside the
 * mobile WebView, it posts this snapshot to the native shell so iOS WidgetKit
 * and Android AppWidget can display it without opening the web app.
 */
import { ITEM_TYPES, TYPE_ICONS, today, type Item, type ItemType } from './model';

export const WIDGET_SNAPSHOT_VERSION = 1;
export const MAX_WIDGET_IN_PROGRESS = 3;

export interface WidgetItem {
  id: string;
  title: string;
  creator?: string;
  type: ItemType;
  icon: string;
  dateFinished: string;
}

export interface WidgetSnapshot {
  version: typeof WIDGET_SNAPSHOT_VERSION;
  updatedAt: string;
  monthLabel: string;
  monthCount: number;
  yearCount: number;
  inProgress: WidgetItem[];
  latestFinished: WidgetItem | null;
  summary: string;
}

export interface WidgetBridgeMessage {
  type: 'consumed:widget';
  snapshot: WidgetSnapshot;
}

declare global {
  interface Window {
    ReactNativeWebView?: {
      postMessage: (message: string) => void;
    };
  }
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const;

function toWidgetItem(item: Item): WidgetItem {
  return {
    id: item.id,
    title: item.title,
    ...(item.creator ? { creator: item.creator } : {}),
    type: item.type,
    icon: TYPE_ICONS[item.type],
    dateFinished: item.dateFinished,
  };
}

/**
 * Builds the compact home-screen widget snapshot from the library.
 * Ignores items in Recently deleted.
 */
export function buildWidgetSnapshot(items: Item[], now = new Date()): WidgetSnapshot {
  const active = items.filter((i) => i.deletedAt === undefined);
  const todayStr = today(now);
  const yearPrefix = todayStr.slice(0, 4);
  const monthPrefix = todayStr.slice(0, 7);
  const monthLabel = MONTH_NAMES[now.getMonth()] ?? 'This month';

  const finished = active.filter((i) => i.status === 'finished');
  const monthCount = finished.filter((i) => i.dateFinished.startsWith(monthPrefix)).length;
  const yearCount = finished.filter((i) => i.dateFinished.startsWith(yearPrefix)).length;

  const inProgress = active
    .filter((i) => i.status === 'in_progress' || i.status === 'revisiting')
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, MAX_WIDGET_IN_PROGRESS)
    .map(toWidgetItem);

  const latest = [...finished].sort((a, b) =>
    b.dateFinished.localeCompare(a.dateFinished) || b.updatedAt - a.updatedAt,
  )[0];

  const summary =
    monthCount === 0
      ? `Nothing finished in ${monthLabel} yet`
      : `${monthLabel}: ${monthCount} ${monthCount === 1 ? 'item' : 'items'}`;

  return {
    version: WIDGET_SNAPSHOT_VERSION,
    updatedAt: now.toISOString(),
    monthLabel,
    monthCount,
    yearCount,
    inProgress,
    latestFinished: latest ? toWidgetItem(latest) : null,
    summary,
  };
}

function isWidgetItem(v: unknown): v is WidgetItem {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const r = v as Record<string, unknown>;
  if (typeof r.id !== 'string' || r.id.length === 0 || r.id.length > 64) return false;
  if (typeof r.title !== 'string' || r.title.length === 0 || r.title.length > 200) return false;
  if (r.creator !== undefined && (typeof r.creator !== 'string' || r.creator.length > 200)) return false;
  if (typeof r.type !== 'string' || !(ITEM_TYPES as readonly string[]).includes(r.type)) return false;
  if (typeof r.icon !== 'string' || r.icon.length === 0 || r.icon.length > 8) return false;
  if (typeof r.dateFinished !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(r.dateFinished)) return false;
  return true;
}

/** Validates an untrusted widget snapshot payload. */
export function validateWidgetSnapshot(raw: unknown): WidgetSnapshot | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (r.version !== WIDGET_SNAPSHOT_VERSION) return null;
  if (typeof r.updatedAt !== 'string' || r.updatedAt.length > 40) return null;
  if (typeof r.monthLabel !== 'string' || r.monthLabel.length === 0 || r.monthLabel.length > 32) return null;
  if (typeof r.monthCount !== 'number' || !Number.isInteger(r.monthCount) || r.monthCount < 0) return null;
  if (typeof r.yearCount !== 'number' || !Number.isInteger(r.yearCount) || r.yearCount < 0) return null;
  if (typeof r.summary !== 'string' || r.summary.length === 0 || r.summary.length > 120) return null;
  if (!Array.isArray(r.inProgress) || r.inProgress.length > MAX_WIDGET_IN_PROGRESS) return null;
  if (!r.inProgress.every(isWidgetItem)) return null;
  if (r.latestFinished !== null && !isWidgetItem(r.latestFinished)) return null;
  return r as unknown as WidgetSnapshot;
}

/**
 * Posts the latest widget snapshot to the native mobile shell when running
 * inside the Expo WebView. No-op in regular browsers.
 */
export function postWidgetSnapshot(items: Item[], now = new Date()): WidgetSnapshot {
  const snapshot = buildWidgetSnapshot(items, now);
  if (typeof window !== 'undefined' && typeof window.ReactNativeWebView?.postMessage === 'function') {
    const message: WidgetBridgeMessage = { type: 'consumed:widget', snapshot };
    try {
      window.ReactNativeWebView.postMessage(JSON.stringify(message));
    } catch {
      // Never interrupt the web app if the native bridge isn't ready.
    }
  }
  return snapshot;
}
