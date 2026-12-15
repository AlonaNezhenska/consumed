<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { allGroups, applySync, putGroups } from './db';
  import { mergeGroups, type Group } from './groups';
  import { takeShared, type Shared } from './shared';
  import type { Item } from './model';
  import {
    clearSavedSyncHandle,
    getSavedSyncHandle,
    isFileSystemSyncSupported,
    loadSyncPrefs,
    pickExistingSyncFile,
    pickNewSyncFile,
    saveSyncPrefs,
    syncWithHandle,
    type SyncFileHandleLike,
  } from './fileSync';
  import { MAX_IMPORT_BYTES } from './portability';
  import { describeSync, mergeLibraries, parseSyncFile, realias, toSyncFile, type SyncMergeResult } from './sync';
  import { showToast } from './toasts.svelte';

  interface Props {
    /** Everything in storage, including Recently deleted (so deletes sync). */
    all: Item[];
    onsynced: () => void;
  }
  let { all, onsynced }: Props = $props();

  const supported = isFileSystemSyncSupported();
  let handle = $state<SyncFileHandleLike | null>(null);
  let prefs = $state(loadSyncPrefs());
  let syncing = $state(false);
  let error = $state('');

  // Manual file-merge fallback (works in every browser, including Safari and Firefox).
  let fileInput = $state<HTMLInputElement>();
  let manualPreview = $state.raw<SyncMergeResult | null>(null);
  /** Collections, your own genres and universe names from that file. */
  let manualExtras: { groups: Group[]; shared?: Shared | undefined } = { groups: [] };
  let manualBox = $state<HTMLElement>();

  onMount(async () => {
    if (supported) {
      handle = await getSavedSyncHandle();
    }
  });

  const lastSyncedText = $derived(
    prefs.lastSyncedAt
      ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(prefs.lastSyncedAt)
      : 'never',
  );

  async function runHandleSync(target: SyncFileHandleLike) {
    if (syncing) return;
    syncing = true;
    error = '';
    try {
      const outcome = await syncWithHandle(target, all, { promptPermission: true });
      if (!outcome.ok) {
        error = outcome.message;
        return;
      }
      prefs = loadSyncPrefs();
      if (outcome.result.toSave.length > 0) onsynced();
      showToast(`Synced: ${describeSync(outcome.result)}`);
    } catch {
      error = "Couldn't finish syncing. Nothing was lost.";
    } finally {
      syncing = false;
    }
  }

  async function connectNew() {
    error = '';
    try {
      const picked = await pickNewSyncFile();
      handle = picked;
      prefs = loadSyncPrefs();
      await runHandleSync(picked);
    } catch (e) {
      if ((e as { name?: string })?.name === 'AbortError') return;
      error = "Couldn't create a sync file.";
    }
  }

  async function connectExisting() {
    error = '';
    try {
      const picked = await pickExistingSyncFile();
      handle = picked;
      prefs = loadSyncPrefs();
      await runHandleSync(picked);
    } catch (e) {
      if ((e as { name?: string })?.name === 'AbortError') return;
      error = "Couldn't open that sync file.";
    }
  }

  function toggleAutoSync() {
    saveSyncPrefs({ ...prefs, autoSync: prefs.autoSync });
  }

  async function disconnect() {
    await clearSavedSyncHandle();
    handle = null;
    prefs = loadSyncPrefs();
    error = '';
    showToast('Disconnected sync file');
  }

  async function onManualFile() {
    error = '';
    manualPreview = null;
    const file = fileInput?.files?.[0];
    if (fileInput) fileInput.value = '';
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) {
      error = 'That sync file is too big (100 MB at most).';
      return;
    }
    const parsed = parseSyncFile(await file.text());
    if (!parsed.ok) {
      error = parsed.message;
      return;
    }
    manualPreview = mergeLibraries(all, parsed.items, parsed.invalid);
    manualExtras = { groups: realias(parsed.groups, manualPreview.aliases), shared: parsed.shared };
    await tick();
    manualBox?.focus();
  }

  function downloadSyncFile(content: string) {
    const url = URL.createObjectURL(new Blob([content], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'consumed-sync.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function confirmManualMerge(alsoDownload: boolean) {
    if (!manualPreview || syncing) return;
    syncing = true;
    error = '';
    try {
      if (manualPreview.toSave.length > 0) {
        await applySync(manualPreview.toSave);
      }
      await putGroups(mergeGroups(await allGroups(), manualExtras.groups).toSave);
      takeShared(manualExtras.shared);
      if (alsoDownload) {
        downloadSyncFile(JSON.stringify(await toSyncFile(manualPreview.merged, new Date(), await allGroups())));
      }
      const summary = describeSync(manualPreview);
      manualPreview = null;
      const syncedAt = Date.now();
      prefs = { ...prefs, lastSyncedAt: syncedAt };
      saveSyncPrefs(prefs);
      onsynced();
      showToast(`Synced: ${summary}`);
    } catch {
      error = "Couldn't merge that file. Nothing was changed.";
    } finally {
      syncing = false;
    }
  }
</script>

<section aria-labelledby="s-sync">
  <h2 id="s-sync">Sync across devices</h2>

  <div class="card">
    <p class="note">
      Keep your library in sync using a file in your own OneDrive, iCloud Drive, Dropbox or Google Drive folder. No account and no server.
    </p>

    {#if supported}
      {#if handle}
        <p class="status">
          Connected to <strong>{handle.name}</strong>. Last synced: {lastSyncedText}.
        </p>
        <div class="row">
          <button type="button" class="primary" onclick={() => handle && runHandleSync(handle)} disabled={syncing}>
            {syncing ? 'Syncing…' : 'Sync now'}
          </button>
          <button type="button" class="secondary" onclick={disconnect} disabled={syncing}>Disconnect</button>
        </div>
        <label class="switch">
          <input type="checkbox" bind:checked={prefs.autoSync} onchange={toggleAutoSync} />
          Auto-sync when I make changes
        </label>
      {:else}
        <div class="row">
          <button type="button" class="primary" onclick={connectNew} disabled={syncing}>Create sync file…</button>
          <button type="button" class="secondary" onclick={connectExisting} disabled={syncing}>Open existing sync file…</button>
        </div>
        <p class="note">
          Save <code>consumed-sync.json</code> in a folder synced to your other devices, then open the same file there.
        </p>
      {/if}
    {:else}
      <p class="note">
        This browser doesn't support direct file access. You can still sync by choosing a <code>consumed-sync.json</code> file from iCloud Drive or OneDrive, merging it, and saving the updated file back.
      </p>
      <label class="secondary file">
        Sync with a file…
        <input type="file" accept=".json,application/json" bind:this={fileInput} onchange={onManualFile} class="visually-hidden" />
      </label>
      {#if prefs.lastSyncedAt}
        <p class="note">Last synced: {lastSyncedText}.</p>
      {/if}
    {/if}

    {#if error}
      <p class="error" role="alert">{error}</p>
    {/if}

    {#if manualPreview}
      <div class="preview" tabindex="-1" bind:this={manualBox} role="region" aria-labelledby="sync-preview-title">
        <p id="sync-preview-title"><strong>{describeSync(manualPreview)}.</strong></p>
        <div class="row">
          <button type="button" class="primary" onclick={() => confirmManualMerge(true)} disabled={syncing}>
            Merge and save sync file
          </button>
          <button type="button" class="secondary" onclick={() => confirmManualMerge(false)} disabled={syncing}>
            Merge only
          </button>
          <button type="button" class="secondary" onclick={() => (manualPreview = null)} disabled={syncing}>
            Cancel
          </button>
        </div>
      </div>
    {/if}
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
    padding: var(--space-4);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
  }

  .status {
    margin: var(--space-3) 0 0;
    font-size: var(--text-sm);
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin: var(--space-3) 0;
  }

  .note {
    margin: var(--space-1) 0 0;
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .error {
    margin: var(--space-2) 0 0;
    color: var(--danger);
    font-weight: 600;
    font-size: var(--text-sm);
  }

  button,
  .file {
    display: inline-flex;
    align-items: center;
    min-height: var(--target);
    padding: 0 var(--space-4);
    border-radius: var(--radius-pill);
    font-weight: 700;
    cursor: pointer;
  }

  button:disabled {
    opacity: 0.6;
    cursor: default;
  }

  .primary {
    border: 0;
    background: var(--accent);
    color: var(--accent-text);
  }

  .secondary {
    border: 1px solid var(--border);
    background: var(--bg);
    color: var(--accent);
  }

  .file {
    margin-top: var(--space-3);
  }

  .file:has(input:focus-visible) {
    outline: 3px solid var(--focus);
    outline-offset: 2px;
  }

  .switch {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--target);
    font-size: var(--text-sm);
    cursor: pointer;
  }

  .switch input {
    width: 1.25rem;
    height: 1.25rem;
    margin: 0;
    accent-color: var(--accent);
  }

  .preview {
    margin-top: var(--space-3);
    padding: var(--space-3);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
  }

  .preview p {
    margin: 0;
  }
</style>
