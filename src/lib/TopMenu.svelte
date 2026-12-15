<script lang="ts">
  import { tick } from 'svelte';
  import { account, cloudStatus } from './cloud/account.svelte';
  import { navigate, routeHash } from './router.svelte';

  /** One button, the same on every main page: your year, settings, and how sync is doing. */
  let open = $state(false);
  let button: HTMLButtonElement;
  let menu = $state<HTMLElement>();
  let root: HTMLElement;

  const sync = $derived(
    !account.email ? '' : cloudStatus.state === 'syncing' ? 'Syncing…' : cloudStatus.state === 'error' ? 'Last sync had a problem' : cloudStatus.state === 'ok' ? 'Everything is synced' : 'Signed in',
  );

  async function toggle() {
    open = !open;
    if (!open) return;
    await tick();
    menu?.querySelector<HTMLElement>('a')?.focus();
  }

  function go(e: MouseEvent, href: string) {
    e.preventDefault();
    open = false;
    navigate(href);
  }

  function onkeydown(e: KeyboardEvent) {
    if (!open) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      open = false;
      button.focus();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const links = [...(menu?.querySelectorAll<HTMLElement>('a') ?? [])];
      const i = links.indexOf(document.activeElement as HTMLElement);
      e.preventDefault();
      links[(i + (e.key === 'ArrowDown' ? 1 : links.length - 1)) % links.length]?.focus();
    }
  }
</script>

<svelte:window onpointerdown={(e) => { if (open && !root.contains(e.target as Node)) open = false; }} />

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="top-menu" bind:this={root} {onkeydown} onfocusout={(e) => { if (open && e.relatedTarget && !root.contains(e.relatedTarget as Node)) open = false; }}>
  <button type="button" bind:this={button} aria-expanded={open} aria-controls="top-menu-list" aria-label={account.email ? `Menu, signed in. ${sync}` : 'Menu'} onclick={toggle}>
    {#if account.email}
      <span class="who" data-state={cloudStatus.state} aria-hidden="true" data-testid="account-badge">{account.email.charAt(0).toUpperCase()}</span>
    {:else}
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="5.5" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="12" cy="18.5" r="1.6" /></svg>
    {/if}
  </button>
  {#if open}
    <div class="list" id="top-menu-list" bind:this={menu}>
      {#if account.email}<p><strong>{account.email}</strong><br />{sync}</p>{/if}
      <a href={routeHash.year} onclick={(e) => go(e, routeHash.year)}>Your year</a>
      <a href={routeHash.settings} onclick={(e) => go(e, routeHash.settings)}>Settings</a>
    </div>
  {/if}
</div>

<style>
  .top-menu {
    position: relative;
    flex: none;
    margin-right: calc(-1 * var(--space-2));
  }

  button {
    display: grid;
    place-items: center;
    width: var(--target);
    height: var(--target);
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: none;
    color: var(--text);
    cursor: pointer;
  }

  button:hover,
  button[aria-expanded='true'] {
    background: var(--surface-2);
  }

  svg {
    width: 1.5rem;
    height: 1.5rem;
    fill: currentColor;
  }

  .who {
    display: grid;
    place-items: center;
    width: 2rem;
    height: 2rem;
    border-radius: 50%;
    background: var(--accent);
    color: var(--accent-text);
    font-size: var(--text-sm);
    font-weight: 800;
  }

  /* A ring shows the sync: pulsing while it runs, red if it failed. */
  .who[data-state='syncing'] {
    box-shadow: 0 0 0 2px var(--bg), 0 0 0 4px var(--accent);
    animation: pulse 1.2s ease-in-out infinite;
  }

  .who[data-state='error'] {
    box-shadow: 0 0 0 2px var(--bg), 0 0 0 4px var(--danger);
  }

  @keyframes pulse {
    50% { opacity: 0.6; }
  }

  .list {
    position: absolute;
    top: calc(100% + var(--space-1));
    right: 0;
    z-index: 30;
    width: max-content;
    min-width: 12rem;
    max-width: calc(100vw - 2 * var(--space-4));
    padding: var(--space-2);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
    box-shadow: var(--shadow);
  }

  p {
    margin: 0 0 var(--space-1);
    padding: var(--space-2) var(--space-3);
    border-bottom: 1px solid var(--border);
    color: var(--text-muted);
    font-size: var(--text-sm);
    overflow-wrap: anywhere;
  }

  p strong {
    color: var(--text);
  }

  a {
    display: flex;
    align-items: center;
    min-height: var(--target);
    padding: 0 var(--space-3);
    border-radius: var(--radius-sm);
    color: var(--text);
    font-weight: 600;
    text-decoration: none;
  }

  a:hover {
    background: var(--surface-2);
  }
</style>
