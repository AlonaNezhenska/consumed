<script lang="ts">
  import type { Item } from '../model';
  import { TYPE_LABELS } from '../model';
  import { navigate, routeHash } from '../router.svelte';
  import Book from './Book.svelte';
  import PageCanvas from './PageCanvas.svelte';
  import { loadCover } from './notebookColor';

  /** Every notebook page, book after book, newest first, to leaf through. */
  let { items }: { items: Item[] } = $props();

  const entries = $derived(
    items
      .filter((i) => i.notebook?.length)
      .sort((a, b) => b.dateFinished.localeCompare(a.dateFinished))
      .flatMap((item) => item.notebook!.map((page, n) => ({ item, page, n }))),
  );
  let index = $state(0);
  const color = loadCover();
</script>

{#if entries.length === 0}
  <div class="empty">
    <p>Your notebook is empty.</p>
    <p class="muted">Open any book, film or series and tap “Open notebook” to write, stick photos and draw.</p>
  </div>
{:else}
  <Book count={entries.length} bind:index {color} coverTitle="My notebook">
    {#snippet page(i)}
      {@const e = entries[i]!}
      <div class="labelled">
        <PageCanvas page={e.page} label={`${e.item.title}, page ${e.n + 1}`} />
        <span class="tab">{TYPE_LABELS[e.item.type]} · {e.item.title}</span>
      </div>
    {/snippet}
  </Book>
  {@const e = entries[index]}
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
