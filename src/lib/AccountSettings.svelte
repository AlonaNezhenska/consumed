<script lang="ts">
  import { account, accountsAvailable, sendSignInLink, signOut, supabase } from './cloud/account.svelte';
  import { cloudSync, deleteOnlineCopy, lastCloudSync } from './cloud/cloudSync';
  import { describeSync } from './sync';

  /** Optional: sign in with an email link to keep an online copy in step across devices. */
  let { onsynced = () => {} }: { onsynced?: () => void } = $props();

  let email = $state('');
  let sent = $state('');
  let message = $state('');
  let busy = $state(false);
  let last = $state(lastCloudSync());
  let confirmDelete = $state(false);

  $effect(() => {
    if (accountsAvailable) void supabase().catch(() => {});
  });

  async function send(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    message = '';
    const r = await sendSignInLink(email);
    busy = false;
    if (r.ok) sent = email.trim();
    else message = r.message;
  }

  async function syncNow() {
    busy = true;
    message = 'Syncing…';
    const r = await cloudSync();
    busy = false;
    if (r.ok) {
      last = r.syncedAt;
      message = describeSync(r.result);
      onsynced();
    } else message = r.message;
  }

  async function out() {
    await signOut();
    message = 'Signed out. Everything stays on this device.';
  }

  async function removeOnline() {
    busy = true;
    const r = await deleteOnlineCopy();
    busy = false;
    confirmDelete = false;
    message = r.message;
    if (r.ok) last = null;
  }

  const when = (t: number) => new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
</script>

<section aria-labelledby="s-account">
  <h2 id="s-account">Account</h2>
  <div class="card">
    {#if !accountsAvailable}
      <p class="note">Accounts aren’t set up on this copy of the app. Everything works without one, and your library stays on this device.</p>
    {:else if !account.ready}
      <p class="note">Checking…</p>
    {:else if account.email}
      <p>Signed in as <strong>{account.email}</strong>.</p>
      <p class="note">Your library is kept in step with your other devices: when the app opens, after changes, and when you come back online.{#if last} Last synced {when(last)}.{/if}</p>
      <div class="row">
        <button type="button" class="primary" disabled={busy} onclick={syncNow}>Sync now</button>
        <button type="button" class="ghost" disabled={busy} onclick={out}>Sign out</button>
      </div>
      <details class="note">
        <summary>Delete the online copy</summary>
        <p>Removes everything stored online for this account. This device keeps its whole library; other signed-in devices keep theirs too, and would send it up again when they sync.</p>
        {#if confirmDelete}
          <p><strong>This can’t be undone.</strong></p>
          <div class="row">
            <button type="button" class="danger" disabled={busy} onclick={removeOnline}>Yes, delete it</button>
            <button type="button" class="ghost" onclick={() => (confirmDelete = false)}>Cancel</button>
          </div>
        {:else}
          <button type="button" class="ghost" onclick={() => (confirmDelete = true)}>Delete online copy…</button>
        {/if}
      </details>
    {:else if sent}
      <p>Check <strong>{sent}</strong> for a link to sign in. Open it on this device, in this browser.</p>
      <button type="button" class="ghost" onclick={() => (sent = '')}>Use a different email</button>
    {:else}
      {#if account.linkFailed}
        <p class="warn" role="alert">That sign-in link didn’t work. Links work once, for about an hour, and only in the browser where you asked for them. Ask for a new one here and open it in this browser.</p>
      {/if}
      <p class="note">Optional. Sign in to keep a private online copy and use the same library on your phone and computer. No password: we email you a link.</p>
      <form class="row" onsubmit={send}>
        <label class="visually-hidden" for="acct-email">Email</label>
        <input id="acct-email" type="email" autocomplete="email" bind:value={email} placeholder="you@example.com" required />
        <button type="submit" class="primary" disabled={busy}>Send sign-in link</button>
      </form>
      <p class="note">Only you can see your library. It’s stored with Supabase, and you can delete it any time.</p>
    {/if}
    <p class="note" role="status">{message}</p>
  </div>
</section>

<style>
  section {
    margin-bottom: var(--space-6);
  }

  h2 {
    margin-bottom: var(--space-3);
    font-size: var(--text-lg);
  }

  .card {
    padding: var(--space-3) var(--space-4);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
  }

  .note {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .warn {
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-sm);
    background: var(--surface-2, rgba(179, 38, 30, 0.08));
    font-size: var(--text-sm);
  }

  .note:empty {
    display: none;
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin: var(--space-2) 0;
  }

  input {
    flex: 1 1 14rem;
    min-height: var(--target);
    padding: 0 var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface);
    color: var(--text);
  }

  button {
    min-height: var(--target);
    padding: 0 var(--space-4);
    border-radius: var(--radius-pill);
    font-weight: 700;
    cursor: pointer;
  }

  .primary {
    border: 0;
    background: var(--accent);
    color: var(--accent-text);
  }

  .ghost {
    border: 1px solid var(--border);
    background: var(--surface);
    color: var(--text);
  }

  .danger {
    border: 0;
    background: var(--danger);
    color: var(--surface);
  }

  summary {
    display: flex;
    align-items: center;
    min-height: var(--target);
    cursor: pointer;
  }
</style>
