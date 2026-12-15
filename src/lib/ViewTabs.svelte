<script lang="ts">
  import { navigate, routeHash } from './router.svelte';

  /** The Library's tabs: everything, what's waiting, what you put together, what's connected. */
  let { current, pile = 0 }: { current: 'list' | 'pile' | 'collections' | 'universes'; pile?: number } = $props();
  const TABS = [
    { id: 'list', label: 'All', href: routeHash.list },
    { id: 'pile', label: 'Pile', href: routeHash.pile },
    { id: 'collections', label: 'Collections', href: routeHash.collections },
    { id: 'universes', label: 'Universes', href: routeHash.universes },
  ] as const;
</script>

<nav class="tabs" aria-label="Library">
  {#each TABS as t (t.id)}
    <a
      href={t.href}
      aria-current={current === t.id ? 'page' : undefined}
      onclick={(e) => { e.preventDefault(); if (current !== t.id) navigate(t.href, { replace: true }); }}
    >{t.label}{#if t.id === 'pile' && pile}<span class="n" aria-label={`, ${pile} waiting`}>{pile}</span>{/if}</a>
  {/each}
</nav>

<style>
  .tabs {
    display: inline-flex;
    align-self: flex-start;
    flex-wrap: wrap;
    gap: var(--space-1);
    margin-bottom: var(--space-3);
    padding: 0.25rem;
    border-radius: var(--radius-lg, 1rem);
    background: var(--surface-2);
  }


  a {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    min-height: var(--target);
    padding: 0 var(--space-3);
    border-radius: var(--radius-pill);
    color: var(--text);
    font-weight: 600;
    text-decoration: none;
  }

  a[aria-current='page'] {
    background: var(--surface);
    box-shadow: 0 1px 3px rgb(0 0 0 / 0.15);
  }

  .n {
    min-width: 1.4rem;
    padding: 0 0.35rem;
    border-radius: var(--radius-pill);
    background: var(--accent);
    color: var(--accent-text);
    font-size: 0.75rem;
    text-align: center;
  }
  @media (max-width: 25rem) {
    a {
      padding: 0 var(--space-2);
      font-size: var(--text-sm);
    }
  }
</style>
