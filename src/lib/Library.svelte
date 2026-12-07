<script lang="ts">
  import { ITEM_STATUSES, ITEM_TYPES, STATUS_LABELS, TYPE_ICONS, TYPE_LABELS, type Item } from './model';
  import { applyFilters, emptyFilters, groupByMonth, isFiltering, yearsOf, type Filters } from './library';
  import Row from './Row.svelte';

  interface Props {
    items: Item[];
    filters: Filters;
    deletedCount: number;
    celebrate?: string | null;
    onopen: (item: Item) => void;
    onedit: (item: Item) => void;
    ondelete: (item: Item) => void;
    onshowdeleted: () => void;
  }
  let { items, filters = $bindable(), deletedCount, celebrate = null, onopen, onedit, ondelete, onshowdeleted }: Props = $props();

  let search = $state<HTMLInputElement>();

  const shown = $derived(applyFilters(items, filters));
  const groups = $derived(groupByMonth(shown));
  const filtering = $derived(isFiltering(filters));
  // Only offer chips that would match something (plus any already active).
  const types = $derived(ITEM_TYPES.filter((t) => filters.types.includes(t) || items.some((i) => i.type === t)));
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

{#if items.length === 0}
  <section class="empty" aria-labelledby="empty-title">
    <div class="shelf" aria-hidden="true">
      <span></span><span></span><span></span>
    </div>
    <h2 id="empty-title">Your shelf is empty</h2>
    <p>What did you finish recently? A book, a film, a podcast?</p>
    <p class="muted">Tap ＋ Add below. Everything you log stays on this device.</p>
  </section>
{:else}
  <div class="tools">
    <div class="search" role="search">
      <label for="q" class="visually-hidden">Search your library</label>
      <span class="glass" aria-hidden="true">⌕</span>
      <input
        id="q"
        type="search"
        bind:this={search}
        bind:value={filters.query}
        placeholder="Search titles, people, notes, tags"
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
          <button type="button" class="chip" style:--chip={`var(--type-${t})`} aria-pressed={filters.types.includes(t)} onclick={() => (filters.types = toggle(filters.types, t))}>
            <span aria-hidden="true">{filters.types.includes(t) ? '✓' : TYPE_ICONS[t]}</span>{TYPE_LABELS[t]}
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
