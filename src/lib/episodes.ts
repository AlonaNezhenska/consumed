/**
 * Following a series (or a podcast) season by season, episode by episode.
 * Stored on the item as `seasons`; checked like every other field.
 */

export interface Season {
  /** Season number; 0 for specials. */
  n: number;
  name?: string;
  /** How many episodes it has. */
  episodes: number;
  /** Episode numbers you've watched or heard (1-based). */
  watched: number[];
}

export const MAX_SEASONS = 100;
export const MAX_EPISODES = 2000;

/** Checked seasons, sorted by number; undefined when there's nothing usable. */
export function cleanSeasons(raw: unknown): Season[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out = new Map<number, Season>();
  for (const s of raw.slice(0, MAX_SEASONS)) {
    if (!s || typeof s !== 'object' || Array.isArray(s)) continue;
    const o = s as Record<string, unknown>;
    if (!Number.isInteger(o.n) || (o.n as number) < 0 || (o.n as number) > 999) continue;
    if (!Number.isInteger(o.episodes) || (o.episodes as number) < 1 || (o.episodes as number) > MAX_EPISODES) continue;
    const total = o.episodes as number;
    const watched = Array.isArray(o.watched)
      ? [...new Set(o.watched.filter((e): e is number => Number.isInteger(e) && (e as number) >= 1 && (e as number) <= total))].sort((a, b) => a - b)
      : [];
    const season: Season = { n: o.n as number, episodes: total, watched };
    if (typeof o.name === 'string' && o.name.trim() && o.name.trim().length <= 80) season.name = o.name.trim();
    if (!out.has(season.n)) out.set(season.n, season);
  }
  const list = [...out.values()].sort((a, b) => (a.n === 0 ? 1 : b.n === 0 ? -1 : a.n - b.n));
  return list.length ? list : undefined;
}

export const seasonLabel = (s: Season) => s.name ?? (s.n === 0 ? 'Specials' : `Season ${s.n}`);

export function progressOf(seasons: readonly Season[] | undefined): { watched: number; total: number } {
  let watched = 0;
  let total = 0;
  for (const s of seasons ?? []) {
    watched += s.watched.length;
    total += s.episodes;
  }
  return { watched, total };
}

/** The next episode to watch: the first unwatched one, in order (specials last). */
export function nextUp(seasons: readonly Season[] | undefined): { season: Season; episode: number } | null {
  for (const s of seasons ?? []) {
    if (s.n === 0) continue;
    for (let e = 1; e <= s.episodes; e++) if (!s.watched.includes(e)) return { season: s, episode: e };
  }
  return null;
}

export function toggleEpisode(seasons: readonly Season[], n: number, episode: number): Season[] {
  return seasons.map((s) =>
    s.n !== n ? s : { ...s, watched: s.watched.includes(episode) ? s.watched.filter((e) => e !== episode) : [...s.watched, episode].sort((a, b) => a - b) },
  );
}

/** Marks a season all watched, or clears it if it already was. */
export function toggleSeason(seasons: readonly Season[], n: number): Season[] {
  return seasons.map((s) => {
    if (s.n !== n) return s;
    const all = s.watched.length === s.episodes;
    return { ...s, watched: all ? [] : Array.from({ length: s.episodes }, (_, i) => i + 1) };
  });
}

/** Everything up to and including this episode watched (catching up). */
export function watchedUpTo(seasons: readonly Season[], n: number, episode: number): Season[] {
  return seasons.map((s) => {
    if (s.n === 0) return s;
    if (s.n < n) return { ...s, watched: Array.from({ length: s.episodes }, (_, i) => i + 1) };
    if (s.n === n) return { ...s, watched: [...new Set([...s.watched, ...Array.from({ length: episode }, (_, i) => i + 1)])].sort((a, b) => a - b) };
    return s;
  });
}

/** "Adventure Time, season 5" / "Season 5" / "Adventure Time: Season 5" → 5. */
export function seasonNumber(title: string): number | null {
  const m = /\b(?:season|series|staffel|saison|temporada)\s*(\d{1,3})\b/i.exec(title) ?? /\bS(\d{1,2})\b/.exec(title);
  return m ? Number(m[1]) : /\bspecials?\b/i.test(title) ? 0 : null;
}
