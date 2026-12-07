<script lang="ts">
  import { db, listItems } from './lib/db';
  import { TYPE_LABELS, type Item } from './lib/model';
  import AddSheet from './lib/AddSheet.svelte';
  import Toast from './lib/Toast.svelte';
  import { showToast } from './lib/toasts.svelte';

  let items = $state<Item[] | null>(null);
  let failed = $state(false);
  let sheet: AddSheet;

  async function refresh() {
    try {
      items = await listItems();
    } catch {
      failed = true;
    }
  }
  refresh();

  function onsaved(item: Item) {
    refresh();
    showToast(`Added “${item.title}”`, {
      label: 'Undo',
      run: async () => {
        await db.items.delete(item.id);
        await refresh();
        showToast(`Removed “${item.title}”`);
      },
    });
  }

  // "N" opens the add sheet, unless the user is typing somewhere.
  function onKeydown(e: KeyboardEvent) {
    if (e.key !== 'n' && e.key !== 'N') return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const el = e.target as HTMLElement | null;
    if (el?.closest('input, textarea, select, [contenteditable="true"], dialog[open]')) return;
    e.preventDefault();
    sheet.open();
  }
</script>

<svelte:window onkeydown={onKeydown} />

<header class="top">
  <h1>consumed</h1>
</header>

<main class="content">
  {#if failed}
    <p class="message" role="alert">
      Your library couldn't be opened. Private browsing can block storage; try a normal window.
    </p>
  {:else if items === null}
    <p class="message" aria-live="polite">Opening your library…</p>
  {:else if items.length === 0}
    <section class="empty" aria-labelledby="empty-title">
      <div class="shelf" aria-hidden="true">
        <span></span><span></span><span></span>
      </div>
      <h2 id="empty-title">Your shelf is empty</h2>
      <p>What did you finish recently? A book, a film, a podcast?</p>
      <p class="muted">Everything you log stays on this device.</p>
    </section>
  {:else}
    <h2 class="visually-hidden">Your library</h2>
    <ul class="list">
      {#each items as item (item.id)}
        <li class="row">
          <span class="type" style:--c={`var(--type-${item.type})`}>{TYPE_LABELS[item.type]}</span>
          <span class="title">{item.title}</span>
          {#if item.creator}<span class="creator">{item.creator}</span>{/if}
        </li>
      {/each}
    </ul>
  {/if}
</main>

<button type="button" class="fab" onclick={() => sheet.open()} aria-keyshortcuts="N">
  <span aria-hidden="true">＋</span> Add
</button>

<AddSheet bind:this={sheet} {onsaved} />
<Toast />

<style>
  .top {
    position: sticky;
    top: 0;
    z-index: 10;
    padding: calc(var(--space-4) + env(safe-area-inset-top)) var(--space-4) var(--space-3);
    background: var(--bg);
    border-bottom: 1px solid var(--border);
  }

  h1 {
    font-size: var(--text-xl);
    letter-spacing: -0.01em;
  }

  .content {
    max-width: 40rem;
    margin: 0 auto;
    padding: var(--space-5) var(--space-4) calc(var(--space-7) * 2.5);
  }

  .message {
    color: var(--text-muted);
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

  .list {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .row {
    display: grid;
    grid-template-columns: auto 1fr;
    column-gap: var(--space-3);
    align-items: baseline;
    padding: var(--space-3) 0;
    border-bottom: 1px solid var(--border);
  }

  .type {
    grid-row: span 2;
    padding: 0 var(--space-2);
    border-left: 4px solid var(--c);
    color: var(--text-muted);
    font-size: var(--text-xs);
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .title {
    font-weight: 600;
    overflow-wrap: anywhere;
  }

  .creator {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .fab {
    position: fixed;
    left: 50%;
    bottom: calc(var(--space-5) + env(safe-area-inset-bottom));
    transform: translateX(-50%);
    z-index: 20;
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-height: calc(var(--target) + 0.5rem);
    padding: 0 var(--space-6);
    border: 0;
    border-radius: var(--radius-pill);
    background: var(--accent);
    color: var(--accent-text);
    font-size: var(--text-md);
    font-weight: 700;
    box-shadow: var(--shadow);
    cursor: pointer;
  }

  .fab span {
    font-size: 1.25rem;
    line-height: 1;
  }
</style>
