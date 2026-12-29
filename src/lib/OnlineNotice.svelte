<script lang="ts">
  import { account, accountsAvailable, cloudStatus } from './cloud/account.svelte';
  import { lastCloudSync } from './cloud/cloudSync';
  import { addressCanChange, safetyOf, snooze, snoozedUntil } from './cloud/safety';

  /** Says when the library isn't saved online, on every main page, so it's never a surprise. */
  interface Props {
    count: number | null;
    onsignin: () => void;
    onretry: () => void;
  }
  let { count, onsignin, onretry }: Props = $props();

  let until = $state(snoozedUntil());
  let online = $state(navigator.onLine);
  /** Kept while a retry runs, so the message doesn't blink. */
  let failed = $state(false);
  $effect(() => {
    if (cloudStatus.state === 'error') failed = true;
    else if (cloudStatus.state === 'ok') failed = false;
  });
  const safety = $derived(safetyOf({ available: accountsAvailable, ready: account.ready, signedIn: !!account.userId, count, failing: failed && online, snoozedUntil: until }));
  const last = $derived.by(() => {
    void cloudStatus.at;
    const at = lastCloudSync();
    return at ? new Date(at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : null;
  });
  const host = location.hostname;
</script>

<svelte:window ononline={() => (online = true)} onoffline={() => (online = false)} />

{#if safety}
  <aside class="online-notice" class:urgent={safety === 'failing'} aria-label="Saved online">
    {#if safety === 'empty'}
      <p><strong>Had books here before?</strong> Each web address keeps its own library. Sign in to bring back the one saved online.</p>
      <div><button type="button" class="main" onclick={onsignin}>Sign in</button></div>
    {:else if safety === 'only-here'}
      <p>
        <strong>Not saved online.</strong> Your library is only in this browser, at this address.
        {#if addressCanChange(host)}This address ({host}) can change with your Wi-Fi, and then your library won’t show.{/if}
      </p>
      <div>
        <button type="button" class="main" onclick={onsignin}>Sign in to save it</button>
        <button type="button" onclick={() => (until = snooze())}>Not now</button>
      </div>
    {:else}
      <p><strong>Not saved online.</strong> {cloudStatus.problem || 'Sync had a problem.'} {last ? `Last saved ${last}.` : 'It hasn’t been saved from here yet.'}</p>
      <div>
        <button type="button" class="main" disabled={cloudStatus.state === 'syncing'} onclick={onretry}>{cloudStatus.state === 'syncing' ? 'Trying…' : 'Try again'}</button>
      </div>
    {/if}
  </aside>
{/if}

<style>
  .online-notice {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-4);
    align-items: center;
    justify-content: space-between;
    max-width: 48rem;
    margin: var(--space-3) auto;
    padding: var(--space-3) var(--space-4);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
    font-size: var(--text-sm);
  }

  .urgent {
    border-color: var(--danger);
  }

  p {
    flex: 1 1 16rem;
    margin: 0;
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
