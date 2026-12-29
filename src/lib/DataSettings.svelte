<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { allGroups, fileAway, fillEmpty, importItems, listGroups, putGroups, replaceDetails, undoFileAway, undoReplace } from './db';
  import type { Group } from './groups';
  import { STATUS_LABELS, type Item, type ItemStatus } from './model';
  import { genreLabel } from './genres';
  import {
    MAX_IMPORT_BYTES, describePreview, exportFileName, previewImport, toCSV, toExportWithCovers,
    type Change, type ChangeKey, type Fill, type ImportItem, type Move,
  } from './portability';
  import { loadBackupPrefs, saveBackupPrefs } from './backup';
  import { mergeShared, readShared, takeShared, type Shared } from './shared';
  import { showToast } from './toasts.svelte';

  interface Props {
    /** Everything in storage, including Recently deleted (for duplicate checks). */
    all: Item[];
    onimported: () => void | Promise<void>;
  }
  let { all, onimported }: Props = $props();

  const active = $derived(all.filter((i) => i.deletedAt === undefined));

  let fileInput: HTMLInputElement;
  let preview = $state.raw<{ fresh: ImportItem[]; duplicates: number; invalid: number; groups: Group[]; fills: Fill[]; changes: Change[]; moves: Move[]; shared?: Shared } | null>(null);
  /** Which details to take from the file on things already here. None, until chosen. */
  let take = $state<string[]>([]);
  const LENGTH: readonly ChangeKey[] = ['pages', 'words', 'minutes', 'episodes'];
  const groupOf = (k: ChangeKey) => (LENGTH.includes(k) ? 'length' : k);
  const GROUP_LABELS: Record<string, string> = { genre: 'Genre', creator: 'Author or maker', status: 'Status', dateFinished: 'Date', rating: 'Rating', length: 'Length', note: 'Note' };
  const countItems = (list: readonly Change[]) => new Set(list.map((c) => c.id)).size;
  const choices = $derived(
    Object.keys(GROUP_LABELS)
      .map((group) => ({ group, n: countItems(preview?.changes.filter((c) => groupOf(c.key) === group) ?? []) }))
      .filter((c) => c.n > 0),
  );
  const taken = $derived(preview?.changes.filter((c) => take.includes(groupOf(c.key))) ?? []);
  // Collections: things of yours move only if chosen; new things go straight in.
  const movable = $derived(preview?.moves.filter((m) => !m.fresh) ?? []);
  const leaving = $derived(movable.filter((m) => !m.to));
  const joining = $derived(movable.filter((m) => m.to));
  const moving = $derived([...(take.includes('collection') ? joining : []), ...(take.includes('leave') ? leaving : [])]);
  const collectionCount = (list: readonly Move[]) => new Set(list.map((m) => m.to.toLowerCase())).size;
  const touched = $derived(new Set([...taken, ...moving].map((c) => c.id)).size);
  const lines = $derived([
    ...taken.map((c) => ({ key: c.id + c.key, title: c.title, from: shown(c, c.from), to: shown(c, c.to) })),
    ...moving.map((m) => ({ key: `${m.id}collection`, title: m.title, from: m.from ?? 'no collection', to: m.to || 'no collection' })),
  ]);
  const MAX_SHOWN = 1000;
  function shown(c: Change, v: string | number | undefined): string {
    if (v === undefined) return 'empty';
    if (c.key === 'genre') return genreLabel(String(v));
    if (c.key === 'status') return STATUS_LABELS[v as ItemStatus];
    return LENGTH.includes(c.key) ? `${v} ${c.key}` : String(v);
  }
  const things = (n: number) => `${n} ${n === 1 ? 'item' : 'items'}`;
  const buttonText = $derived.by(() => {
    if (!preview) return '';
    const parts = [
      ...(preview.fresh.length ? [`import ${things(preview.fresh.length)}`] : []),
      ...(touched ? [`update ${things(touched)}`] : []),
      ...(preview.fills.length ? [preview.fresh.length || touched ? `fill in ${preview.fills.length}` : `fill in details on ${preview.fills.length}`] : []),
    ];
    const text = parts.length > 2 ? `${parts[0]}, ${parts[1]} and ${parts[2]}` : parts.join(' and ');
    return text ? text[0]!.toUpperCase() + text.slice(1) : 'Update';
  });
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

  async function exportCSV() {
    download(toCSV(all, await listGroups()), 'text/csv;charset=utf-8', exportFileName('csv'));
    showToast('Exported a spreadsheet');
  }

  async function onFile() {
    importError = '';
    preview = null;
    take = [];
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    // Check the size before reading anything into memory.
    if (file.size > MAX_IMPORT_BYTES) {
      importError = 'That file is too big to import (100 MB at most).';
      return;
    }
    const result = previewImport(await file.text(), all, Date.now(), await listGroups());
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
    let saved = false;
    try {
      // Counted now: closing the preview below empties both lists.
      const updated = touched;
      const replaced = await replaceDetails(taken);
      saved = replaced.length > 0;
      const n = await importItems(preview.fresh);
      saved ||= n > 0;
      const filled = await fillEmpty(preview.fills);
      const filed = await fileAway([...preview.moves.filter((m) => m.fresh), ...moving]);
      // Groups from the file that aren't here yet; existing ones are left as they are.
      const have = new Set((await allGroups()).map((g) => g.id));
      await putGroups(preview.groups.filter((g) => !have.has(g.id) && !g.deletedAt));
      // Your own genres and universe names: added, and what's set here stays.
      if (preview.shared) {
        // What's set here stays: a file only adds what's missing, notebook looks included.
        const looks = Object.fromEntries(Object.entries(preview.shared.notebooks ?? {}).map(([id, n]) => [id, { ...n, at: 0 }]));
        takeShared({ ...mergeShared(readShared(), { ...preview.shared, notebooks: looks, at: 0 }), at: Date.now() });
      }
      preview = null;
      await onimported();
      const said = [...(n || !updated ? [`Imported ${things(n)}`] : []), ...(updated ? [`${n ? 'updated' : 'Updated'} ${things(updated)}`] : []), ...(filled ? [`filled in details on ${filled}`] : [])].join(', ');
      showToast(said, updated ? {
        label: 'Undo',
        run: async () => {
          await undoReplace(replaced);
          await undoFileAway(filed);
          await onimported();
          showToast(`Put ${things(updated)} back`);
        },
      } : undefined, updated ? 20_000 : undefined);
    } catch {
      importError = saved ? "Couldn't finish. Part of the file was saved; choose it again to see what's left." : "Couldn't import. Nothing was changed.";
      if (saved) await onimported();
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
    <p class="note">Add items from a consumed backup or spreadsheet, or update the ones you have. You'll see what will change before anything is saved.</p>
    <label class="secondary file">
      Choose a file…
      <input type="file" accept=".json,.csv,application/json,text/csv" bind:this={fileInput} onchange={onFile} class="visually-hidden" />
    </label>
    {#if importError}<p class="error" role="alert">{importError}</p>{/if}
    {#if preview}
      <div class="preview" tabindex="-1" bind:this={previewBox} role="region" aria-labelledby="preview-title">
        <p id="preview-title"><strong>{describePreview(preview)}.</strong></p>
        {#if choices.length || movable.length}
          <fieldset>
            <legend>Some details are different from yours. Tick what to take from the file:</legend>
            {#each choices as c (c.group)}
              <label class="switch"><input type="checkbox" value={c.group} bind:group={take} /> {GROUP_LABELS[c.group]} on {things(c.n)}</label>
            {/each}
            {#if joining.length}
              <label class="switch"><input type="checkbox" value="collection" bind:group={take} /> Put {things(joining.length)} in {collectionCount(joining)} {collectionCount(joining) === 1 ? 'collection' : 'collections'}</label>
            {/if}
            {#if leaving.length}
              <label class="switch"><input type="checkbox" value="leave" bind:group={take} /> Take {things(leaving.length)} out of {leaving.length === 1 ? 'its collection' : 'their collections'}</label>
            {/if}
          </fieldset>
          {#if lines.length}
            <details>
              <summary>See what changes</summary>
              <ul>
                {#each lines.slice(0, MAX_SHOWN) as l (l.key)}
                  <li><strong>{l.title}</strong>: {l.from} → {l.to}</li>
                {/each}
              </ul>
              {#if lines.length > MAX_SHOWN}<p class="note">And {lines.length - MAX_SHOWN} more.</p>{/if}
            </details>
          {/if}
        {/if}
        {#if preview.fresh.length > 0 || preview.fills.length > 0 || choices.length > 0 || movable.length > 0}
          <div class="row">
            <button type="button" class="primary" onclick={confirmImport} disabled={importing || (!preview.fresh.length && !preview.fills.length && !touched)}>
              {buttonText}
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

  fieldset {
    margin: var(--space-3) 0 0;
    padding: 0;
    border: 0;
  }

  legend {
    padding: 0;
    font-size: var(--text-sm);
  }

  summary {
    display: flex;
    align-items: center;
    min-height: var(--target);
    color: var(--accent);
    font-weight: 700;
    font-size: var(--text-sm);
    cursor: pointer;
  }

  .preview ul {
    max-height: 20rem;
    margin: 0;
    padding: 0;
    overflow-y: auto;
    list-style: none;
    font-size: var(--text-sm);
  }

  .preview li {
    padding: var(--space-1) 0;
    overflow-wrap: anywhere;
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
