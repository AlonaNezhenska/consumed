<script lang="ts">
  import { cloudStatus } from './cloud/account.svelte';
  import { dailyBackup, listBackups, openBackup, planRestore, restoreBackup, type RestorePlan, type Snapshot } from './cloud/backups';
  import { listDeleted, listItems } from './db';

  /** The dated copies kept online, and going back to one. */
  let { onrestored }: { onrestored: () => void } = $props();

  let days = $state<string[] | null>(null);
  let loaded = $state(false);
  let day = $state('');
  let busy = $state(false);
  let message = $state('');
  let everything = $state(false);
  let found = $state.raw<{ day: string; snap: Snapshot; plan: RestorePlan } | null>(null);

  async function load() {
    days = await listBackups();
    loaded = true;
    if (!days?.includes(day)) day = days?.[0] ?? '';
  }
  // Again after every sync, which is when a new copy is made.
  $effect(() => {
    void cloudStatus.at;
    void load();
  });

  const nice = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { dateStyle: 'medium' });
  const things = (n: number) => `${n} ${n === 1 ? 'thing' : 'things'}`;

  async function saveNow() {
    busy = true;
    message = 'Saving a backup…';
    const r = await dailyBackup(true);
    message = r.ok ? 'Today’s backup is saved.' : r.message;
    if (r.ok) cloudStatus.backupProblem = '';
    await load();
    busy = false;
  }

  async function look() {
    busy = true;
    message = 'Opening the backup…';
    everything = false;
    const snap = await openBackup(day);
    found = snap && { day, snap, plan: planRestore(snap, [...(await listItems()), ...(await listDeleted())]) };
    message = snap ? '' : 'That backup couldn’t be opened. Check your connection and try again.';
    busy = false;
  }

  async function bringBack() {
    if (!found) return;
    busy = true;
    message = 'Bringing things back…';
    try {
      const n = await restoreBackup(found.snap, everything);
      found = null;
      message = `Brought back ${things(n)}.`;
      onrestored();
    } catch {
      message = 'Couldn’t bring everything back. What you have now is still here; try again.';
    }
    busy = false;
  }
</script>

<div class="backups">
  <h3>Backups by date</h3>
  <p class="note">A copy of everything is kept online for each of the last 14 days you used the app, and the first of every month. If something gets deleted or changed by mistake, go back to one.</p>
  {#if cloudStatus.backupProblem}<p class="warn" role="alert">{cloudStatus.backupProblem}</p>{/if}
  {#if !loaded}
    <p class="note">Checking…</p>
  {:else if days === null}
    <p class="note">Couldn’t check the backups. Check your connection.</p>
  {:else if days.length === 0}
    <p class="note">No backups yet. The first is made at your next sync.</p>
  {:else}
    <div class="row">
      <label for="backup-day">Backup from</label>
      <select id="backup-day" bind:value={day} onchange={() => (found = null)}>
        {#each days as d (d)}<option value={d}>{nice(d)}</option>{/each}
      </select>
      <button type="button" disabled={busy} onclick={look}>Look inside</button>
    </div>
  {/if}
  {#if found}
    <div class="found">
      <p>
        <strong>{nice(found.day)}: {things(found.snap.items.filter((i) => i.deletedAt === undefined).length)}.</strong>
        {found.plan.missing.length ? `${things(found.plan.missing.length)} in it ${found.plan.missing.length === 1 ? 'is' : 'are'} missing from your library now.` : 'Nothing in it is missing from your library.'}
      </p>
      {#if found.plan.missing.length}
        <details>
          <summary>See what’s missing</summary>
          <ul>{#each found.plan.missing.slice(0, 300) as i (i.id)}<li>{i.title}</li>{/each}</ul>
        </details>
      {/if}
      <label class="check"><input type="checkbox" bind:checked={everything} /> Also undo later changes: {things(found.plan.changed.length)}, collections and shelf decorations go back to how they were</label>
      <p class="note">Things you’ve added since stay.</p>
      <div class="row">
        <button type="button" class="primary" disabled={busy || (!found.plan.missing.length && !everything)} onclick={bringBack}>Bring back</button>
        <button type="button" onclick={() => (found = null)}>Cancel</button>
      </div>
    </div>
  {/if}
  <button type="button" disabled={busy} onclick={saveNow}>Save a backup now</button>
  <p class="note" role="status">{message}</p>
</div>

<style>
  .backups {
    margin-top: var(--space-4);
    padding-top: var(--space-3);
    border-top: 1px solid var(--border);
  }

  h3 {
    margin: 0;
    font-family: var(--font-body);
    font-size: var(--text-md);
  }

  .note {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .note:empty {
    display: none;
  }

  .warn {
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-sm);
    background: var(--surface-2, rgba(179, 38, 30, 0.08));
    font-size: var(--text-sm);
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
    margin: var(--space-2) 0;
  }

  .found {
    margin: var(--space-3) 0;
    padding: var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
  }

  .found p {
    margin: 0 0 var(--space-2);
  }

  ul {
    max-height: 14rem;
    overflow: auto;
  }

  summary,
  .check {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    min-height: var(--target);
    cursor: pointer;
  }

  select,
  button {
    min-height: var(--target);
    padding: 0 var(--space-4);
    border: 1px solid var(--border);
    border-radius: var(--radius-pill);
    background: var(--surface);
    color: var(--text);
    font-weight: 700;
  }

  button {
    cursor: pointer;
  }

  button:disabled {
    opacity: 0.6;
    cursor: default;
  }

  .primary {
    border-color: transparent;
    background: var(--accent);
    color: var(--accent-text);
  }
</style>
