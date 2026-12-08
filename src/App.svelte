<script lang="ts">
  import { listItems } from './lib/db';
  import type { Item } from './lib/model';

  let items = $state<Item[] | null>(null);
  let failed = $state(false);

  listItems()
    .then((list) => (items = list))
    .catch(() => (failed = true));
</script>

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
    <p class="message">{items.length} items</p>
  {/if}
</main>

<style>
  .top {
    position: sticky;
    top: 0;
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
    padding: var(--space-5) var(--space-4) var(--space-7);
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
</style>
