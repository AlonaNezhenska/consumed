<script lang="ts">
  import type { Item } from '../model';
  import { KIND_LABELS, kindOf } from '../model';
  import { navigate, routeHash } from '../router.svelte';
  import Book from './Book.svelte';
  import PageCanvas from './PageCanvas.svelte';
  import NotebookSettings from './NotebookSettings.svelte';
  import PageOverview from './PageOverview.svelte';
  import { EVERYTHING, changeSettings, settingsOf, type NotebookSettings as Settings } from './settings';
  import { spreadsOf, type Page } from './page';

  /** Every notebook page, book after book, newest first, to leaf through. */
  let { items, onchanged }: { items: Item[]; onchanged: () => void } = $props();

  type Entry = { item: Item; page: Page; n: number };
  let settings = $state(settingsOf(EVERYTHING));
  const twoUp = $derived(settings.layout !== 'one');
  let overview = $state<'pages' | 'search' | null>(null);
  let settingsOpen = $state(false);
  // Pages written one at a time are paired into two-page spreads to read.
  // Each book starts on a left page, so an odd last page gets a blank partner.
  const entries = $derived.by(() => {
    const groups = items
      .filter((i) => i.notebook?.length)
      .sort((a, b) => b.dateFinished.localeCompare(a.dateFinished))
      .map((item) => item.notebook!.map((page, n): Entry => ({ item, page, n })));
    return twoUp ? spreadsOf(groups).flat() : groups.flat();
  });
  let index = $state(0);
  const current = $derived(entries[index] ?? entries[index - 1] ?? null);

  const same = (a: Entry | null | undefined, b: Entry) => a?.item.id === b.item.id && a.n === b.n;
  function show(e: Entry | null) {
    if (e) index = Math.max(0, entries.findIndex((x) => same(x, e)));
  }
  function setSettings(change: Partial<Omit<Settings, 'at'>>) {
    const at = current;
    changeSettings(EVERYTHING, change);
    settings = settingsOf(EVERYTHING);
    show(at); // the same page, wherever it is now
    onchanged();
  }
  /** Real pages only: the blank partner of an odd last page has nothing to find. */
  const listed = $derived(entries.filter((e): e is Entry => !!e).map((e) => ({ page: e.page, label: `${e.item.title}, page ${e.n + 1}`, group: e.item.title, entry: e })));
</script>

{#if entries.length === 0}
  <div class="empty">
    <p>Your notebook is empty.</p>
    <p class="muted">Open any book, film or series and tap “Open notebook” to write, stick photos and draw.</p>
  </div>
{:else}
  <div class="view nb-ui">
    <button type="button" onclick={() => (overview = 'search')}>Find a page</button>
    <button type="button" onclick={() => (settingsOpen = true)}>Notebook settings</button>
  </div>
  {#key twoUp}
    <Book count={entries.length} bind:index spread={twoUp ? 'two' : 'one'} color={settings.cover} coverTitle="My notebook" onoverview={() => (overview = 'pages')}>
      {#snippet page(i)}
        {@const e = entries[i]}
        {#if e}
          <div class="labelled">
            <PageCanvas page={e.page} label={`${e.item.title}, page ${e.n + 1}`} />
            <span class="tab">{KIND_LABELS[kindOf(e.item)]} · {e.item.title}</span>
          </div>
        {:else}
          <div class="blank-page" aria-hidden="true"></div>
        {/if}
      {/snippet}
    </Book>
  {/key}
  {@const e = current}
  {#if e}
    <p class="edit">
      <a href={routeHash.notebook(e.item.id, e.n)} onclick={(ev) => { ev.preventDefault(); navigate(routeHash.notebook(e.item.id, e.n)); }}>
        Edit “{e.item.title}”, page {e.n + 1}
      </a>
    </p>
  {/if}
{/if}

{#if overview}
  <PageOverview
    entries={listed}
    current={listed.findIndex((l) => same(current, l.entry))}
    search={overview === 'search'}
    placeholder="Search titles and what you wrote"
    onopen={(i) => { show(listed[i]!.entry); overview = null; }}
    onclose={() => (overview = null)}
  />
{/if}
{#if settingsOpen}<NotebookSettings settings={{ ...settings, layout: twoUp ? 'two' : 'one' }} onchange={setSettings} onclose={() => (settingsOpen = false)} />{/if}

<style>
  .empty {
    padding: var(--space-6) 0;
    text-align: center;
  }

  .muted {
    color: var(--text-muted);
  }

  .labelled {
    position: relative;
  }

  .tab {
    position: absolute;
    right: 4%;
    bottom: 1.5%;
    max-width: 80%;
    padding: 2px 8px;
    border-radius: 999px;
    background: rgb(251 247 238 / 0.9);
    color: #5c5345;
    font-size: 0.75rem;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    pointer-events: none;
  }

  .view {
    display: flex;
    justify-content: center;
    gap: var(--space-2);
    margin-bottom: var(--space-3);
  }

  .blank-page {
    aspect-ratio: 3 / 4;
    background: var(--paper);
  }

  .edit {
    margin-top: var(--space-3);
    text-align: center;
  }

  .edit a {
    display: inline-flex;
    align-items: center;
    min-height: var(--target);
    color: var(--accent);
    font-weight: 600;
  }
</style>
