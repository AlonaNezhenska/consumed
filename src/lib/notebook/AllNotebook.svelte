<script lang="ts">
  import type { Item } from '../model';
  import { KIND_LABELS, kindOf } from '../model';
  import { navigate, routeHash } from '../router.svelte';
  import Book from './Book.svelte';
  import PageCanvas from './PageCanvas.svelte';
  import { loadCover } from './notebookColor';
  import { spreadsOf, type Page } from './page';

  /** Every notebook page, book after book, newest first, to leaf through. */
  let { items }: { items: Item[] } = $props();

  type Entry = { item: Item; page: Page; n: number };
  let twoUp = $state(true);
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
  const color = loadCover();
  const current = $derived(entries[index] ?? entries[index - 1] ?? null);

  function setView(two: boolean) {
    const at = entries[index] ?? entries[index - 1];
    twoUp = two;
    const i = at ? entries.indexOf(at) : 0;
    index = Math.max(0, i);
  }
</script>

{#if entries.length === 0}
  <div class="empty">
    <p>Your notebook is empty.</p>
    <p class="muted">Open any book, film or series and tap “Open notebook” to write, stick photos and draw.</p>
  </div>
{:else}
  <div class="view" role="group" aria-label="View">
    <button type="button" aria-pressed={twoUp} onclick={() => setView(true)}>Two pages</button>
    <button type="button" aria-pressed={!twoUp} onclick={() => setView(false)}>One page</button>
  </div>
  {#key twoUp}
    <Book count={entries.length} bind:index spread={twoUp ? 'two' : 'one'} {color} coverTitle="My notebook">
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

  .view button {
    min-height: 2.5rem;
    padding: 0 var(--space-4);
    border: 1px solid var(--border);
    border-radius: var(--radius-pill);
    background: var(--surface);
    color: var(--text);
    font-weight: 600;
    cursor: pointer;
  }

  .view button[aria-pressed='true'] {
    border-color: var(--accent);
    box-shadow: inset 0 0 0 1px var(--accent);
    background: var(--surface-2);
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
