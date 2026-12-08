<script lang="ts">
  import type { Item } from './model';
  import { buildWidgetSnapshot } from './widget';
  import { showToast } from './toasts.svelte';

  interface Props {
    all: Item[];
  }
  let { all }: Props = $props();

  const snapshot = $derived(buildWidgetSnapshot(all));

  async function copySnapshot() {
    try {
      await navigator.clipboard.writeText(JSON.stringify(snapshot, null, 2));
      showToast('Copied widget data');
    } catch {
      showToast("Couldn't copy to clipboard");
    }
  }
</script>

<section aria-labelledby="s-widget">
  <h2 id="s-widget">Home-screen widget</h2>
  <div class="card">
    <p class="note">
      Preview of what your phone's home-screen widget shows. When you open consumed in the phone app, this stays up to date automatically.
    </p>

    <div class="preview-grid" aria-label="Widget preview">
      <div class="widget-tile" aria-label="Small widget preview">
        <div class="widget-top">
          <span class="brand">consumed</span>
          <span class="count">{snapshot.summary}</span>
        </div>
        {#if snapshot.inProgress.length > 0}
          <span class="kicker">On the go</span>
          {#each snapshot.inProgress as item (item.id)}
            <div class="entry">
              <span aria-hidden="true">{item.icon}</span>
              <span class="entry-text">
                <span class="entry-title">{item.title}</span>
                {#if item.creator}<span class="entry-sub">{item.creator}</span>{/if}
              </span>
            </div>
          {/each}
        {:else if snapshot.latestFinished}
          <span class="kicker">Last finished</span>
          <div class="entry">
            <span aria-hidden="true">{snapshot.latestFinished.icon}</span>
            <span class="entry-text">
              <span class="entry-title">{snapshot.latestFinished.title}</span>
              {#if snapshot.latestFinished.creator}<span class="entry-sub">{snapshot.latestFinished.creator}</span>{/if}
            </span>
          </div>
        {:else}
          <p class="empty">Quiet shelf so far</p>
        {/if}
        <div class="widget-foot">
          <span>{snapshot.yearCount} this year</span>
          <span class="add-hint">＋ Add</span>
        </div>
      </div>
    </div>

    {#if typeof navigator !== 'undefined' && navigator.clipboard}
      <button type="button" class="secondary" onclick={copySnapshot}>Copy widget data (JSON)</button>
    {/if}
  </div>
</section>

<style>
  section {
    margin-bottom: var(--space-6);
  }

  h2 {
    margin-bottom: var(--space-3);
    font-size: var(--text-lg);
  }

  .card {
    padding: var(--space-4);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
  }

  .note {
    margin: 0 0 var(--space-3);
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .preview-grid {
    margin-bottom: var(--space-3);
  }

  .widget-tile {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    max-width: 22rem;
    padding: var(--space-4);
    border: 1px solid var(--border);
    border-radius: 1.25rem;
    background: var(--bg);
    box-shadow: var(--shadow);
  }

  .widget-top {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-2);
    font-size: var(--text-sm);
  }

  .brand {
    color: var(--accent);
    font-weight: 700;
  }

  .count,
  .kicker,
  .entry-sub,
  .empty,
  .widget-foot {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .kicker {
    font-size: 0.75rem;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .entry {
    display: flex;
    align-items: flex-start;
    gap: var(--space-2);
  }

  .entry-text {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .entry-title {
    font-weight: 600;
    overflow-wrap: anywhere;
  }

  .empty {
    margin: var(--space-1) 0;
  }

  .widget-foot {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-top: var(--space-1);
    padding-top: var(--space-2);
    border-top: 1px solid var(--border);
  }

  .add-hint {
    color: var(--accent);
    font-weight: 700;
  }

  .secondary {
    display: inline-flex;
    align-items: center;
    min-height: var(--target);
    padding: 0 var(--space-4);
    border: 1px solid var(--border);
    border-radius: var(--radius-pill);
    background: var(--bg);
    color: var(--accent);
    font-weight: 700;
    cursor: pointer;
  }
</style>
