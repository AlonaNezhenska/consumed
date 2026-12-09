<script lang="ts">
  import { ITEM_TYPES, TYPE_ICONS, TYPE_LABELS, type Item, type ItemType } from './model';
  import { bigNumber, finished, hoursText, totals } from './insights';
  import { GENRES } from './genres';
  import { AIError, isReady, loadAI, suggestGenres } from './ai';
  import { setGenres } from './db';
  import { navigate, routeHash } from './router.svelte';
  import Cover from './Cover.svelte';

  /** Everything finished, shown as covers on shelves. */
  interface Props {
    items: Item[];
    onopen: (item: Item) => void;
    onchanged: () => void;
  }
  let { items, onopen, onchanged }: Props = $props();

  type GroupBy = 'genre' | 'year' | 'type';
  const AUDIO_KEY = 'consumed:count-audio';

  let types = $state<ItemType[]>([]);
  let groupBy = $state<GroupBy>('genre');
  let includeAudio = $state(readAudio());

  function readAudio(): boolean {
    try {
      return localStorage.getItem(AUDIO_KEY) !== 'off';
    } catch {
      return true;
    }
  }
  $effect(() => {
    try {
      if (includeAudio) localStorage.removeItem(AUDIO_KEY);
      else localStorage.setItem(AUDIO_KEY, 'off');
    } catch {
      /* not remembered */
    }
  });

  const done = $derived(finished(items));
  const presentTypes = $derived(ITEM_TYPES.filter((t) => done.some((i) => i.type === t)));
  const shown = $derived(types.length ? done.filter((i) => types.includes(i.type)) : done);
  const sum = $derived(totals(shown, includeAudio));
  const hasReading = $derived(shown.some((i) => i.type === 'book' || i.type === 'fanfiction' || i.type === 'article'));
  const hasWatching = $derived(shown.some((i) => i.type === 'movie' || i.type === 'series'));

  const groups = $derived.by(() => {
    const map = new Map<string, Item[]>();
    const keyOf = (i: Item) =>
      groupBy === 'genre' ? (i.genre ?? '') : groupBy === 'year' ? i.dateFinished.slice(0, 4) : i.type;
    for (const i of [...shown].sort((a, b) => b.dateFinished.localeCompare(a.dateFinished))) {
      const k = keyOf(i);
      map.set(k, [...(map.get(k) ?? []), i]);
    }
    const entries = [...map.entries()];
    if (groupBy === 'year') entries.sort((a, b) => b[0].localeCompare(a[0]));
    else if (groupBy === 'type') entries.sort((a, b) => ITEM_TYPES.indexOf(a[0] as ItemType) - ITEM_TYPES.indexOf(b[0] as ItemType));
    else entries.sort((a, b) => (a[0] === '' ? 1 : b[0] === '' ? -1 : b[1].length - a[1].length || a[0].localeCompare(b[0])));
    return entries.map(([key, list]) => ({
      key,
      label: groupBy === 'type' ? TYPE_LABELS[key as ItemType] : key || 'No category yet',
      list,
    }));
  });

  function toggle(t: ItemType) {
    types = types.includes(t) ? types.filter((x) => x !== t) : [...types, t];
  }

  // --- Sorting into categories with AI ---
  let sorting = $state(false);
  let progress = $state('');
  let sortMessage = $state('');
  let resort = $state(false);
  let suggestions = $state<{ item: Item; genre: string; use: boolean }[] | null>(null);
  const uncategorised = $derived(shown.filter((i) => !i.genre).length);
  const ownGenres = $derived([...new Set(items.map((i) => i.genre).filter((g): g is string => !!g))]);
  const genreChoices = $derived([...new Set([...GENRES, ...ownGenres])].sort((a, b) => a.localeCompare(b)));

  async function sort() {
    const settings = loadAI();
    if (!isReady(settings)) {
      sortMessage = 'setup';
      return;
    }
    const todo = resort ? shown : shown.filter((i) => !i.genre);
    if (todo.length === 0) {
      sortMessage = 'Everything here already has a category.';
      return;
    }
    sorting = true;
    sortMessage = '';
    suggestions = null;
    progress = `Sorting 0 of ${todo.length}…`;
    try {
      const out = await suggestGenres(settings, todo, ownGenres, (d, t) => (progress = `Sorting ${d} of ${t}…`));
      suggestions = todo
        .filter((i) => out.has(i.id) && out.get(i.id) !== i.genre)
        .map((item) => ({ item, genre: out.get(item.id)!, use: true }));
      const missing = todo.length - out.size;
      sortMessage = suggestions.length === 0
        ? 'No new suggestions.'
        : `${suggestions.length} suggestions. Check them, then apply.${missing > 0 ? ` ${missing} couldn't be sorted.` : ''}`;
    } catch (e) {
      sortMessage = e instanceof AIError ? e.message : 'Sorting failed. Try again.';
    } finally {
      sorting = false;
      progress = '';
    }
  }

  async function apply() {
    if (!suggestions) return;
    const chosen = new Map(suggestions.filter((s) => s.use).map((s) => [s.item.id, s.genre]));
    await setGenres(chosen);
    sortMessage = `${chosen.size} ${chosen.size === 1 ? 'item' : 'items'} sorted.`;
    suggestions = null;
    groupBy = 'genre';
    onchanged();
  }
</script>

{#if done.length === 0}
  <p class="empty">Nothing finished yet. When you mark something finished, it goes on your shelf.</p>
{:else}
  <section class="totals" aria-label="Totals">
    {#if hasReading || !hasWatching}
      <div class="stat">
        <span class="big">{bigNumber(sum.words)}</span>
        <span class="what">words read</span>
        {#if sum.unmeasured}<span class="small">{sum.unmeasured} without a length yet</span>{/if}
      </div>
    {/if}
    {#if hasWatching || !hasReading}
      <div class="stat">
        <span class="big">{hoursText(sum.minutes)}</span>
        <span class="what">of films and series</span>
      </div>
    {/if}
    <div class="stat">
      <span class="big">{shown.length}</span>
      <span class="what">finished</span>
    </div>
    {#if sum.audiobooks > 0}
      <label class="switch">
        <input type="checkbox" role="switch" bind:checked={includeAudio} />
        Count audiobooks as read ({sum.audiobooks})
      </label>
    {/if}
  </section>
  <p class="fine">Words are estimated from pages (250 a page) when there's no word count. Add pages, words or minutes under “More details” when you edit an item.</p>

  <div class="filters" role="group" aria-label="Show">
    <button type="button" class="chip" aria-pressed={types.length === 0} onclick={() => (types = [])}>All</button>
    {#each presentTypes as t (t)}
      <button type="button" class="chip" style:--chip={`var(--type-${t})`} aria-pressed={types.includes(t)} onclick={() => toggle(t)}>
        <span aria-hidden="true">{types.includes(t) ? '✓' : TYPE_ICONS[t]}</span>{TYPE_LABELS[t]}
      </button>
    {/each}
  </div>

  <div class="bar">
    <label for="group-by">Group by</label>
    <select id="group-by" bind:value={groupBy}>
      <option value="genre">Category</option>
      <option value="year">Year</option>
      <option value="type">Type</option>
    </select>
  </div>

  <section class="sorter" aria-labelledby="sort-title">
    <h2 id="sort-title" class="visually-hidden">Sort into categories</h2>
    <div class="sort-row">
      <button type="button" class="primary" onclick={sort} disabled={sorting}>
        {sorting ? 'Sorting…' : 'Sort into categories with AI'}
      </button>
      <label class="small-check"><input type="checkbox" bind:checked={resort} /> Re-sort ones with a category</label>
    </div>
    <p class="hint" role="status">
      {#if progress}{progress}{:else if sortMessage === 'setup'}
        Set up Gemma in <a href={routeHash.settings} onclick={(e) => { e.preventDefault(); navigate(routeHash.settings); }}>Settings → AI categories</a> first. You can also pick categories yourself when editing.
      {:else if sortMessage}{sortMessage}{:else if uncategorised}{uncategorised} without a category.{/if}
    </p>

    {#if suggestions && suggestions.length}
      <ul class="suggestions">
        {#each suggestions as s, i (s.item.id)}
          <li>
            <input type="checkbox" id={`sg-${i}`} bind:checked={s.use} />
            <label for={`sg-${i}`} class="sg-title">{s.item.title}{#if s.item.genre} <span class="was">(was {s.item.genre})</span>{/if}</label>
            <label class="visually-hidden" for={`sg-g-${i}`}>Category for {s.item.title}</label>
            <select id={`sg-g-${i}`} bind:value={s.genre}>
              {#each genreChoices as g (g)}<option value={g}>{g}</option>{/each}
            </select>
          </li>
        {/each}
      </ul>
      <div class="sort-row">
        <button type="button" class="primary" onclick={apply}>Apply {suggestions.filter((s) => s.use).length}</button>
        <button type="button" class="link" onclick={() => { suggestions = null; sortMessage = 'Nothing changed.'; }}>Cancel</button>
      </div>
    {/if}
  </section>

  {#each groups as g (g.key)}
    <section class="shelf" aria-labelledby={`sh-${g.key || 'none'}`}>
      <h2 id={`sh-${g.key || 'none'}`}>{g.label} <span class="count">{g.list.length}</span></h2>
      <ul class="row">
        {#each g.list as item (item.id)}
          <li>
            <a
              class="book"
              href={routeHash.item(item.id)}
              style:--c={`var(--type-${item.type})`}
              onclick={(e) => { e.preventDefault(); onopen(item); }}
            >
              {#if item.type === 'movie' || item.type === 'series'}
                <!-- Films and series sit on the shelf as discs, their picture printed on top. -->
                <span class="disc" aria-hidden="true" style:--tilt={`${(item.id.charCodeAt(0) % 7) - 3}deg`}>
                  {#if item.cover}
                    <span class="disc-print"><Cover cover={item.cover} type={item.type} /></span>
                  {:else}
                    <span class="disc-print disc-marker"><span>{item.title}</span></span>
                  {/if}
                  <span class="disc-sheen"></span>
                  <span class="disc-hub"></span>
                </span>
              {:else if item.cover}
                <span class="art"><Cover cover={item.cover} type={item.type} /></span>
              {:else}
                <span class="spine" aria-hidden="true"><span class="s-icon">{TYPE_ICONS[item.type]}</span><span class="s-title">{item.title}</span></span>
              {/if}
              <span class="caption">{item.title}</span>
              {#if item.audiobook}<span class="badge">🎧<span class="visually-hidden"> audiobook</span></span>{/if}
            </a>
          </li>
        {/each}
      </ul>
    </section>
  {/each}
{/if}

<style>
  .empty {
    color: var(--text-muted);
  }

  .totals {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
    align-items: stretch;
  }

  .stat {
    flex: 1 1 8rem;
    display: flex;
    flex-direction: column;
    padding: var(--space-3) var(--space-4);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
  }

  .big {
    font-family: var(--font-serif, Georgia, serif);
    font-size: var(--text-xl);
    font-weight: 700;
  }

  .what,
  .small,
  .fine,
  .hint {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .hint:empty {
    display: none;
  }

  .switch,
  .small-check {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--target);
    cursor: pointer;
  }

  .switch {
    flex-basis: 100%;
    font-weight: 600;
  }

  input[type='checkbox'] {
    width: 1.2rem;
    height: 1.2rem;
    margin: 0;
    accent-color: var(--accent);
  }

  .filters {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin: var(--space-4) 0 var(--space-3);
  }

  .chip {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    min-height: var(--target);
    padding: 0 var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-pill);
    background: var(--surface);
    color: var(--text);
    cursor: pointer;
  }

  .chip[aria-pressed='true'] {
    border-color: var(--accent);
    background: var(--surface-2);
    font-weight: 700;
  }

  .bar {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    margin-bottom: var(--space-3);
  }

  .bar label {
    font-weight: 600;
    font-size: var(--text-sm);
  }

  select {
    min-height: var(--target);
    padding: 0 var(--space-2);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--bg);
  }

  .sorter {
    margin-bottom: var(--space-5);
  }

  .sort-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
  }

  button {
    min-height: var(--target);
    cursor: pointer;
  }

  .primary {
    padding: 0 var(--space-5);
    border: 0;
    border-radius: var(--radius-pill);
    background: var(--accent);
    color: var(--accent-text);
    font-weight: 700;
  }

  .primary:disabled {
    opacity: 0.6;
  }

  .link {
    padding: 0 var(--space-2);
    border: 0;
    background: none;
    color: var(--accent);
    text-decoration: underline;
  }

  .suggestions {
    margin: var(--space-3) 0;
    padding: 0;
    list-style: none;
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
  }

  .suggestions li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
    padding: var(--space-2) var(--space-3);
  }

  .suggestions li + li {
    border-top: 1px solid var(--border);
  }

  .sg-title {
    flex: 1 1 10rem;
    min-height: var(--target);
    display: flex;
    align-items: center;
    cursor: pointer;
  }

  .was {
    margin-left: var(--space-1);
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .shelf {
    margin-bottom: var(--space-5);
  }

  .shelf h2 {
    margin-bottom: var(--space-2);
    font-size: var(--text-lg);
  }

  .count {
    color: var(--text-muted);
    font-size: var(--text-sm);
    font-weight: 400;
  }

  /* Covers stand on a shelf: a wrapping row with a board underneath. */
  .row {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(6rem, 1fr));
    gap: var(--space-4) var(--space-3);
    margin: 0;
    padding: var(--space-3) var(--space-3) var(--space-4);
    list-style: none;
    border-bottom: 6px solid var(--border);
    border-radius: var(--radius-sm);
    background: linear-gradient(to bottom, transparent 0, var(--surface) 100%);
  }

  /* Each item fills its slot, so discs can rest on the shelf board like the books. */
  .row > li {
    display: flex;
  }

  .book {
    position: relative;
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    color: var(--text);
    text-decoration: none;
  }

  .book:focus-visible {
    outline: 3px solid var(--focus);
    outline-offset: 3px;
    border-radius: var(--radius-sm);
  }

  .art,
  .spine {
    display: block;
    aspect-ratio: 2 / 3;
    border-radius: 3px 6px 6px 3px;
    overflow: hidden;
    box-shadow: 0 2px 6px rgb(0 0 0 / 0.25);
  }

  .book:hover .art,
  .book:hover .spine {
    transform: translateY(-3px);
  }

  @media (prefers-reduced-motion: no-preference) {
    .art,
    .spine {
      transition: transform 0.15s ease;
    }
  }

  .spine {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: var(--space-2);
    border-left: 6px solid rgb(0 0 0 / 0.2);
    background: var(--c);
    color: var(--bg);
  }

  .s-title {
    font-family: var(--font-serif, Georgia, serif);
    font-size: var(--text-sm);
    font-weight: 700;
    line-height: 1.2;
    display: -webkit-box;
    -webkit-line-clamp: 5;
    line-clamp: 5;
    -webkit-box-orient: vertical;
    overflow: hidden;
    overflow-wrap: anywhere;
  }

  /* ---------- Discs (films and series) ---------- */
  .disc {
    position: relative;
    display: block;
    aspect-ratio: 1;
    margin-top: auto;
    border-radius: 50%;
    /* Bare silver: what shows where nothing is printed. */
    background:
      conic-gradient(from 30deg, #e9eaee, #b9bcc6, #f6f6f8, #a9adb8, #eceef2, #c3c6cf, #e9eaee);
    box-shadow:
      0 3px 8px rgb(0 0 0 / 0.25),
      inset 0 0 0 1px rgb(0 0 0 / 0.08);
    transform: rotate(var(--tilt, 0deg));
    /* A real hole in the middle: the shelf shows through. */
    -webkit-mask: radial-gradient(circle, transparent 0 7.5%, #000 8%);
    mask: radial-gradient(circle, transparent 0 7.5%, #000 8%);
  }

  .book:hover .disc {
    transform: rotate(calc(var(--tilt, 0deg) + 25deg)) translateY(-2px);
  }

  @media (prefers-reduced-motion: no-preference) {
    .disc {
      transition: transform 0.4s cubic-bezier(0.2, 0.8, 0.3, 1);
    }
  }

  /* The label print covers the disc, leaving the clear centre ring. */
  .disc-print {
    position: absolute;
    inset: 0;
    overflow: hidden;
    border-radius: 50%;
    -webkit-mask: radial-gradient(circle, transparent 0 22%, #000 22.5%);
    mask: radial-gradient(circle, transparent 0 22%, #000 22.5%);
  }

  .disc-print :global(img) {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  /* No cover: the title written on a silver disc in marker. */
  .disc-marker {
    display: grid;
    place-items: start center;
    padding: 9% 12% 0;
    -webkit-mask: none;
    mask: none;
  }

  .disc-marker span {
    max-width: 82%;
    color: #17161c;
    font-family: 'Segoe Print', 'Bradley Hand', 'Marker Felt', 'Comic Sans MS', cursive;
    font-size: clamp(0.62rem, 2.6vw, 0.8rem);
    font-weight: 700;
    line-height: 1.05;
    text-align: center;
    transform: rotate(-6deg);
    display: -webkit-box;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  /* The rainbow sheen of a disc catching the light. */
  .disc-sheen {
    position: absolute;
    inset: 0;
    border-radius: 50%;
    background: conic-gradient(
      from 200deg,
      transparent 0deg,
      rgb(255 120 200 / 0.28) 30deg,
      rgb(120 220 255 / 0.3) 60deg,
      rgb(255 255 160 / 0.25) 90deg,
      transparent 120deg,
      transparent 200deg,
      rgb(170 140 255 / 0.25) 240deg,
      rgb(140 255 200 / 0.22) 270deg,
      transparent 300deg
    );
    mix-blend-mode: screen;
    pointer-events: none;
  }

  /* The clear plastic hub around the hole. */
  .disc-hub {
    position: absolute;
    inset: 30%;
    border-radius: 50%;
    background:
      radial-gradient(circle, transparent 0 34%, rgb(255 255 255 / 0.7) 36%, rgb(205 208 216 / 0.6) 60%, rgb(255 255 255 / 0.85) 62%, rgb(220 222 228 / 0.5) 100%);
    box-shadow: inset 0 0 0 1px rgb(0 0 0 / 0.1);
  }

  .caption {
    font-size: var(--text-sm);
    line-height: 1.25;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .badge {
    position: absolute;
    top: var(--space-1);
    right: var(--space-1);
    padding: 0 4px;
    border-radius: var(--radius-pill);
    background: var(--surface);
    font-size: var(--text-sm);
  }
</style>
