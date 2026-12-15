<script lang="ts">
  import ViewTabs from './ViewTabs.svelte';
  import { createGroup, linkItems, unlinkItems } from './db';
  import type { Group } from './groups';
  import MediaObject from './MediaObject.svelte';
  import { KIND_ICONS, kindOf, STATUS_LABELS, KIND_LABELS, type Item } from './model';
  import { navigate, routeHash } from './router.svelte';
  import { candidates, findUniverses, joinedTo, moveName, readNames, saveName, universeIdOf, type Universe } from './universes';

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
  let editing = $state<string | null>(null);
  let draft = $state('');
  let query = $state('');
  let message = $state('');
  let busy = $state(false);

  // A new universe: pick two things, then name it.
  let making = $state(false);
  let picked = $state<Item[]>([]);
  let newName = $state('');
  let newQuery = $state('');

  function startEdit(u: Universe) {
    editing = u.id;
    draft = u.name;
    query = '';
    open = { ...open, [u.id]: true };
  }

  function saveDraft(u: Universe) {
    names = saveName(u.id, draft === u.name && !names[u.id] ? '' : draft);
  }

  async function addTo(u: Universe, item: Item) {
    busy = true;
    saveDraft(u);
    // Joined to the first in story order; "same universe" is the loosest link that still counts.
    await linkItems(item.id, u.items[0]!.id, 'same_universe');
    const id = universeIdOf([...u.items.map((i) => i.id), item.id]);
    names = moveName(u.id, id);
    if (editing === u.id) editing = id ?? null;
    open = { ...open, [id!]: true };

    message = `Added “${item.title}” to ${draft || u.name}.`;
    busy = false;
    onchanged();
  }

  async function removeFrom(u: Universe, item: Item) {
    busy = true;
    saveDraft(u);
    for (const other of joinedTo(item, u.items)) await unlinkItems(item.id, other);
    const rest = u.items.filter((i) => i.id !== item.id);
    const id = rest.length >= 2 ? universeIdOf(rest.map((i) => i.id)) : undefined;
    names = id ? moveName(u.id, id) : saveName(u.id, '');
    if (editing === u.id) editing = id ?? null;
    message = rest.length >= 2
      ? `Took “${item.title}” out of ${draft || u.name}. Its other links are kept.`
      : `Took “${item.title}” out. A universe needs two things, so this one is gone.`;
    busy = false;
    onchanged();
  }

  async function create() {
    if (picked.length < 2) return;
    busy = true;
    for (const other of picked.slice(1)) await linkItems(other.id, picked[0]!.id, 'same_universe');
    const id = universeIdOf(picked.map((i) => i.id))!;
    if (newName.trim()) names = saveName(id, newName);
    message = `Made the universe “${newName.trim() || picked[0]!.title}”.`;
    making = false;
    picked = [];
    newName = '';
    newQuery = '';
    open = { ...open, [id]: true };
    busy = false;
    onchanged();
  }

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
<ViewTabs current="universes" pile={items.filter((i) => i.status === 'want' && !i.deletedAt).length} />

  <p class="intro"><strong>What's connected.</strong> Sequels, seasons, spin-offs and adaptations gather here by themselves once they're linked. To put things together your own way, make a collection.</p>
  <p class="status" role="status">{message}</p>

  {#if making}
    <form class="maker" aria-label="New universe" onsubmit={(e) => { e.preventDefault(); void create(); }}>
      <label class="field">Name <span class="hint">(optional)</span>
        <input bind:value={newName} maxlength="120" placeholder="e.g. Avatar" />
      </label>
      {#if picked.length}
        <ul class="chips" aria-label="In it so far">
          {#each picked as p (p.id)}
            <li><span aria-hidden="true">{KIND_ICONS[kindOf(p)]}</span> {p.title}
              <button type="button" class="x" aria-label={`Take out ${p.title}`} onclick={() => (picked = picked.filter((x) => x.id !== p.id))}>×</button>
            </li>
          {/each}
        </ul>
      {/if}
      <label class="field">Add something from your library
        <input type="search" bind:value={newQuery} placeholder="Title or creator" />
      </label>
      {#if newQuery.trim()}
        {@const found = candidates(items, new Set(picked.map((p) => p.id)), newQuery)}
        <ul class="picks" aria-label="Matches">
          {#each found as c (c.id)}
            <li><button type="button" class="pick" onclick={() => (picked = [...picked, c])}>
              <span aria-hidden="true">{KIND_ICONS[kindOf(c)]}</span> {c.title}{c.creator ? ` · ${c.creator}` : ''}
            </button></li>
          {:else}
            <li class="u-meta">Nothing matches.</li>
          {/each}
        </ul>
      {/if}
      <div class="u-actions">
        <button type="submit" class="mini primary" disabled={picked.length < 2 || busy}>{picked.length < 2 ? `Pick ${2 - picked.length} more` : 'Make universe'}</button>
        <button type="button" class="mini" onclick={() => { making = false; picked = []; newQuery = ''; }}>Cancel</button>
      </div>
    </form>
  {:else}
    <button type="button" class="mini new" onclick={() => (making = true)}>＋ New universe</button>
  {/if}

  {#if universes.length}
    <ul class="list" aria-label="Your universes">
      {#each universes as u (u.id)}
        {@const expanded = open[u.id] ?? universes.length <= 3}
        <li class="uni">
          <div class="u-head">
            <div class="u-covers" aria-hidden="true">
              {#each u.items.slice(0, 5) as i, k (i.id)}
                <span style:--k={k}><MediaObject of={i} type={i.type} title={i.title} cover={i.cover} seed={i.id} /></span>
              {/each}
            </div>
            <div class="u-text">
              {#if editing === u.id}
                <form class="rename" onsubmit={(e) => { e.preventDefault(); saveDraft(u); editing = null; message = 'Saved.'; }}>
                  <label class="visually-hidden" for={`un-${u.id}`}>Universe name</label>
                  <input id={`un-${u.id}`} bind:value={draft} maxlength="120" />
                </form>
              {:else}
                <h2>{u.name}</h2>
              {/if}
              <p class="u-meta">
                {u.items.length} things · {[...new Set(u.items.map(kindOf))].map((t) => `${KIND_ICONS[t]} ${KIND_LABELS[t].toLowerCase()}`).join(', ')}
              </p>
              <div class="bar" role="progressbar" aria-label={`${u.name}: finished`} aria-valuemin={0} aria-valuemax={u.items.length} aria-valuenow={u.done} aria-valuetext={`${u.done} of ${u.items.length} finished`}>
                <span style:width={`${Math.round((u.done / u.items.length) * 100)}%`}></span>
              </div>
              <p class="u-meta">{u.done} of {u.items.length} finished{hours(u.minutes) ? ` · ${hours(u.minutes)} so far` : ''}</p>
            </div>
          </div>
          <div class="u-actions">
            <button type="button" class="mini" aria-expanded={expanded} onclick={() => (open = { ...open, [u.id]: !expanded })}>{expanded ? 'Hide' : 'Show all'}</button>
            {#if editing === u.id}
              <button type="button" class="mini primary" onclick={() => { saveDraft(u); editing = null; message = 'Saved.'; }}>Done</button>
            {:else}
              <button type="button" class="mini" onclick={() => startEdit(u)}>Edit</button>
            {/if}
            <button type="button" class="mini" onclick={() => collect(u)}>Make a collection</button>
          </div>
          {#if expanded}
            <ol class="timeline" aria-label={`${u.name}, in order`}>
              {#each u.items as i (i.id)}
                <li class:editing={editing === u.id}>
                  {#if editing === u.id}
                    <button type="button" class="x" disabled={busy} aria-label={`Take ${i.title} out of ${u.name}`} onclick={() => removeFrom(u, i)}>×</button>
                  {/if}
                  <a href={routeHash.item(i.id)} onclick={(e) => { e.preventDefault(); onopen(i); }}>
                    <span class="t-year">{(i.meta?.released ?? '').slice(0, 4) || '·'}</span>
                    <span class="t-title"><span aria-hidden="true">{KIND_ICONS[kindOf(i)]}</span> {i.title}</span>
                    <span class="t-status" class:done={i.status === 'finished' || i.status === 'revisiting'}>{STATUS_LABELS[i.status]}</span>
                  </a>
                </li>
              {/each}
            </ol>
            {#if editing === u.id}
              <label class="field add">Add to {u.name}
                <input type="search" bind:value={query} placeholder="Search your library" />
              </label>
              {#if query.trim()}
                {@const found = candidates(items, new Set(u.items.map((i) => i.id)), query)}
                <ul class="picks" aria-label="Matches">
                  {#each found as c (c.id)}
                    <li><button type="button" class="pick" disabled={busy} onclick={() => addTo(u, c)}>
                      <span aria-hidden="true">{KIND_ICONS[kindOf(c)]}</span> {c.title}{c.creator ? ` · ${c.creator}` : ''}
                    </button></li>
                  {:else}
                    <li class="u-meta">Nothing matches.</li>
                  {/each}
                </ul>
              {/if}
            {/if}
          {/if}
        </li>
      {/each}
    </ul>
  {:else}
    <p class="empty">No universes yet. Make one with <strong>New universe</strong>, or open something and link it to its sequel, season or spin-off under <strong>Connections</strong>.</p>
  {/if}
</div>

<style>
  .page {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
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

  .timeline li.editing {
    display: flex;
    gap: var(--space-2);
    align-items: center;
  }

  .timeline li.editing a {
    flex: 1;
  }

  .x {
    flex: none;
    width: var(--target);
    height: var(--target);
    border: 1px solid var(--border);
    border-radius: 50%;
    background: var(--surface);
    color: var(--text);
    font-size: 1.1rem;
    line-height: 1;
    cursor: pointer;
  }

  .maker {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-3) var(--space-4);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    font-size: var(--text-sm);
    font-weight: 600;
  }

  .field.add {
    margin-top: var(--space-3);
  }

  .hint {
    color: var(--text-muted);
    font-weight: 400;
  }

  .field input {
    min-height: var(--target);
    padding: 0 var(--space-2);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface);
    color: var(--text);
    font: inherit;
    font-weight: 400;
  }

  .chips,
  .picks {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .chips li {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    justify-content: space-between;
  }

  .pick {
    width: 100%;
    min-height: var(--target);
    padding: 0 var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    color: var(--text);
    text-align: left;
    cursor: pointer;
  }

  .mini.primary {
    border-color: var(--accent);
    background: var(--accent);
    color: var(--accent-text);
  }

  .mini:disabled {
    opacity: 0.6;
    cursor: default;
  }

  .new {
    align-self: flex-start;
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
