<script lang="ts">
  import { MIN_PASSWORD, account, accountsAvailable, choosePassword, sendSignInLink, signInWithCode, signInWithPassword, signOut, supabase } from './cloud/account.svelte';
  import OnlineBackups from './OnlineBackups.svelte';
  import { cloudSync, deleteOnlineCopy, lastCloudSync, onlineCount } from './cloud/cloudSync';
  import { cloudStatus } from './cloud/account.svelte';
  import { describeSync } from './sync';

  /** Optional: sign in to keep an online copy, and dated backups, in step across devices. */
  let { onsynced = () => {} }: { onsynced?: () => void } = $props();

  let email = $state('');
  let sent = $state('');
  let code = $state('');
  let password = $state('');
  let newPassword = $state('');
  let changing = $state(false);
  const inApp = typeof (window as { consumedReturnUrl?: unknown }).consumedReturnUrl === 'string';
  let message = $state('');
  let busy = $state(false);
  let last = $state(lastCloudSync());
  let confirmDelete = $state(false);
  let online = $state<number | null>(null);

  // Count what's stored online whenever a sync finishes.
  $effect(() => {
    void cloudStatus.at;
    if (account.userId) void onlineCount().then((n) => (online = n));
  });
  $effect(() => {
    if (cloudStatus.at) last = cloudStatus.at;
  });

  $effect(() => {
    if (accountsAvailable) void supabase().catch(() => {});
  });

  async function withPassword(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    message = 'Signing in…';
    const r = await signInWithPassword(email, password);
    busy = false;
    password = '';
    message = r.ok ? 'Signed in.' : r.message;
  }

  async function savePassword(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    const r = await choosePassword(newPassword);
    busy = false;
    if (r.ok) {
      newPassword = '';
      changing = false;
    }
    message = r.ok ? 'Password saved. Sign in with your email and this password on your phone or any computer.' : r.message;
  }

  async function send() {
    busy = true;
    message = '';
    const r = await sendSignInLink(email);
    busy = false;
    if (r.ok) sent = email.trim();
    else message = r.message;
  }

  async function useCode(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    message = '';
    const r = await signInWithCode(sent, code);
    busy = false;
    if (r.ok) { sent = ''; code = ''; }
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
      <div class="who" data-testid="account-card">
        <span class="avatar" aria-hidden="true">{account.email.charAt(0).toUpperCase()}</span>
        <dl>
          <dt>Signed in as</dt>
          <dd><strong>{account.email}</strong></dd>
          {#if account.createdAt}<dt>Account linked</dt><dd>{when(Date.parse(account.createdAt))}</dd>{/if}
          <dt>Account ID</dt>
          <dd><code title={account.userId ?? ''}>{account.userId?.slice(0, 8)}</code></dd>
          <dt>Stored online</dt>
          <dd>{online === null ? (cloudStatus.state === 'error' ? 'Couldn’t check' : '…') : `${online} ${online === 1 ? 'item' : 'items'}`}</dd>
        </dl>
      </div>
      {#if cloudStatus.state === 'error'}<p class="warn" role="alert"><strong>Not backed up.</strong> {cloudStatus.problem}</p>{/if}
      <p class="note">Your library is kept in step with your other devices: when the app opens, after changes, and when you come back online.{#if last} Last synced {when(last)}.{/if}</p>
      {#if !account.hasPassword || changing}
        <form class="choose" onsubmit={savePassword}>
          <label for="acct-new"><strong>{account.hasPassword ? 'New password' : 'Choose a password'}</strong></label>
          <p class="note">{account.hasPassword ? '' : 'With it you can sign in on your phone and anywhere else, without waiting for an email.'}</p>
          <input type="email" autocomplete="username" value={account.email} readonly hidden />
          <div class="row">
            <input id="acct-new" type="password" autocomplete="new-password" minlength={MIN_PASSWORD} maxlength="72" bind:value={newPassword} placeholder="At least {MIN_PASSWORD} characters" required />
            <button type="submit" class="primary" disabled={busy}>Save password</button>
          </div>
        </form>
      {/if}
      <div class="row">
        <button type="button" class="primary" disabled={busy} onclick={syncNow}>Sync now</button>
        <button type="button" class="ghost" disabled={busy} onclick={out}>Sign out</button>
        {#if account.hasPassword && !changing}<button type="button" class="ghost" onclick={() => (changing = true)}>Change password</button>{/if}
      </div>
      <OnlineBackups onrestored={onsynced} />
      <details class="note">
        <summary>Delete the online copy</summary>
        <p>Removes everything stored online for this account, the daily backups too. This device keeps its whole library; other signed-in devices keep theirs too, and would send it up again when they sync.</p>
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
      <p class="note">If the email has a code, you can type it here instead.</p>
      <form class="row" onsubmit={useCode}>
        <label class="visually-hidden" for="acct-code">Code from the email</label>
        <input id="acct-code" inputmode="numeric" autocomplete="one-time-code" maxlength="12" bind:value={code} placeholder="Code from the email" required />
        <button type="submit" class="primary" disabled={busy}>Sign in</button>
      </form>
      <button type="button" class="ghost" onclick={() => { sent = ''; code = ''; }}>Use a different email</button>
    {:else}
      {#if account.linkFailed}
        <p class="warn" role="alert">That sign-in link didn’t work. Links work once, for about an hour, and only in the browser where you asked for them. Ask for a new one here and open it in this browser.</p>
      {/if}
      <p class="note">Sign in to keep your library saved online and see it on all your devices.</p>
      <form class="signin" onsubmit={withPassword}>
        <label for="acct-email">Email</label>
        <input id="acct-email" type="email" autocomplete="username" bind:value={email} placeholder="you@example.com" required />
        <label for="acct-password">Password</label>
        <input id="acct-password" type="password" autocomplete="current-password" bind:value={password} required />
        <button type="submit" class="primary" disabled={busy}>Sign in</button>
      </form>
      {#if inApp}
        <!-- An emailed link opens in the phone's browser, which can't sign this app in. -->
        <p class="note">No password yet, or forgot it? On your computer, open consumed and go to Settings → Account. Choose a password there, then sign in with it here.</p>
      {:else}
      <p class="note">First time here, or forgot your password? Type your email and we’ll send a link that signs you in. Then choose a password.</p>
      <button type="button" class="ghost" disabled={busy} onclick={send}>Email me a sign-in link</button>
      {/if}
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

  .who {
    display: flex;
    gap: var(--space-3);
    align-items: flex-start;
    margin-bottom: var(--space-2);
  }

  .avatar {
    flex: none;
    display: grid;
    place-items: center;
    width: 2.75rem;
    height: 2.75rem;
    border-radius: 50%;
    background: var(--accent);
    color: var(--accent-text);
    font-size: 1.25rem;
    font-weight: 800;
  }

  dl {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: var(--space-1) var(--space-3);
    margin: 0;
    min-width: 0;
  }

  dt {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  dd {
    margin: 0;
    overflow-wrap: anywhere;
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

  .signin,
  .choose {
    display: grid;
    gap: var(--space-2);
    margin: var(--space-3) 0;
  }

  .signin input {
    width: 100%;
  }

  .choose p {
    margin: 0;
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
