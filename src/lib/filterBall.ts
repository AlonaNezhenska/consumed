/**
 * M14: Filter ball — pure filtering, genre discovery, and bubble definitions.
 */
import { KIND_ICONS, TYPE_ICONS, kindOf, type Item, type Kind } from './model';
import { inGenre, loadCustomGenreList, mainGenre } from './genres';
import { TYPE_ENERGY_COLORS } from './energy';

export interface BubbleDef {
  id: 'all' | Kind;
  label: string;
  icon: string;
  color: string;
}

/**
 * Orbiting bubbles above the filter ball.
 * "All content" sits first so genre-only filtering across every type is one tap away.
 */
export const FILTER_BUBBLES: readonly BubbleDef[] = [
  { id: 'all', label: 'All content', icon: '✦', color: '#8a4b26' },
  { id: 'book', label: 'Literature', icon: TYPE_ICONS.book, color: TYPE_ENERGY_COLORS.book.hex },
  { id: 'manga', label: 'Manga', icon: KIND_ICONS.manga, color: '#f472b6' },
  { id: 'movie', label: 'Films', icon: TYPE_ICONS.movie, color: TYPE_ENERGY_COLORS.movie.hex },
  { id: 'series', label: 'Series', icon: TYPE_ICONS.series, color: TYPE_ENERGY_COLORS.series.hex },
  { id: 'anime', label: 'Anime', icon: KIND_ICONS.anime, color: '#a78bfa' },
  { id: 'fanfiction', label: 'Fan fiction', icon: TYPE_ICONS.fanfiction, color: TYPE_ENERGY_COLORS.fanfiction.hex },
  { id: 'podcast', label: 'Podcasts', icon: TYPE_ICONS.podcast, color: TYPE_ENERGY_COLORS.podcast.hex },
  { id: 'game', label: 'Games', icon: TYPE_ICONS.game, color: TYPE_ENERGY_COLORS.game.hex },
  { id: 'album', label: 'Albums', icon: TYPE_ICONS.album, color: TYPE_ENERGY_COLORS.album.hex },
  { id: 'article', label: 'Articles', icon: TYPE_ICONS.article, color: TYPE_ENERGY_COLORS.article.hex },
  { id: 'course', label: 'Courses', icon: TYPE_ICONS.course, color: TYPE_ENERGY_COLORS.course.hex },
  { id: 'other', label: 'Other', icon: TYPE_ICONS.other, color: TYPE_ENERGY_COLORS.other.hex },
] as const;

export function toggleTypeFilter(current: readonly Kind[], type: Kind): Kind[] {
  return current.includes(type) ? current.filter((t) => t !== type) : [...current, type];
}

/**
 * Filters items by selected types (OR within types) and optional genre (AND with types).
 * When types is empty and genre is set, filters across all content types.
 */
export function filterHomeItems(
  items: readonly Item[],
  types: readonly Kind[],
  genre: string | null,
  tag: string | null = null,
): Item[] {
  const active = items.filter((i) => i.deletedAt === undefined);
  const custom = loadCustomGenreList();
  const tLower = tag?.trim().toLowerCase() ?? null;
  return active.filter((item) => {
    if (types.length > 0 && !types.includes(kindOf(item))) return false;
    if (genre?.trim() && !inGenre(item.genre, genre, custom)) return false;
    if (tLower && !item.tags.some((t) => t.trim().toLowerCase() === tLower)) return false;
    return true;
  });
}

/**
 * The genres in the given types (or across everything), A to Z. Once one is
 * chosen, the subgenres you have of it come right after it.
 */
export function genresForSelection(items: readonly Item[], types: readonly Kind[], chosen: string | null = null): string[] {
  const custom = loadCustomGenreList();
  const main = new Map<string, string>();
  const subs = new Map<string, string>();
  const open = chosen?.trim() ? mainGenre(chosen, custom).toLowerCase() : null;
  for (const item of items) {
    if (item.deletedAt !== undefined) continue;
    if (types.length > 0 && !types.includes(kindOf(item))) continue;
    const g = item.genre?.trim();
    if (!g) continue;
    const m = mainGenre(g, custom);
    if (!main.has(m.toLowerCase())) main.set(m.toLowerCase(), m);
    if (m.toLowerCase() === open && m.toLowerCase() !== g.toLowerCase() && !subs.has(g.toLowerCase())) subs.set(g.toLowerCase(), g);
  }
  const az = (a: string, b: string) => a.localeCompare(b);
  return [...main.values()].sort(az).flatMap((m) => (m.toLowerCase() === open ? [m, ...[...subs.values()].sort(az)] : [m]));
}

/**
 * Your own tags within the current type and genre filter, most used first,
 * so the tray can offer every tag in your library.
 */
export function tagsForSelection(
  items: readonly Item[],
  types: readonly Kind[],
  genre: string | null = null,
): string[] {
  const counts = new Map<string, { label: string; n: number }>();
  for (const item of items) {
    if (item.deletedAt !== undefined) continue;
    if (types.length > 0 && !types.includes(kindOf(item))) continue;
    if (genre?.trim() && !inGenre(item.genre, genre)) continue;
    for (const raw of item.tags) {
      const t = raw.trim();
      if (!t) continue;
      const key = t.toLowerCase();
      const hit = counts.get(key);
      if (hit) hit.n++;
      else counts.set(key, { label: t, n: 1 });
    }
  }
  return [...counts.values()].sort((a, b) => b.n - a.n || a.label.localeCompare(b.label)).map((c) => c.label);
}

export function describeBallFace(types: readonly Kind[], genre: string | null, tag: string | null = null): string {
  if (tag) {
    const base = describeBallFace(types, genre);
    return base === 'All' ? `#${tag}` : `${base} · #${tag}`;
  }
  const labels = types.map((t) => FILTER_BUBBLES.find((b) => b.id === t)?.label ?? t);
  if (labels.length === 0 && !genre) return 'All';
  if (labels.length === 0 && genre) return genre;
  const head = labels.length <= 2 ? labels.join(' + ') : `${labels.length} types`;
  return genre ? `${head} · ${genre}` : head;
}
