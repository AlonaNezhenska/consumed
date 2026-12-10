<script lang="ts">
  /**
   * Going through what's missing before deciding anything: by problem, or one thing at a time.
   * Ignoring is only offered once you can see what you'd be ignoring, and can always be undone.
   * Used in the shelf's notice and in Settings.
   */
  import { missingSummary } from './missing';
  import { missingIgnore, setIgnored, setItemIgnored } from './missingIgnore.svelte';
  import type { Item } from './model';
  import { routeHash } from './router.svelte';

  let { items, onopen }: { items: Item[]; onopen: (item: Item) => void } = $props();

  const missing = $derived(missingSummary(items, missingIgnore.keys, missingIgnore.items));
  const itemById = $derived(new Map(items.map((i) => [i.id, i])));
  const counted = $derived(missing.lines.filter((l) => !l.ignored));
  // Reviewing what's missing: by problem, or one thing at a time. Ignoring comes only after seeing.
  let reviewBy = $state<'problem' | 'thing'>('problem');
  let opened = $state<string | null>(null);
  let thingsShown = $state(20);
  /** Problems you've asked to see in full. */
  let full = $state<string[]>([]);
  const SHORT: Record<string, string> = {
    'book-length': 'word count', words: 'word count', 'film-length': 'running time', episodes: 'episodes',
    'episode-length': 'episode length', animated: 'animated or not', category: 'category', cover: 'cover',
  };
  /** Each thing with what it's missing, among the problems you still care about. */
  const byThing = $derived.by(() => {
    const m = new Map<string, string[]>();
    for (const l of counted) for (const id of l.ids) m.set(id, [...(m.get(id) ?? []), SHORT[l.key] ?? l.key]);
    return [...m].map(([id, what]) => ({ id, what: [...new Set(what)] })).filter((x) => itemById.has(x.id));
  });
</script>

      <div class="mn-review" id="mn-review">
        <div class="mn-modes" role="group" aria-label="Review">
          <button type="button" aria-pressed={reviewBy === 'problem'} onclick={() => (reviewBy = 'problem')}>By problem</button>
          <button type="button" aria-pressed={reviewBy === 'thing'} onclick={() => (reviewBy = 'thing')}>One by one</button>
        </div>

        {#if reviewBy === 'problem'}
          <ul class="mn-why" aria-label="Problems">
            {#each missing.lines as l (l.key)}
              <li class:off={l.ignored}>
                <div class="mn-row">
                  <button type="button" class="mn-which" aria-expanded={opened === l.key} onclick={() => (opened = opened === l.key ? null : l.key)}>
                    <span aria-hidden="true">{opened === l.key ? '▾' : '▸'}</span> {l.text}{l.ignored ? ' (ignored)' : ''}
                  </button>
                  {#if l.ignored}
                    <button type="button" class="mn-toggle" aria-label={`Don't ignore: ${l.text}`} onclick={() => setIgnored(l.key, false)}>Don't ignore</button>
                  {/if}
                </div>
                {#if opened === l.key}
                  <ul class="mn-items">
                    {#each full.includes(l.key) ? l.ids : l.ids.slice(0, 30) as id (id)}
                      {@const it = itemById.get(id)}
                      {#if it}
                        <li>
                          <a href={routeHash.item(id)} onclick={(e) => { e.preventDefault(); onopen(it); }}>{it.title}</a>
                          <button type="button" class="mn-x" aria-label={`Ignore ${it.title}`} title="Ignore this one" onclick={() => setItemIgnored(id, true)}>✕</button>
                        </li>
                      {/if}
                    {/each}
                    {#if l.ids.length > 30 && !full.includes(l.key)}<li><button type="button" class="more" onclick={() => (full = [...full, l.key])}>and {l.ids.length - 30} more</button></li>{/if}
                  </ul>
                  {#if !l.ignored}
                    <button type="button" class="mn-toggle wide" aria-label={`Ignore all: ${l.text}`} onclick={() => { setIgnored(l.key, true); opened = null; }}>Ignore all {l.count}</button>
                  {/if}
                {/if}
              </li>
            {/each}
          </ul>
        {:else}
          {#if byThing.length}
            <ul class="mn-things" aria-label="Things missing details">
              {#each byThing.slice(0, thingsShown) as t (t.id)}
                {@const it = itemById.get(t.id)!}
                <li>
                  <a href={routeHash.item(t.id)} onclick={(e) => { e.preventDefault(); onopen(it); }}>{it.title}</a>
                  <span class="mn-what">no {t.what.join(', no ')}</span>
                  <button type="button" class="mn-toggle" aria-label={`Ignore ${it.title}`} onclick={() => setItemIgnored(t.id, true)}>Ignore</button>
                </li>
              {/each}
            </ul>
            {#if byThing.length > thingsShown}
              <button type="button" class="mn-toggle wide" onclick={() => (thingsShown += 40)}>Show more ({byThing.length - thingsShown} left)</button>
            {/if}
          {:else}
            <p class="mn-none">Nothing left to review.</p>
          {/if}
        {/if}

        {#if missing.ignoredItems.length}
          <details class="mn-set-aside">
            <summary>{missing.ignoredItems.length} {missing.ignoredItems.length === 1 ? 'thing' : 'things'} ignored</summary>
            <ul class="mn-items">
              {#each missing.ignoredItems as id (id)}
                {@const it = itemById.get(id)}
                {#if it}<li>{it.title} <button type="button" class="mn-toggle" aria-label={`Don't ignore ${it.title}`} onclick={() => setItemIgnored(id, false)}>Don't ignore</button></li>{/if}
              {/each}
            </ul>
          </details>
        {/if}
      </div>

<style>
  .mn-review {
    display: grid;
    gap: var(--space-2);
    flex-basis: 100%;
    padding-top: var(--space-2);
    border-top: 1px solid color-mix(in srgb, #c98a1a 40%, var(--border));
  }

  .mn-modes {
    display: flex;
    gap: var(--space-1);
  }

  .mn-modes button {
    min-height: 2rem;
    padding: 0 var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-pill);
    background: var(--surface);
    color: var(--text);
    cursor: pointer;
  }

  .mn-modes button[aria-pressed='true'] {
    border-color: var(--accent);
    background: var(--surface-2);
    font-weight: 700;
  }

  ul.mn-why,
  .mn-things {
    display: grid;
    gap: var(--space-1);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .mn-things li {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-2);
    align-items: center;
    padding: var(--space-1) 0;
    border-bottom: 1px solid color-mix(in srgb, #c98a1a 18%, var(--border));
  }

  .mn-things a {
    flex: 1 1 10rem;
    color: var(--text);
    font-weight: 600;
  }

  .mn-what {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .mn-x {
    width: 1.5rem;
    height: 1.5rem;
    margin-left: 2px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: none;
    color: var(--text-muted);
    font-size: 0.75rem;
    cursor: pointer;
  }

  .mn-x:hover,
  .mn-x:focus-visible {
    background: var(--surface-2);
    color: var(--text);
  }

  .mn-toggle.wide {
    justify-self: start;
    margin: 0 0 var(--space-2) 1.2rem;
  }

  .mn-set-aside summary {
    color: var(--text-muted);
    font-size: var(--text-sm);
    cursor: pointer;
  }

  .mn-row {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    justify-content: space-between;
  }
  .mn-which {
    flex: 1;
    min-height: var(--target);
    padding: 0;
    border: 0;
    background: none;
    color: var(--text);
    text-align: left;
    cursor: pointer;
  }
  .off .mn-which {
    color: var(--text-muted);
    text-decoration: line-through;
  }
  .mn-toggle {
    flex: none;
    min-height: 2rem;
    padding: 0 var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-pill);
    background: var(--surface);
    color: var(--text);
    font-size: var(--text-sm);
    cursor: pointer;
  }
  .mn-items {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-3);
    margin: 0 0 var(--space-2) 1.2rem;
    padding: 0;
    list-style: none;
    font-size: var(--text-sm);
  }
  .mn-items a {
    color: var(--link, var(--accent));
  }
  .mn-items button.more {
    padding: 0;
    border: 0;
    background: none;
    font: inherit;
    text-decoration: underline;
    cursor: pointer;
  }

  .mn-items .more {
    color: var(--text-muted);
  }

  .mn-none {
    margin: 0;
    color: var(--text-muted);
    font-size: var(--text-sm);
  }
</style>
