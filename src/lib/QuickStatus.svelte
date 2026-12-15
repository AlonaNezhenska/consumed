<script lang="ts">
  import { getItem, setStatus } from './db';
  import { showToast } from './toasts.svelte';
  import { STATUS_LABELS, type Item, type ItemStatus } from './model';

  /**
   * Changing status in one tap, without opening Edit, and Undo if it was a
   * slip. Moving it on sets the date to today (started, finished…); going back
   * to something you finished keeps the day you finished it.
   */
  interface Props {
    item: Item;
    onchanged: (item: Item) => void;
    /** Just the next steps (for lists), or every status (on the item page). */
    compact?: boolean;
  }
  let { item, onchanged, compact = false }: Props = $props();

  const ORDER: ItemStatus[] = ['want', 'in_progress', 'finished', 'revisiting', 'abandoned'];
  const VERB: Record<ItemStatus, string> = { want: 'Want', in_progress: 'Start', finished: 'Finished', revisiting: 'Revisit', abandoned: 'Stop' };
  /** What usually comes next, for the compact buttons. */
  const NEXT: Record<ItemStatus, ItemStatus[]> = {
    want: ['in_progress', 'finished'],
    in_progress: ['finished', 'abandoned'],
    finished: ['revisiting'],
    revisiting: ['finished'],
    abandoned: ['in_progress', 'finished'],
  };
  let busy = $state(false);
  let message = $state('');

  async function set(status: ItemStatus, rating?: number) {
    if (busy || (status === item.status && rating === undefined)) return;
    busy = true;
    try {
      const id = item.id;
      const title = item.title;
      const done = await setStatus(id, { status, ...(rating !== undefined ? { rating } : {}) });
      if (!done) throw new Error('gone');
      onchanged(done.saved);
      showToast(rating !== undefined ? `Rated “${title}” ${rating} of 5` : `“${title}”: ${STATUS_LABELS[status]}`, {
        label: 'Undo',
        run: async () => {
          await done.undo();
          const back = await getItem(id);
          if (back) onchanged(back);
        },
      }, 8000);
      message = '';
    } catch {
      message = "Couldn't change that. Try again.";
    } finally {
      busy = false;
    }
  }
  const done = $derived(item.status === 'finished' || item.status === 'revisiting');
</script>

<div class="quick" class:compact>
  {#if compact}
    <div class="buttons">
      {#each NEXT[item.status] as s (s)}
        <button type="button" class="q" disabled={busy} onclick={() => set(s)} aria-label={`${VERB[s]}: ${item.title}`}>{VERB[s]}</button>
      {/each}
    </div>
  {:else}
    <div class="seg" role="radiogroup" aria-label="Status">
      {#each ORDER as s (s)}
        <button type="button" role="radio" aria-checked={item.status === s} disabled={busy} onclick={() => set(s)}>{STATUS_LABELS[s]}</button>
      {/each}
    </div>
    {#if done && !item.rating}
      <div class="rate" role="group" aria-label="Rate it">
        <span>Rate it:</span>
        {#each [1, 2, 3, 4, 5] as n (n)}
          <button type="button" class="star" disabled={busy} aria-label={`${n} of 5`} onclick={() => set(item.status, n)}>★</button>
        {/each}
      </div>
    {/if}
  {/if}
  <p class="msg" role="status">{message}</p>
</div>

<style>
  .quick {
    margin: var(--space-3) 0;
  }

  .seg {
    display: flex;
    flex-wrap: wrap;
    gap: 2px;
    padding: 3px;
    border-radius: var(--radius-md);
    background: var(--surface-2);
  }

  .seg button {
    flex: 1 1 auto;
    min-height: var(--target);
    padding: 0 var(--space-3);
    border: 0;
    border-radius: calc(var(--radius-md) - 3px);
    background: none;
    color: var(--text);
    font-size: var(--text-sm);
    cursor: pointer;
  }

  .seg button[aria-checked='true'] {
    background: var(--surface);
    box-shadow: 0 1px 3px rgb(0 0 0 / 0.15);
    font-weight: 700;
  }

  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
  }

  .q {
    flex: 1 1 auto;
    min-height: var(--target);
    padding: 0 0.6rem;
    border: 1px solid var(--accent);
    border-radius: var(--radius-pill);
    background: var(--surface);
    color: var(--accent);
    font-size: var(--text-sm);
    font-weight: 700;
    cursor: pointer;
  }

  .rate {
    display: flex;
    align-items: center;
    gap: 2px;
    margin-top: var(--space-2);
    font-size: var(--text-sm);
  }

  .star {
    min-width: var(--target);
    min-height: var(--target);
    border: 0;
    background: none;
    color: var(--text-muted);
    font-size: 1.3rem;
    cursor: pointer;
  }

  .star:hover,
  .star:focus-visible {
    color: var(--star, #e0a100);
  }

  .msg {
    margin: 0.25rem 0 0;
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .msg:empty {
    display: none;
  }

  .compact .msg {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
</style>
