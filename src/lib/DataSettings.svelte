<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { allGroups, fillEmpty, importItems, listGroups, putGroups } from './db';
  import type { Group } from './groups';
  import type { Item } from './model';
  import {
    MAX_IMPORT_BYTES, describePreview, exportFileName, previewImport, toCSV, toExportWithCovers,
    type Fill, type ImportItem,
  } from './portability';
  import { loadBackupPrefs, saveBackupPrefs } from './backup';
  import { mergeShared, readShared, takeShared, type Shared } from './shared';
  import { showToast } from './toasts.svelte';

  interface Props {
    /** Everything in storage, including Recently deleted (for duplicate checks). */
    all: Item[];
    onimported: () => void;
  }
  let { all, onimported }: Props = $props();

  const active = $derived(all.filter((i) => i.deletedAt === undefined));

  let fileInput: HTMLInputElement;
  let preview = $state.raw<{ fresh: ImportItem[]; duplicates: number; invalid: number; groups: Group[]; fills: Fill[]; shared?: Shared } | null>(null);
  let importError = $state('');
  let importing = $state(false);
  let previewBox = $state<HTMLElement>();

  let reminderOn = $state(!loadBackupPrefs().off);
  let lastBackup = $state(loadBackupPrefs().lastBackup);

  // Persistent storage: browsers may clear site data under storage pressure
  // unless the site is marked persistent.
  let persisted = $state<boolean | null>(null);
  const canPersist = typeof navigator !== 'undefined' && !!navigator.storage?.persist;
  onMount(async () => {
    persisted = canPersist ? await navigator.storage.persisted() : null;
  });

  async function askPersist() {
    persisted = await navigator.storage.persist();
    showToast(persisted ? 'Your browser will keep your library' : "Your browser said no. Regular exports keep you safe");
  }

  function download(content: string, type: string, name: string) {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function markBackedUp() {
    const prefs = loadBackupPrefs();
    lastBackup = Date.now();
    saveBackupPrefs({ ...prefs, lastBackup, snoozedUntil: undefined });
  }

  async function exportJSON() {
    download(JSON.stringify(await toExportWithCovers(all, new Date(), await listGroups())), 'application/json', exportFileName('json'));
    markBackedUp();
    showToast(`Exported ${active.length} ${active.length === 1 ? 'item' : 'items'}`);
  }

  function exportCSV() {
    download(toCSV(all), 'text/csv;charset=utf-8', exportFileName('csv'));
    showToast('Exported a spreadsheet');
  }

  async function onFile() {
    importError = '';
    preview = null;
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    // Check the size before reading anything into memory.
    if (file.size > MAX_IMPORT_BYTES) {
      importError = 'That file is too big to import (100 MB at most).';
      return;
    }
    const result = previewImport(await file.text(), all);
    if (!result.ok) {
      importError = result.message;
      return;
    }
    preview = result;
    await tick();
    previewBox?.focus();
  }

  async function confirmImport() {
    if (!preview || importing) return;
    importing = true;
    try {
      const n = await importItems(preview.fresh);
      const filled = await fillEmpty(preview.fills);
      // Groups from the file that aren't here yet; existing ones are left as they are.
      const have = new Set((await allGroups()).map((g) => g.id));
      await putGroups(preview.groups.filter((g) => !have.has(g.id) && !g.deletedAt));
      // Your own genres and universe names: added, and what's set here stays.
      if (preview.shared) takeShared({ ...mergeShared(readShared(), { ...preview.shared, at: 0 }), at: Date.now() });
      preview = null;
      onimported();
      showToast(`Imported ${n} ${n === 1 ? 'item' : 'items'}${filled ? `, filled in details on ${filled}` : ''}`);
    } catch {
      importError = "Couldn't import. Nothing was changed.";
    } finally {
      importing = false;
    }
  }

  function toggleReminder() {
    const prefs = loadBackupPrefs();
    saveBackupPrefs({ ...prefs, off: !reminderOn });
  }

  const lastBackupText = $derived(
    lastBackup ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(lastBackup) : 'never',
  );
</script>

<section aria-labelledby="s-data">
  <h2 id="s-data">Your data</h2>

  <div class="card">
    <h3>Export</h3>
    <p class="note">Save a copy of your library. Last backup: {lastBackupText}.</p>
    <div class="row">
      <button type="button" class="primary" onclick={exportJSON} disabled={active.length === 0}>Back up (JSON)</button>
      <button type="button" class="secondary" onclick={exportCSV} disabled={active.length === 0}>Spreadsheet (CSV)</button>
    </div>
    <p class="note">JSON is a full backup, with covers, notes and quotes, and can be imported again. CSV opens in Excel, Numbers or Sheets (no covers or notes).</p>
    <label class="switch">
      <input type="checkbox" bind:checked={reminderOn} onchange={toggleReminder} />
      Remind me to back up once a month
    </label>
  </div>

  <div class="card">
    <h3>Import</h3>
    <p class="note">Add items from a consumed backup. You'll see what will change before anything is saved.</p>
    <label class="secondary file">
      Choose a backup file…
      <input type="file" accept=".json,application/json" bind:this={fileInput} onchange={onFile} class="visually-hidden" />
    </label>
    {#if importError}<p class="error" role="alert">{importError}</p>{/if}
    {#if preview}
      <div class="preview" tabindex="-1" bind:this={previewBox} role="region" aria-labelledby="preview-title">
        <p id="preview-title"><strong>{describePreview(preview)}.</strong></p>
        {#if preview.fresh.length > 0 || preview.fills.length > 0}
          <div class="row">
            <button type="button" class="primary" onclick={confirmImport} disabled={importing}>
              {#if preview.fresh.length}Import {preview.fresh.length} {preview.fresh.length === 1 ? 'item' : 'items'}{preview.fills.length ? ` and fill in ${preview.fills.length}` : ''}{:else}Fill in details on {preview.fills.length}{/if}
            </button>
            <button type="button" class="secondary" onclick={() => (preview = null)}>Cancel</button>
          </div>
        {:else}
          <p class="note">Nothing new to add.</p>
          <button type="button" class="secondary" onclick={() => (preview = null)}>OK</button>
        {/if}
      </div>
    {/if}
  </div>

  {#if canPersist}
    <div class="card">
      <h3>Keep it safe</h3>
      {#if persisted}
        <p class="note">✓ Your browser will keep your library even when the device is low on space.</p>
      {:else}
        <p class="note">
          When a device runs low on space, browsers can clear saved site data. You can ask your browser to keep
          consumed's data. It may ask you to allow this.
        </p>
        <button type="button" class="secondary" onclick={askPersist}>Ask the browser to keep my data</button>
      {/if}
    </div>
  {/if}
</section>

<style>
  section {
    margin-bottom: var(--space-6);
  }

  h2 {
    margin-bottom: var(--space-3);
    font-size: var(--text-lg);
  }

  h3 {
    font-family: var(--font-body);
    font-size: var(--text-md);
  }

  .card {
    margin-bottom: var(--space-3);
    padding: var(--space-4);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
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

  .preview {
    margin-top: var(--space-3);
    padding: var(--space-3);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
  }

  .preview p {
    margin: 0;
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
</style>
