<script lang="ts">
  import MediaObject from './MediaObject.svelte';
  import { ITEM_TYPES, TYPE_ICONS, TYPE_LABELS, type Item, type ItemType } from './model';
  import QuickStatus from './QuickStatus.svelte';
  import { routeHash } from './router.svelte';
  import ViewTabs from './ViewTabs.svelte';

  /**
   * The pile: everything you want to try, kept off the shelf until you start
   * it. One pile per kind of thing; start or finish anything in one tap.
   */
  interface Props {
    items: Item[];
    onopen: (item: Item) => void;
    onchanged: () => void;
  }
  let { items, onopen, onchanged }: Props = $props();

  const want = $derived(items.filter((i) => i.status === 'want' && i.deletedAt === undefined));
  type Sort = 'added' | 'oldest' | 'title';
  let sort = $state<Sort>('added');
  let only = $state<ItemType | ''>('');
  const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });
  const piles = $derived.by(() => {
    const list = [...want].sort((a, b) =>
      sort === 'title' ? collator.compare(a.title, b.title) : sort === 'oldest' ? a.createdAt - b.createdAt : b.createdAt - a.createdAt,
    );
    return ITEM_TYPES.map((t) => ({ type: t, list: list.filter((i) => i.type === t) })).filter((p) => p.list.length && (!only || p.type === only));
  });
</script>

<ViewTabs current="pile" pile={want.length} />

{#if want.length === 0}
  <p class="empty">Your pile is empty. Things you mark <strong>Want to try</strong> wait here until you start them, so they stay off your shelf.</p>
{:else}
  <p class="intro">{want.length} {want.length === 1 ? 'thing' : 'things'} waiting. Start one or mark it finished and it moves to your shelf.</p>

  <div class="bar">
    <label for="pile-only">Show</label>
    <select id="pile-only" bind:value={only}>
      <option value="">Everything</option>
      {#each ITEM_TYPES.filter((t) => want.some((i) => i.type === t)) as t (t)}<option value={t}>{TYPE_LABELS[t]}</option>{/each}
    </select>
    <label for="pile-sort">Sort</label>
    <select id="pile-sort" bind:value={sort}>
      <option value="added">Newest on top</option>
      <option value="oldest">Waiting longest</option>
      <option value="title">Title A–Z</option>
    </select>
  </div>

  {#each piles as p (p.type)}
    <section class="pile" aria-labelledby={`pile-${p.type}`}>
      <header>
        <!-- A little heap of the first few, lying on top of each other. -->
        <div class="heap" aria-hidden="true">
          {#each p.list.slice(0, 4).reverse() as i, k (i.id)}
            <span style:--k={k} style:--n={Math.min(4, p.list.length)}><MediaObject of={i} type={i.type} title={i.title} cover={i.cover} seed={i.id} /></span>
          {/each}
        </div>
        <h2 id={`pile-${p.type}`}><span aria-hidden="true">{TYPE_ICONS[p.type]}</span> {TYPE_LABELS[p.type]} <span class="count">{p.list.length}</span></h2>
      </header>
      <ul class="cards">
        {#each p.list as i (i.id)}
          <li>
            <a class="open" href={routeHash.item(i.id)} onclick={(e) => { e.preventDefault(); onopen(i); }}>
              <span class="cover"><MediaObject of={i} type={i.type} title={i.title} cover={i.cover} seed={i.id} /></span>
              <span class="t">{i.title}</span>
              {#if i.creator}<span class="c">{i.creator}</span>{/if}
            </a>
            <QuickStatus item={i} compact onchanged={() => onchanged()} />
          </li>
        {/each}
      </ul>
    </section>
  {/each}
{/if}

<style>
  .intro,
  .empty {
    color: var(--text-muted);
  }

  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    margin-bottom: var(--space-4);
  }

  .bar label {
    font-size: var(--text-sm);
    font-weight: 600;
  }

  select {
    min-height: var(--target);
  }

  .pile {
    margin-bottom: var(--space-6);
  }

  header {
    display: flex;
    align-items: center;
    gap: var(--space-4);
    margin-bottom: var(--space-3);
  }

  .heap {
    position: relative;
    flex: none;
    width: 6.5rem;
    height: 5rem;
  }

  .heap span {
    position: absolute;
    left: 50%;
    bottom: calc(var(--k) * 0.7rem - 0.6rem);
    width: 2.9rem;
    transform: translateX(calc(-50% + (var(--k) - 1.5) * 0.3rem)) rotate(calc(90deg + (var(--k) * 6deg) - 9deg));
    transform-origin: center;
    filter: drop-shadow(0 1px 1px rgb(0 0 0 / 0.25));
  }

  h2 {
    margin: 0;
    font-size: var(--text-lg);
  }

  .count {
    color: var(--text-muted);
    font-weight: 400;
  }

  .cards {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(9.5rem, 1fr));
    gap: var(--space-4);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .cards li {
    display: flex;
    flex-direction: column;
  }

  .open {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    color: var(--text);
    text-decoration: none;
  }

  .cover {
    display: block;
    width: 78%;
    margin: 0 auto var(--space-2);
  }

  .t {
    font-weight: 700;
    line-height: 1.25;
  }

  .open:hover .t {
    text-decoration: underline;
  }

  .c {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .cards :global(.quick) {
    margin: var(--space-2) 0 0;
  }
</style>
