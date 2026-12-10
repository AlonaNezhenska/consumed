<script lang="ts">
  import ViewTabs from './ViewTabs.svelte';
  import { tick } from 'svelte';
  import { createGroup } from './db';
  import { suggestName, type Group } from './groups';
  import GroupView from './GroupView.svelte';
  import MediaObject from './MediaObject.svelte';
  import { TYPE_ICONS, TYPE_LABELS, type Item } from './model';
  import { navigate, routeHash } from './router.svelte';
  import { fold, matchesQuery } from './library';

  /** Every group, as a page of its own: open one, or make a new one from anything in the library. */
  interface Props {
    items: Item[];
    groups: Group[];
    onopen: (item: Item) => void;
    onchanged: () => void;
  }
  let { items, groups, onopen, onchanged }: Props = $props();

  const byId = $derived(new Map(items.map((i) => [i.id, i])));
  const list = $derived(
    groups
      .map((g) => ({ g, members: g.itemIds.map((id) => byId.get(id)).filter((i): i is Item => !!i) }))
      .filter((x) => x.members.length)
      .sort((a, b) => b.g.updatedAt - a.g.updatedAt),
  );

  // --- Searching the collections: by name, or by anything inside one ---
  let find = $state('');
  const found = $derived.by(() => {
    const q = find.trim();
    if (!q) return list.map((x) => ({ ...x, inside: [] as Item[] }));
    return list
      .map((x) => ({ ...x, byName: fold(x.g.name).includes(fold(q)), inside: x.members.filter((m) => matchesQuery(m, q)) }))
      .filter((x) => x.byName || x.inside.length);
  });

  let openId = $state<string | null>(null);
  let origin = $state<DOMRect | null>(null);
  const openGroup = $derived(groups.find((g) => g.id === openId && !g.deletedAt));
  let view = $state<GroupView>();
  async function showGroup(id: string, el: HTMLElement) {
    origin = el.getBoundingClientRect();
    openId = id;
    await tick();
    await view?.show();
  }

  // --- A new collection ---
  let making = $state(false);
  let name = $state('');
  let query = $state('');
  let picked = $state<string[]>([]);
  let message = $state('');
  const matches = $derived.by(() => {
    const q = query.trim().toLowerCase();
    const pool = items.filter((i) => i.deletedAt === undefined);
    const found = q ? pool.filter((i) => i.title.toLowerCase().includes(q) || i.creator?.toLowerCase().includes(q)) : pool;
    return found.slice(0, 40);
  });
  const placeholder = $derived(picked.length ? suggestName(picked.map((id) => byId.get(id)?.title ?? '')) : 'Studio Ghibli');

  async function make(e: SubmitEvent) {
    e.preventDefault();
    if (!picked.length) return void (message = 'Pick at least one thing for it.');
    const g = await createGroup(name.trim() || placeholder, picked);
    message = `Made “${g.name}”.`;
    making = false;
    name = '';
    query = '';
    picked = [];
    onchanged();
  }
</script>

<div class="page">
<ViewTabs current="collections" pile={items.filter((i) => i.status === 'want' && !i.deletedAt).length} />

  <p class="intro">Collections are things you put together yourself: a series, a watch-list for winter, favourites. Each stands as one stack on your shelf. Something can be in one collection at a time.</p>

  <button type="button" class="primary" aria-expanded={making} onclick={() => (making = !making)}>＋ New collection</button>
  <p class="status" role="status">{message}</p>

  {#if making}
    <form class="new" onsubmit={make} aria-label="New collection">
      <label>
        <span>Name</span>
        <input bind:value={name} maxlength="120" {placeholder} />
      </label>
      <label>
        <span>Find things to put in it</span>
        <input type="search" bind:value={query} placeholder="Title or creator" />
      </label>
      <ul class="pick" aria-label="Things to choose from">
        {#each matches as i (i.id)}
          <li>
            <label>
              <input type="checkbox" checked={picked.includes(i.id)} onchange={() => (picked = picked.includes(i.id) ? picked.filter((x) => x !== i.id) : [...picked, i.id])} />
              <span aria-hidden="true">{TYPE_ICONS[i.type]}</span> {i.title}
            </label>
          </li>
        {/each}
      </ul>
      <button type="submit" class="primary">Make it{picked.length ? ` (${picked.length})` : ''}</button>
    </form>
  {/if}

  {#if list.length}
    <div class="search" role="search">
      <label for="col-q" class="visually-hidden">Search your collections</label>
      <span class="glass" aria-hidden="true">⌕</span>
      <input id="col-q" type="search" bind:value={find} placeholder="Search collections and what's in them" autocomplete="off" enterkeyhint="search"
        onkeydown={(e) => { if (e.key === 'Escape' && find) { e.preventDefault(); find = ''; } }} />
      {#if find}<button type="button" class="clear" onclick={() => (find = '')} aria-label="Clear search">✕</button>{/if}
    </div>
    {#if find.trim()}
      <p class="status" role="status">
        {found.length ? `${found.length} ${found.length === 1 ? 'collection' : 'collections'} for “${find.trim()}”` : `No collection matches “${find.trim()}”.`}
      </p>
    {/if}
  {/if}
  {#if list.length}
    <ul class="grid" aria-label="Your collections">
      {#each found as { g, members, inside } (g.id)}
        {@const front = (g.coverFrom && byId.get(g.coverFrom)) || members[0]!}
        <li>
          <button type="button" class="card" onclick={(e) => showGroup(g.id, e.currentTarget)}>
            <span class="covers">
              {#each members.slice(1, 3).reverse() as b, k (b.id)}
                <span class="behind" style:--k={members.slice(1, 3).length - k}><MediaObject type={b.type} title={b.title} cover={b.cover} seed={b.id} /></span>
              {/each}
              <span class="front"><MediaObject type={front.type} title={g.name} cover={g.cover ?? front.cover} seed={g.id} /></span>
            </span>
            <span class="c-name">{g.name}</span>
            <span class="c-meta">{members.length} {members.length === 1 ? 'thing' : 'things'} · {[...new Set(members.map((m) => TYPE_LABELS[m.type].toLowerCase()))].join(', ')}</span>
            {#if inside.length && find.trim()}<span class="c-has">Has {inside.slice(0, 2).map((m) => m.title).join(', ')}{inside.length > 2 ? ` +${inside.length - 2}` : ''}</span>{/if}
          </button>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="empty">No collections yet. Make one here, or choose <strong>Group things</strong> on your shelf.</p>
  {/if}
</div>

{#if openGroup}
  <GroupView bind:this={view} group={openGroup} {items} {groups} {origin} {onopen} {onchanged} onclose={() => (openId = null)} />
{/if}

<style>
  .page {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }


  .intro,
  .empty,
  .status,
  .c-meta {
    margin: 0;
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .status:empty {
    display: none;
  }

  .primary {
    align-self: flex-start;
    min-height: var(--target);
    padding: 0 var(--space-4);
    border: 0;
    border-radius: var(--radius-pill);
    background: var(--accent);
    color: var(--on-accent, #fff);
    font-weight: 700;
    cursor: pointer;
  }

  .new {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-3);
    border-radius: var(--radius-md);
    background: var(--surface-2);
  }

  .new > label {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    font-weight: 600;
  }

  .new input:not([type='checkbox']) {
    min-height: var(--target);
    padding: 0 var(--space-2);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface);
    color: var(--text);
  }

  .pick {
    max-height: 16rem;
    margin: 0;
    padding: 0;
    overflow: auto;
    list-style: none;
  }

  .pick label {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--target);
  }

  .search {
    position: relative;
    display: flex;
    align-items: center;
  }

  .glass {
    position: absolute;
    left: var(--space-3);
    color: var(--text-muted);
    font-size: 1.25rem;
    pointer-events: none;
  }

  .search input {
    width: 100%;
    min-height: var(--target);
    padding: var(--space-2) var(--target) var(--space-2) calc(var(--space-3) + 1.5rem);
    border: 1px solid var(--border);
    border-radius: var(--radius-pill);
    background: var(--surface);
  }

  .search input::-webkit-search-cancel-button {
    display: none;
  }

  .clear {
    position: absolute;
    right: 0;
    width: var(--target);
    height: var(--target);
    border: 0;
    border-radius: var(--radius-pill);
    background: transparent;
    color: var(--text-muted);
  }

  .c-has {
    color: var(--accent-strong, var(--accent));
    font-size: var(--text-sm);
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(9.5rem, 1fr));
    gap: var(--space-4);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .card {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    width: 100%;
    padding: var(--space-2);
    border: 0;
    border-radius: var(--radius-md);
    background: none;
    color: var(--text);
    text-align: start;
    cursor: pointer;
  }

  .card:hover {
    background: var(--surface-2);
  }

  .covers {
    position: relative;
    display: block;
    width: 72%;
    margin: var(--space-2) auto var(--space-2);
  }

  .behind {
    position: absolute;
    inset: 0;
    transform: translate(calc(var(--k) * 8px), calc(var(--k) * -6px)) rotate(calc(var(--k) * 4deg));
    opacity: 0.85;
  }

  .front {
    position: relative;
    display: block;
  }

  .c-name {
    font-weight: 700;
  }
</style>
