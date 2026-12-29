<script lang="ts">
  import { findDoubles, tidyDoubles } from './doubles';
  import type { Group } from './groups';
  import { KIND_ICONS, kindOf, type Item } from './model';
  import { showToast } from './toasts.svelte';

  /** Offers to clear up things that are in the library twice. */
  let { items, groups, onchanged }: { items: Item[]; groups: Group[]; onchanged: () => void } = $props();

  const KEY = 'consumed:not-doubles';
  function read(): string[] {
    try {
      const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
      return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  }
  let fine = $state(read());
  let skip = $state<string[]>([]);
  let busy = $state(false);

  const found = $derived(findDoubles(items, groups).filter((d) => !fine.includes(d.extra.id)));
  const chosen = $derived(found.filter((d) => !skip.includes(d.extra.id)));

  async function tidy() {
    busy = true;
    const n = chosen.length;
    try {
      const undo = await tidyDoubles(chosen);
      onchanged();
      showToast(`Removed ${n} ${n === 1 ? 'double' : 'doubles'}`, { label: 'Undo', run: async () => { await undo(); onchanged(); } }, 20_000);
    } catch {
      onchanged();
      showToast('Couldn’t remove them all. Try again.');
    }
    busy = false;
  }

  function keepAll() {
    fine = [...fine, ...found.map((d) => d.extra.id)];
    try {
      localStorage.setItem(KEY, JSON.stringify(fine));
    } catch {
      /* asked again next time */
    }
  }
</script>

{#if found.length}
  <aside aria-label="Doubles">
    <p><strong>{found.length === 1 ? 'One thing is' : `${found.length} things are`} in your library twice.</strong> Remove the extra {found.length === 1 ? 'one' : 'ones'}? Your notes, ratings and covers are kept, and what’s removed stays in Recently deleted for 30 days.</p>
    <details>
      <summary>See which</summary>
      <ul>
        {#each found as d (d.extra.id)}
          <li>
            <label>
              <input type="checkbox" checked={!skip.includes(d.extra.id)} onchange={() => (skip = skip.includes(d.extra.id) ? skip.filter((x) => x !== d.extra.id) : [...skip, d.extra.id])} />
              <span>{KIND_ICONS[kindOf(d.extra)]} {d.extra.title}{#if !d.keep}<small> (the seasons are here one by one)</small>{/if}</span>
            </label>
          </li>
        {/each}
      </ul>
    </details>
    <div>
      <button type="button" class="main" disabled={busy || !chosen.length} onclick={tidy}>Remove {chosen.length}</button>
      <button type="button" disabled={busy} onclick={keepAll}>Keep them all</button>
    </div>
  </aside>
{/if}

<style>
  aside {
    margin-bottom: var(--space-4);
    padding: var(--space-3) var(--space-4);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
    font-size: var(--text-sm);
  }

  p {
    margin: 0;
  }

  ul {
    max-height: 18rem;
    margin: 0;
    padding: 0;
    overflow: auto;
    list-style: none;
  }

  summary,
  label {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    min-height: var(--target);
    cursor: pointer;
  }

  small {
    color: var(--text-muted);
  }

  div {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  button {
    min-height: var(--target);
    padding: 0 var(--space-4);
    border: 1px solid var(--border);
    border-radius: var(--radius-pill);
    background: var(--surface);
    color: var(--text);
    font-weight: 700;
    cursor: pointer;
  }

  .main {
    border-color: transparent;
    background: var(--accent);
    color: var(--accent-text);
  }
</style>
