<script lang="ts">
  import { tick } from 'svelte';
  import { createGroup } from './db';
  import { suggestName, type Group } from './groups';
  import GroupView from './GroupView.svelte';
  import MediaObject from './MediaObject.svelte';
  import { TYPE_ICONS, TYPE_LABELS, type Item } from './model';
  import { navigate, routeHash } from './router.svelte';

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
  <nav class="tabs" aria-label="Ways to see your things">
    <a href={routeHash.shelf} onclick={(e) => { e.preventDefault(); navigate(routeHash.shelf); }}>Shelf</a>
    <a href={routeHash.collections} aria-current="page">Collections</a>
    <a href={routeHash.universes} onclick={(e) => { e.preventDefault(); navigate(routeHash.universes); }}>Universes</a>
  </nav>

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
    <ul class="grid" aria-label="Your collections">
      {#each list as { g, members } (g.id)}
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
