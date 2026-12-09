<script lang="ts">
  import { createGroup } from './db';
  import type { Group } from './groups';
  import MediaObject from './MediaObject.svelte';
  import { STATUS_LABELS, TYPE_ICONS, TYPE_LABELS, type Item } from './model';
  import { navigate, routeHash } from './router.svelte';
  import { findUniverses, readNames, saveName } from './universes';

  /** Everything joined up through links, in release order. */
  interface Props {
    items: Item[];
    groups: Group[];
    onopen: (item: Item) => void;
    onchanged: () => void;
  }
  let { items, groups, onopen, onchanged }: Props = $props();

  let names = $state(readNames());
  const universes = $derived(findUniverses(items, names));
  let open = $state<Record<string, boolean>>({});
  let renaming = $state<string | null>(null);
  let draft = $state('');
  let message = $state('');

  const hours = (m: number) => (m >= 90 ? `about ${Math.round(m / 60)} hours` : m > 0 ? `about ${m} minutes` : '');

  async function collect(u: (typeof universes)[number]) {
    // Things already in another collection would move: only take the loose ones.
    const grouped = new Set(groups.flatMap((g) => g.itemIds));
    const loose = u.items.filter((i) => !grouped.has(i.id)).map((i) => i.id);
    if (!loose.length) return void (message = 'Everything here is already in a collection.');
    await createGroup(u.name, loose);
    message = `Made the collection “${u.name}”${loose.length < u.items.length ? ` with the ${loose.length} things not already in one` : ''}.`;
    onchanged();
  }
</script>

<div class="page">
  <nav class="tabs" aria-label="Ways to see your things">
    <a href={routeHash.shelf} onclick={(e) => { e.preventDefault(); navigate(routeHash.shelf); }}>Shelf</a>
    <a href={routeHash.collections} onclick={(e) => { e.preventDefault(); navigate(routeHash.collections); }}>Collections</a>
    <a href={routeHash.universes} aria-current="page">Universes</a>
  </nav>

  <p class="intro">A universe is everything joined up through links: sequels, seasons, spin-offs, adaptations. Link things on their pages, or when you add them from search, and they gather here by themselves.</p>
  <p class="status" role="status">{message}</p>

  {#if universes.length}
    <ul class="list" aria-label="Your universes">
      {#each universes as u (u.id)}
        {@const expanded = open[u.id] ?? universes.length <= 3}
        <li class="uni">
          <div class="u-head">
            <div class="u-covers" aria-hidden="true">
              {#each u.items.slice(0, 5) as i, k (i.id)}
                <span style:--k={k}><MediaObject type={i.type} title={i.title} cover={i.cover} seed={i.id} /></span>
              {/each}
            </div>
            <div class="u-text">
              {#if renaming === u.id}
                <form class="rename" onsubmit={(e) => { e.preventDefault(); names = saveName(u.id, draft); renaming = null; }}>
                  <label class="visually-hidden" for={`un-${u.id}`}>Universe name</label>
                  <input id={`un-${u.id}`} bind:value={draft} maxlength="120" />
                  <button type="submit" class="mini">Save</button>
                  <button type="button" class="mini" onclick={() => (renaming = null)}>Cancel</button>
                </form>
              {:else}
                <h2>{u.name}</h2>
              {/if}
              <p class="u-meta">
                {u.items.length} things · {u.types.map((t) => `${TYPE_ICONS[t]} ${TYPE_LABELS[t].toLowerCase()}`).join(', ')}
              </p>
              <div class="bar" role="progressbar" aria-label={`${u.name}: finished`} aria-valuemin={0} aria-valuemax={u.items.length} aria-valuenow={u.done} aria-valuetext={`${u.done} of ${u.items.length} finished`}>
                <span style:width={`${Math.round((u.done / u.items.length) * 100)}%`}></span>
              </div>
              <p class="u-meta">{u.done} of {u.items.length} finished{hours(u.minutes) ? ` · ${hours(u.minutes)} so far` : ''}</p>
            </div>
          </div>
          <div class="u-actions">
            <button type="button" class="mini" aria-expanded={expanded} onclick={() => (open = { ...open, [u.id]: !expanded })}>{expanded ? 'Hide' : 'Show all'}</button>
            <button type="button" class="mini" onclick={() => { renaming = u.id; draft = u.name; }}>Rename</button>
            <button type="button" class="mini" onclick={() => collect(u)}>Make a collection</button>
          </div>
          {#if expanded}
            <ol class="timeline" aria-label={`${u.name}, in order`}>
              {#each u.items as i (i.id)}
                <li>
                  <a href={routeHash.item(i.id)} onclick={(e) => { e.preventDefault(); onopen(i); }}>
                    <span class="t-year">{(i.meta?.released ?? '').slice(0, 4) || '·'}</span>
                    <span class="t-title"><span aria-hidden="true">{TYPE_ICONS[i.type]}</span> {i.title}</span>
                    <span class="t-status" class:done={i.status === 'finished' || i.status === 'revisiting'}>{STATUS_LABELS[i.status]}</span>
                  </a>
                </li>
              {/each}
            </ol>
          {/if}
        </li>
      {/each}
    </ul>
  {:else}
    <p class="empty">No universes yet. Open something and link it to its sequel, season or spin-off under <strong>Connections</strong>.</p>
  {/if}
</div>

<style>
  .page {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }

  .tabs {
    display: flex;
    gap: var(--space-1);
    padding: 0.25rem;
    border-radius: var(--radius-pill);
    background: var(--surface-2);
    align-self: flex-start;
  }

  .tabs a {
    display: inline-flex;
    align-items: center;
    min-height: var(--target);
    padding: 0 var(--space-4);
    border-radius: var(--radius-pill);
    color: var(--text);
    font-weight: 600;
    text-decoration: none;
  }

  .tabs a[aria-current='page'] {
    background: var(--surface);
    box-shadow: 0 1px 3px rgb(0 0 0 / 0.15);
  }

  .intro,
  .empty,
  .status,
  .u-meta {
    margin: 0;
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .status:empty {
    display: none;
  }

  .list {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .uni {
    padding: var(--space-3) var(--space-4);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
  }

  .u-head {
    display: flex;
    gap: var(--space-4);
    align-items: center;
  }

  .u-covers {
    position: relative;
    flex: none;
    width: 6.5rem;
    height: 5.5rem;
  }

  .u-covers span {
    position: absolute;
    bottom: 0;
    left: calc(var(--k) * 0.9rem);
    width: 2.8rem;
    transform: rotate(calc((var(--k) - 2) * 3deg));
  }

  .u-text {
    flex: 1;
    min-width: 0;
  }

  h2 {
    margin: 0 0 0.2rem;
    font-size: var(--text-lg);
  }

  .bar {
    height: 0.5rem;
    margin: 0.4rem 0 0.2rem;
    overflow: hidden;
    border-radius: var(--radius-pill);
    background: var(--surface-2);
  }

  .bar span {
    display: block;
    height: 100%;
    background: var(--accent);
  }

  .u-actions,
  .rename {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
    margin-top: var(--space-2);
  }

  .rename input {
    flex: 1 1 10rem;
    min-height: var(--target);
    padding: 0 var(--space-2);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface);
    color: var(--text);
  }

  .mini {
    min-height: var(--target);
    padding: 0 var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-pill);
    background: var(--surface);
    color: var(--text);
    font-size: var(--text-sm);
    cursor: pointer;
  }

  .timeline {
    margin: var(--space-3) 0 0;
    padding: 0 0 0 var(--space-3);
    border-left: 3px solid var(--border);
    list-style: none;
  }

  .timeline a {
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--space-3);
    align-items: baseline;
    min-height: var(--target);
    padding: 0.35rem 0;
    color: var(--text);
    text-decoration: none;
  }

  .timeline a:hover .t-title {
    text-decoration: underline;
  }

  .t-year {
    width: 2.6rem;
    color: var(--text-muted);
    font-variant-numeric: tabular-nums;
  }

  .t-title {
    flex: 1 1 10rem;
    font-weight: 600;
  }

  .t-status {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .t-status.done {
    color: var(--text);
  }
</style>
