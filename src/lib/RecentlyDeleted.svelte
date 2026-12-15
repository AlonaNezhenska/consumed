<script lang="ts">
  import { tick } from 'svelte';
  import { KIND_LABELS, KIND_ICONS, kindOf, type Item } from './model';
  import { daysLeft, RETENTION_DAYS } from './library';

  interface Props {
    items: Item[];
    onrestore: (item: Item) => void;
    onpurge: (item: Item) => Promise<void>;
  }
  let { items, onrestore, onpurge }: Props = $props();

  let confirmDialog: HTMLDialogElement;
  let pending = $state<Item | null>(null);
  let returnFocus: HTMLElement | null = null;

  async function askPurge(item: Item, e: MouseEvent) {
    pending = item;
    returnFocus = e.currentTarget as HTMLElement;
    await tick();
    confirmDialog.showModal();
  }

  async function confirmPurge() {
    const item = pending;
    // Its button is about to disappear, so focus goes to the heading instead.
    returnFocus = null;
    confirmDialog.close();
    if (item) await onpurge(item);
  }

  function onClose() {
    pending = null;
    // The button is gone if the item was removed; focus the heading instead.
    if (returnFocus?.isConnected) returnFocus.focus();
    else document.getElementById('page-heading')?.focus();
  }

  const left = (item: Item) => {
    const d = daysLeft(item.deletedAt ?? Date.now());
    return d <= 1 ? 'Removed tomorrow' : `${d} days left`;
  };
</script>

<p class="intro">Items stay here for {RETENTION_DAYS} days, then they're removed for good.</p>

{#if items.length === 0}
  <p class="none">Nothing here.</p>
{:else}
  <ul class="list">
    {#each items as item (item.id)}
      <li class="row">
        <span class="icon" style:--c={`var(--type-${item.type})`} aria-hidden="true">{KIND_ICONS[kindOf(item)]}</span>
        <span class="text">
          <span class="title">{item.title}</span>
          <span class="meta"><span class="visually-hidden">{KIND_LABELS[kindOf(item)]}. </span>{left(item)}</span>
        </span>
        <span class="actions">
          <button type="button" class="restore" onclick={() => onrestore(item)} aria-label={`Restore ${item.title}`}>Restore</button>
          <button type="button" class="purge" onclick={(e) => askPurge(item, e)} aria-label={`Delete ${item.title} forever`}>Delete</button>
        </span>
      </li>
    {/each}
  </ul>
{/if}

<dialog bind:this={confirmDialog} onclose={onClose} aria-labelledby="purge-title" aria-describedby="purge-desc">
  {#if pending}
    <h2 id="purge-title">Delete “{pending.title}” forever?</h2>
    <p id="purge-desc">This can't be undone.</p>
    <div class="dialog-actions">
      <!-- Cancel comes first, so showModal() focuses it and Enter is the safe choice. -->
      <button type="button" class="restore" onclick={() => confirmDialog.close()}>Cancel</button>
      <button type="button" class="purge solid" onclick={confirmPurge}>Delete forever</button>
    </div>
  {/if}
</dialog>

<style>
  .intro,
  .none {
    color: var(--text-muted);
  }

  .list {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .row {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-3) 0;
    border-bottom: 1px solid var(--border);
  }

  .icon {
    flex: none;
    display: grid;
    place-items: center;
    width: 2.5rem;
    height: 2.5rem;
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    border-left: 4px solid var(--c);
    font-size: 1.25rem;
    opacity: 0.7;
  }

  .text {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }

  .title {
    font-weight: 600;
    overflow-wrap: anywhere;
  }

  .meta {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .actions {
    flex: none;
    display: flex;
    gap: var(--space-1);
  }

  button {
    min-height: var(--target);
    padding: 0 var(--space-3);
    border-radius: var(--radius-pill);
    font-weight: 600;
    cursor: pointer;
  }

  .restore {
    border: 1px solid var(--border);
    background: var(--surface);
    color: var(--accent);
  }

  .purge {
    border: 0;
    background: transparent;
    color: var(--danger);
  }

  .purge.solid {
    background: var(--danger);
    color: var(--bg); /* 6.6:1 in light, 7.9:1 in dark */
  }

  dialog {
    max-width: 24rem;
    padding: var(--space-5);
    border: 0;
    border-radius: var(--radius-lg);
    background: var(--surface);
    color: var(--text);
    box-shadow: var(--shadow);
  }

  dialog::backdrop {
    background: rgb(20 14 10 / 0.45);
  }

  dialog h2 {
    font-size: var(--text-lg);
    overflow-wrap: anywhere;
  }

  .dialog-actions {
    display: flex;
    justify-content: flex-end;
    gap: var(--space-2);
    margin-top: var(--space-4);
  }
</style>
