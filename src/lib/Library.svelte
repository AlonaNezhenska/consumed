<script lang="ts">
  import { ITEM_STATUSES, KINDS, KIND_ICONS, KIND_LABELS, STATUS_LABELS, kindColor, kindOf, type Item } from './model';
  import { applyFilters, emptyFilters, groupByMonth, isFiltering, yearsOf, type Filters } from './library';
  import Row from './Row.svelte';
  import ViewTabs from './ViewTabs.svelte';
  import { groupIndex, type Group } from './groups';
  import MediaObject from './MediaObject.svelte';
  import { navigate, routeHash } from './router.svelte';

  interface Props {
    items: Item[];
    /** Your collections, so their names can be searched. */
    groups?: Group[];
    filters: Filters;
    deletedCount: number;
    celebrate?: string | null;
    onopen: (item: Item) => void;
    onedit: (item: Item) => void;
    ondelete: (item: Item) => void;
    onshowdeleted: () => void;
  }
  let { items, groups: collections = [], filters = $bindable(), deletedCount, celebrate = null, onopen, onedit, ondelete, onshowdeleted }: Props = $props();

  let search = $state<HTMLInputElement>();

  const inCollection = $derived(groupIndex(collections));
  const shown = $derived(applyFilters(items, filters, (i) => inCollection.get(i.id)?.name));
  const waiting = $derived(items.filter((i) => i.status === 'want').length);
  // What's on the go right now, most recently started first.
  const current = $derived(
    items.filter((i) => i.status === 'in_progress' || i.status === 'revisiting').sort((a, b) => b.dateFinished.localeCompare(a.dateFinished)),
  );
  const VERB: Partial<Record<Item['type'], string>> = {
    book: 'Reading', fanfiction: 'Reading', article: 'Reading', movie: 'Watching', series: 'Watching',
    podcast: 'Listening', album: 'Listening', game: 'Playing', course: 'Taking',
  };
  const groups = $derived(groupByMonth(shown));
  const filtering = $derived(isFiltering(filters));
  // Only offer chips that would match something (plus any already active).
  const types = $derived(KINDS.filter((t) => filters.types.includes(t) || items.some((i) => kindOf(i) === t)));
  const statuses = $derived(ITEM_STATUSES.filter((s) => filters.statuses.includes(s) || items.some((i) => i.status === s)));
  const years = $derived([...new Set([...yearsOf(items), ...filters.years])].sort().reverse());
  const showChips = $derived(types.length > 1 || statuses.length > 1 || years.length > 1 || filtering);

  function toggle<T>(list: T[], value: T): T[] {
    return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
  }

  function clearSearch() {
    filters.query = '';
    search?.focus();
  }

  function clearAll() {
    filters = emptyFilters();
    search?.focus();
  }

  // "/" jumps to search, like many sites.
  function onKeydown(e: KeyboardEvent) {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
    const el = e.target as HTMLElement | null;
    if (el?.closest('input, textarea, select, [contenteditable="true"], dialog[open]')) return;
    e.preventDefault();
    search?.focus();
  }
</script>

<svelte:window onkeydown={onKeydown} />

<ViewTabs current="list" pile={waiting} />

{#if items.length === 0}
  <section class="empty" aria-labelledby="empty-title">
    <div class="shelf" aria-hidden="true">
      <span></span><span></span><span></span>
    </div>
    <h2 id="empty-title">Your library is empty</h2>
    <p>What did you finish recently? A book, a film, a podcast?</p>
    <p class="muted">Tap ＋ below to add it.</p>
  </section>
{:else}
  {#if current.length && !filtering}
    <section class="now" aria-labelledby="now-title">
      <h2 id="now-title">On the go <span class="count">{current.length}</span></h2>
      <ul class="cards">
        {#each current as item (item.id)}
          <li class="card" style:--c={`var(--type-${item.type})`}>
            <span class="art"><MediaObject of={item} type={item.type} title={item.title} cover={item.cover} audiobook={item.audiobook} flat quiet /></span>
            <div class="card-text">
              <span class="verb">{VERB[item.type] ?? 'In progress'}</span>
              <a class="card-title" href={`#/item/${item.id}`} onclick={(e) => { e.preventDefault(); onopen(item); }}>{item.title}</a>
              {#if item.creator}<span class="card-by">{item.creator}</span>{/if}
              <span class="card-notes">
                {#if item.notebook?.length}
                  {item.notebook.length} {item.notebook.length === 1 ? 'notebook page' : 'notebook pages'}
                {:else}
                  Notebook not started
                {/if}
              </span>
            </div>
            <a class="add-note" href={routeHash.notebook(item.id)} onclick={(e) => { e.preventDefault(); navigate(routeHash.notebook(item.id)); }}>
              <span aria-hidden="true">📔</span> Notebook<span class="visually-hidden"> for {item.title}</span>
            </a>
          </li>
        {/each}
      </ul>
    </section>
  {/if}

  <div class="tools">
    <div class="search" role="search">
      <label for="q" class="visually-hidden">Search your library</label>
      <span class="glass" aria-hidden="true">⌕</span>
      <input
        id="q"
        type="search"
        bind:this={search}
        bind:value={filters.query}
        placeholder="Title, person, genre, collection…"
        autocomplete="off"
        enterkeyhint="search"
        aria-keyshortcuts="/"
        aria-controls="results"
      />
      {#if filters.query}
        <button type="button" class="clear" onclick={clearSearch} aria-label="Clear search">✕</button>
      {/if}
    </div>

    {#if showChips}
      <div class="filters" role="group" aria-label="Filters">
        {#each types as t (t)}
          <button type="button" class="chip" style:--chip={kindColor(t)} aria-pressed={filters.types.includes(t)} onclick={() => (filters.types = toggle(filters.types, t))}>
            <span aria-hidden="true">{filters.types.includes(t) ? '✓' : KIND_ICONS[t]}</span>{KIND_LABELS[t]}
          </button>
        {/each}
        {#if statuses.length > 1 || filters.statuses.length}
          <span class="sep" aria-hidden="true"></span>
          {#each statuses as s (s)}
            <button type="button" class="chip" aria-pressed={filters.statuses.includes(s)} onclick={() => (filters.statuses = toggle(filters.statuses, s))}>
              {#if filters.statuses.includes(s)}<span aria-hidden="true">✓</span>{/if}{STATUS_LABELS[s]}
            </button>
          {/each}
        {/if}
        {#if years.length > 1 || filters.years.length}
          <span class="sep" aria-hidden="true"></span>
          {#each years as y (y)}
            <button type="button" class="chip" aria-pressed={filters.years.includes(y)} onclick={() => (filters.years = toggle(filters.years, y))}>
              {#if filters.years.includes(y)}<span aria-hidden="true">✓</span>{/if}{y}
            </button>
          {/each}
        {/if}
      </div>
    {/if}

    {#if filtering}
      <p class="summary">
        <span aria-live="polite">Showing {shown.length} of {items.length}</span>
        <button type="button" class="link" onclick={clearAll}>Clear all</button>
      </p>
    {/if}
  </div>

  <div id="results">
    {#if shown.length === 0}
      <div class="none">
        <p>Nothing matches.</p>
        <button type="button" class="link" onclick={clearAll}>Clear search and filters</button>
      </div>
    {:else}
      {#each groups as group (group.key)}
        <section class="month" aria-labelledby={`m-${group.key}`}>
          <h2 id={`m-${group.key}`}>{group.label} <span class="count">{group.items.length}</span></h2>
          <ul class="list">
            {#each group.items as item (item.id)}
              <Row {item} query={filters.query} celebrate={celebrate === item.id} {onopen} {onedit} {ondelete} />
            {/each}
          </ul>
        </section>
      {/each}
    {/if}
  </div>
{/if}

{#if deletedCount > 0}
  <p class="deleted-link">
    <button type="button" class="link" onclick={onshowdeleted}>Recently deleted ({deletedCount})</button>
  </p>
{/if}

<style>
  .now {
    margin-bottom: var(--space-5);
  }

  .now h2 {
    margin-bottom: var(--space-2);
    font-size: var(--text-lg);
  }

  .now .count {
    color: var(--text-muted);
    font-size: var(--text-sm);
    font-weight: 400;
  }

  .cards {
    display: flex;
    gap: var(--space-3);
    margin: 0;
    padding: 0 0 var(--space-2);
    list-style: none;
    overflow-x: auto;
    /* Keeps hidden labels inside from stretching the page sideways. */
    position: relative;
    scroll-snap-type: x mandatory;
  }

  .card {
    flex: 0 0 min(19rem, 85%);
    display: grid;
    grid-template-columns: 3.5rem 1fr;
    grid-template-rows: 1fr auto;
    gap: var(--space-2) var(--space-3);
    padding: var(--space-3);
    border: 1px solid var(--border);
    border-left: 4px solid var(--c);
    border-radius: var(--radius-md);
    background: var(--surface);
    scroll-snap-align: start;
  }

  .art {
    grid-row: 1 / 3;
    display: grid;
    /* A wide cover must not stretch its object past this column, over the text. */
    grid-template-columns: minmax(0, 1fr);
    place-items: center;
    width: 3.5rem;
    align-self: end;
  }

  .card-text {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .verb,
  .card-by,
  .card-notes {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .card-title {
    color: var(--text);
    font-weight: 700;
    text-decoration: none;
    overflow-wrap: break-word;
  }

  .card-title:hover {
    text-decoration: underline;
  }

  .add-note {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    text-decoration: none;
    justify-self: start;
    min-height: var(--target);
    padding: 0 var(--space-3);
    border: 1px solid var(--accent);
    border-radius: var(--radius-pill);
    background: transparent;
    color: var(--accent);
    font-weight: 700;
    cursor: pointer;
  }

  .empty {
    text-align: center;
    padding-top: var(--space-7);
  }

  .empty h2 {
    font-size: var(--text-lg);
    margin-bottom: var(--space-2);
  }

  .empty p {
    margin: var(--space-1) 0;
  }

  .muted {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .shelf {
    display: flex;
    justify-content: center;
    align-items: flex-end;
    gap: var(--space-1);
    height: 4rem;
    margin-bottom: var(--space-5);
    border-bottom: 3px solid var(--border);
  }

  .shelf span {
    width: 0.9rem;
    border-radius: var(--radius-sm) var(--radius-sm) 0 0;
    background: var(--type-book);
  }

  .shelf span:nth-child(1) { height: 3.2rem; }
  .shelf span:nth-child(2) { height: 2.6rem; background: var(--type-album); }
  .shelf span:nth-child(3) { height: 3.6rem; background: var(--type-podcast); transform: rotate(8deg); transform-origin: bottom left; }

  button {
    cursor: pointer;
  }

  .link {
    min-height: var(--target);
    padding: 0 var(--space-1);
    border: 0;
    background: none;
    color: var(--accent);
    font-weight: 600;
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  .tools {
    margin-bottom: var(--space-3);
  }

  .search {
    position: relative;
    display: flex;
    align-items: center;
  }

  .glass {
    position: absolute;
    left: var(--space-3);
    color: var(--text-muted);
    font-size: 1.25rem;
    pointer-events: none;
  }

  .search input {
    width: 100%;
    min-height: var(--target);
    padding: var(--space-2) var(--target) var(--space-2) calc(var(--space-3) + 1.5rem);
    border: 1px solid var(--border);
    border-radius: var(--radius-pill);
    background: var(--surface);
  }

  /* We draw our own clear button so it looks the same everywhere. */
  .search input::-webkit-search-cancel-button {
    display: none;
  }

  .clear {
    position: absolute;
    right: 0;
    width: var(--target);
    height: var(--target);
    border: 0;
    border-radius: var(--radius-pill);
    background: transparent;
    color: var(--text-muted);
  }

  .filters {
    display: flex;
    gap: var(--space-2);
    margin-top: var(--space-3);
    padding-bottom: var(--space-1);
    overflow-x: auto;
    scrollbar-width: none; /* the cut-off chip at the edge shows there's more */
  }

  .sep {
    flex: none;
    width: 1px;
    margin: var(--space-2) var(--space-1);
    background: var(--border);
  }

  .chip {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    min-height: var(--target);
    padding: 0 var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-pill);
    background: var(--surface-2);
    font-size: var(--text-sm);
    font-weight: 500;
    white-space: nowrap;
  }

  .chip[aria-pressed='true'] {
    border: 2px solid var(--chip, var(--accent));
    background: var(--surface);
    font-weight: 700;
  }

  .summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin: var(--space-2) 0 0;
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .none {
    padding: var(--space-6) 0;
    text-align: center;
    color: var(--text-muted);
  }

  .month h2 {
    position: sticky;
    top: var(--header-h, 0);
    z-index: 2;
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0 var(--space-2);
    margin: var(--space-5) 0 0;
    padding: var(--space-2) 0;
    background: var(--bg);
    font-family: var(--font-display);
    font-size: var(--text-lg);
  }

  .count {
    color: var(--text-muted);
    font-family: var(--font-body);
    font-size: var(--text-sm);
    font-weight: 500;
  }

  .list {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .deleted-link {
    margin-top: var(--space-6);
    text-align: center;
    font-size: var(--text-sm);
  }
</style>
