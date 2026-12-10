<script lang="ts">
  import { setSeasons, updateItem } from './db';
  import { draftFromItem, draftToInput } from './draft';
  import { MAX_EPISODES, nextUp, progressOf, seasonLabel, seasonNumber, toggleEpisode, toggleSeason, watchedUpTo, type Season } from './episodes';
  import { lookupSetting } from './lookupSetting.svelte';
  import type { Item } from './model';
  import { getDetails } from './search/client';

  /**
   * Following a series or podcast episode by episode: seasons as rows of
   * little tiles you tick off, what's next, and how far along you are.
   */
  interface Props {
    item: Item;
    onchanged: (item: Item) => void;
  }
  let { item, onchanged }: Props = $props();

  const seasons = $derived(item.seasons ?? []);
  const progress = $derived(progressOf(seasons));
  const next = $derived(nextUp(seasons));
  const pct = $derived(progress.total ? Math.round((progress.watched / progress.total) * 100) : 0);
  let open = $state<Record<number, boolean>>({});
  let message = $state('');
  let busy = $state(false);

  async function save(list: Season[], note = '') {
    busy = true;
    try {
      const saved = await setSeasons(item.id, list);
      if (saved) onchanged(saved);
      message = note;
    } catch {
      message = "Couldn't save that. Try again.";
    } finally {
      busy = false;
    }
  }

  /** When everything's watched, offer to mark it finished; starting it moves Want to In progress. */
  async function statusFollow(list: Season[]) {
    const p = progressOf(list);
    if (item.status === 'want' && p.watched > 0) {
      const saved = await updateItem(item.id, { ...draftToInput({ ...draftFromItem(item), status: 'in_progress' }), seasons: list });
      onchanged(saved);
    }
  }

  /** After ticking an episode with unseen ones before it: offer to mark those too. */
  let offer = $state<{ n: number; e: number } | null>(null);

  async function tick(n: number, e: number) {
    const s = seasons.find((x) => x.n === n);
    const marking = !!s && !s.watched.includes(e);
    const list = toggleEpisode(seasons, n, e);
    await save(list);
    await statusFollow(list);
    const before = marking && (list.some((x) => x.n > 0 && x.n < n && x.watched.length < x.episodes) || Array.from({ length: e - 1 }, (_, i) => i + 1).some((k) => !list.find((x) => x.n === n)!.watched.includes(k)));
    offer = before ? { n, e } : null;
  }

  async function catchUp(n: number, e: number) {
    offer = null;
    const list = watchedUpTo(seasons, n, e);
    await save(list, `Marked everything up to ${n ? `S${n} ` : ''}E${e} as seen.`);
    await statusFollow(list);
  }

  async function markFinished() {
    const saved = await updateItem(item.id, { ...draftToInput({ ...draftFromItem(item), status: 'finished' }), seasons });
    onchanged(saved);
    message = 'Marked as finished.';
  }

  // --- Adding seasons ---
  let adding = $state(false);
  let newN = $state('');
  let newEps = $state('');
  let newName = $state('');
  let addError = $state('');

  async function addSeason(e: SubmitEvent) {
    e.preventDefault();
    const n = Number(newN);
    const eps = Number(newEps);
    if (!Number.isInteger(n) || n < 0 || n > 999) return void (addError = 'Season number: a whole number (0 for specials).');
    if (!Number.isInteger(eps) || eps < 1 || eps > MAX_EPISODES) return void (addError = `Episodes: a whole number from 1 to ${MAX_EPISODES}.`);
    if (seasons.some((s) => s.n === n)) return void (addError = 'That season is already here.');
    addError = '';
    await save([...seasons, { n, episodes: eps, watched: [], ...(newName.trim() ? { name: newName.trim() } : {}) }], `Added ${n === 0 ? 'specials' : `season ${n}`}.`);
    newN = String(n + 1);
    newEps = '';
    newName = '';
  }

  function startAdding() {
    adding = true;
    const last = seasons.filter((s) => s.n > 0).at(-1);
    newN = String((last?.n ?? 0) + 1);
    newEps = last ? String(last.episodes) : '';
  }

  async function removeSeason(n: number) {
    await save(seasons.filter((s) => s.n !== n), 'Season removed.');
  }

  /** Seasons and episode counts from the database it was found in. */
  let filling = $state(false);
  const canFill = $derived(lookupSetting.on && !!item.meta?.source && item.meta.source.provider !== 'url');
  async function fillIn() {
    const src = item.meta?.source;
    if (!src) return;
    filling = true;
    message = '';
    try {
      const full = await getDetails({
        key: `${src.provider}:${src.id}`, provider: src.provider, providerId: src.id, category: item.type,
        title: item.meta?.original?.title ?? item.title, ...(item.meta?.identifiers ? { identifiers: item.meta.identifiers } : {}),
      });
      const found = new Map<number, Season>();
      for (const h of full?.relations ?? []) {
        if (h.kind !== 'has_part' || !h.episodes) continue;
        const n = seasonNumber(h.title);
        if (n === null || found.has(n)) continue;
        found.set(n, { n, episodes: Math.min(h.episodes, MAX_EPISODES), watched: [] });
      }
      if (!found.size) {
        message = "Couldn't find episode counts for this one. You can add seasons yourself.";
        return;
      }
      // Keep what you've ticked; add seasons that weren't here.
      const merged = [...seasons];
      for (const s of found.values()) {
        const have = merged.find((x) => x.n === s.n);
        if (!have) merged.push(s);
        else if (have.episodes < s.episodes) have.episodes = s.episodes;
      }
      await save(merged, `Found ${found.size} ${found.size === 1 ? 'season' : 'seasons'}.`);
    } catch {
      message = "Couldn't look that up right now.";
    } finally {
      filling = false;
    }
  }
</script>

<section class="episodes" aria-labelledby="ep-title">
  <h2 id="ep-title">{item.type === 'podcast' ? 'Episodes' : 'Seasons and episodes'}</h2>

  {#if seasons.length}
    <div class="summary">
      <div class="bar" role="progressbar" aria-label="Episodes seen" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.watched} aria-valuetext={`${progress.watched} of ${progress.total} episodes`}>
        <span style:width={`${pct}%`}></span>
      </div>
      <p>
        <strong>{progress.watched}</strong> of {progress.total} episodes seen{#if next}. Next up: <strong>{next.season.n ? `S${next.season.n} ` : ''}E{next.episode}</strong>{/if}.
      </p>
      {#if next}
        <button type="button" class="soft" disabled={busy} onclick={() => tick(next.season.n, next.episode)}>Seen {next.season.n ? `S${next.season.n} ` : ''}E{next.episode}</button>
      {:else if item.status !== 'finished'}
        <button type="button" class="soft" disabled={busy} onclick={markFinished}>All seen. Mark as finished</button>
      {/if}
    </div>

    <ul class="seasons">
      {#each seasons as s (s.n)}
        {@const done = s.watched.length === s.episodes}
        <li>
          <div class="s-head">
            <button type="button" class="s-toggle" aria-expanded={open[s.n] ?? !done} onclick={() => (open = { ...open, [s.n]: !(open[s.n] ?? !done) })}>
              <span class="s-name">{seasonLabel(s)}</span>
              <span class="s-count">{s.watched.length}/{s.episodes}{done ? ' ✓' : ''}</span>
            </button>
            <button type="button" class="mini" disabled={busy} onclick={() => save(toggleSeason(seasons, s.n))}>{done ? 'Unmark all' : 'Seen all'}</button>
            <button type="button" class="mini x" aria-label={`Remove ${seasonLabel(s)}`} disabled={busy} onclick={() => removeSeason(s.n)}>✕</button>
          </div>
          {#if open[s.n] ?? !done}
            <ol class="eps" aria-label={`${seasonLabel(s)} episodes`}>
              {#each Array.from({ length: s.episodes }, (_, i) => i + 1) as e (e)}
                {@const seen = s.watched.includes(e)}
                <li>
                  <button
                    type="button"
                    class="ep"
                    class:seen
                    aria-pressed={seen}
                    aria-label={`Episode ${e}`}
                    disabled={busy}
                    onclick={() => tick(s.n, e)}
                  >{e}</button>
                </li>
              {/each}
            </ol>
          {/if}
          {#if offer && offer.n === s.n}
            <p class="offer">
              <button type="button" class="mini" onclick={() => offer && catchUp(offer.n, offer.e)}>Mark everything before {s.n ? `S${s.n} ` : ''}E{offer.e} as seen too</button>
              <button type="button" class="mini x" aria-label="No thanks" onclick={() => (offer = null)}>✕</button>
            </p>
          {/if}
        </li>
      {/each}
    </ul>
  {:else}
    <p class="empty">Add the {item.type === 'podcast' ? 'episodes' : 'seasons'} to tick off episodes as you go{canFill ? ', or fill them in from where you found it' : ''}.</p>
  {/if}

  <div class="actions">
    <button type="button" class="soft" aria-expanded={adding} onclick={() => (adding ? (adding = false) : startAdding())}>{item.type === 'podcast' && !seasons.length ? 'Add episodes' : 'Add a season'}</button>
    {#if canFill}
      <button type="button" class="soft" disabled={filling} onclick={fillIn}>{filling ? 'Looking…' : 'Fill in seasons'}</button>
    {/if}
  </div>

  {#if adding}
    <form class="add" onsubmit={addSeason}>
      <label><span>Season</span><input type="number" inputmode="numeric" min="0" max="999" bind:value={newN} required /></label>
      <label><span>Episodes</span><input type="number" inputmode="numeric" min="1" max={MAX_EPISODES} bind:value={newEps} required /></label>
      <label class="grow"><span>Name <span class="opt">(optional)</span></span><input bind:value={newName} maxlength="80" placeholder="Book One: Water" /></label>
      <button type="submit" class="soft" disabled={busy}>Add</button>
      {#if addError}<p class="error" role="alert">{addError}</p>{/if}
    </form>
  {/if}

  <p class="status" role="status">{message}</p>
</section>

<style>
  .episodes {
    margin-top: var(--space-5);
  }

  h2 {
    font-size: var(--text-lg);
  }

  .summary {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
  }

  .summary p {
    flex: 1 1 12rem;
    margin: 0;
  }

  .bar {
    flex-basis: 100%;
    height: 0.6rem;
    overflow: hidden;
    border-radius: var(--radius-pill);
    background: var(--surface-2);
  }

  .bar span {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: var(--type-series);
  }

  @media (prefers-reduced-motion: no-preference) {
    .bar span {
      transition: width 0.3s ease;
    }
  }

  .seasons {
    margin: var(--space-3) 0 0;
    padding: 0;
    list-style: none;
  }

  .seasons > li {
    border-bottom: 1px solid var(--border);
  }

  .s-head {
    display: flex;
    align-items: center;
    gap: var(--space-1);
  }

  .s-toggle {
    flex: 1;
    display: flex;
    justify-content: space-between;
    min-height: var(--target);
    padding: 0 var(--space-1);
    border: 0;
    background: none;
    color: var(--text);
    font: inherit;
    cursor: pointer;
  }

  .s-name {
    font-weight: 700;
  }

  .s-count {
    color: var(--text-muted);
    font-variant-numeric: tabular-nums;
  }

  .mini {
    min-height: var(--target);
    padding: 0 var(--space-2);
    border: 1px solid var(--border);
    border-radius: var(--radius-pill);
    background: var(--surface);
    color: var(--text);
    font-size: var(--text-sm);
    cursor: pointer;
  }

  .mini.x {
    min-width: var(--target);
    border: 0;
    background: none;
    color: var(--text-muted);
  }

  .offer {
    display: flex;
    gap: var(--space-1);
    margin: 0 0 var(--space-3);
  }

  .eps {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(2.75rem, 1fr));
    gap: 0.35rem;
    margin: 0 0 var(--space-3);
    padding: 0;
    list-style: none;
  }

  .ep {
    width: 100%;
    min-height: var(--target);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface);
    color: var(--text);
    font-variant-numeric: tabular-nums;
    cursor: pointer;
  }

  .ep.seen {
    border-color: transparent;
    background: var(--type-series);
    color: #fff;
    font-weight: 700;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-top: var(--space-3);
  }

  .soft {
    min-height: var(--target);
    padding: 0 var(--space-4);
    border: 1px solid var(--accent);
    border-radius: var(--radius-pill);
    background: transparent;
    color: var(--accent);
    font-weight: 700;
    cursor: pointer;
  }

  .add {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--space-2);
    margin-top: var(--space-3);
    padding: var(--space-3);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
  }

  .add label {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    width: 6rem;
    font-size: var(--text-sm);
  }

  .add .grow {
    flex: 1 1 12rem;
  }

  .add input {
    min-height: var(--target);
    padding: 0 var(--space-2);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface);
    color: var(--text);
  }

  .opt,
  .empty,
  .status {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .status:empty {
    display: none;
  }

  .error {
    flex-basis: 100%;
    margin: 0;
    color: var(--danger, #b3261e);
    font-size: var(--text-sm);
  }
</style>
