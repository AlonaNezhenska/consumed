<script lang="ts">
  import { goMain, routeHash, router } from './router.svelte';

  /** The five main places, always in the same spot at the bottom of the screen. */
  let { onadd, hidden = false }: { onadd: () => void; hidden?: boolean } = $props();

  const LEFT = [
    { id: 'home', label: 'Home', href: routeHash.home(), path: 'M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1z' },
    { id: 'library', label: 'Library', href: routeHash.list, path: 'M4 6h16M4 12h16M4 18h10' },
  ] as const;
  const RIGHT = [
    { id: 'shelf', label: 'Shelf', href: routeHash.shelf, path: 'M3 20h18M6 20V5h3.5v15M9.5 20V8H13v12M14.5 8.5l3-.8L20.5 20' },
    { id: 'notebook', label: 'Notebook', href: routeHash.notebooks, path: 'M6 4h11a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H6zM6 4v16M3.8 8H6M3.8 12H6M3.8 16H6M10 9h4.5' },
  ] as const;

  const here = $derived.by(() => {
    const n = router.route.name;
    if (n === 'home' || n === 'shelf') return n;
    if (n === 'list' || n === 'pile' || n === 'collections' || n === 'universes' || n === 'deleted') return 'library';
    return n === 'notebooks' ? 'notebook' : '';
  });
</script>

{#snippet place(p: (typeof LEFT)[number] | (typeof RIGHT)[number])}
  <a href={p.href} aria-current={here === p.id ? 'page' : undefined} onclick={(e) => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); goMain(p.href); }}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d={p.path} /></svg>
    <span>{p.label}</span>
  </a>
{/snippet}

<nav class="main-bar" class:hidden aria-label="Main">
  <div class="in">
    {#each LEFT as p (p.id)}{@render place(p)}{/each}
    <button type="button" class="add" onclick={onadd} aria-keyshortcuts="N" aria-label="Add">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
    </button>
    {#each RIGHT as p (p.id)}{@render place(p)}{/each}
  </div>
</nav>

<style>
  .main-bar {
    position: fixed;
    inset: auto 0 0;
    z-index: 20;
    height: var(--bar-h);
    padding: 0 env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
    border-top: 1px solid var(--border);
    background: var(--bg);
  }

  /* The filter ball takes this spot while it's open. */
  .main-bar.hidden {
    visibility: hidden;
  }

  .in {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    align-items: center;
    max-width: 34rem;
    height: 100%;
    margin: 0 auto;
  }

  a {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    min-height: var(--target);
    border-radius: var(--radius-md);
    color: var(--text-muted);
    font-size: 0.75rem;
    font-weight: 600;
    text-decoration: none;
  }

  a span {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  a[aria-current='page'] {
    color: var(--accent);
    font-weight: 800;
  }

  svg {
    width: 1.5rem;
    height: 1.5rem;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  a[aria-current='page'] svg {
    stroke-width: 2.4;
  }

  .add {
    justify-self: center;
    display: grid;
    place-items: center;
    width: 3.25rem;
    height: 3.25rem;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: var(--accent);
    color: var(--accent-text);
    box-shadow: var(--shadow);
    cursor: pointer;
  }

  .add svg {
    stroke-width: 2.6;
  }

  @media (hover: hover) {
    a:hover {
      background: var(--surface-2);
    }
  }
</style>
