<script lang="ts">
  import {
    ITEM_STATUSES,
    ITEM_TYPES,
    LIMITS,
    STATUS_LABELS,
    TYPE_ICONS,
    TYPE_LABELS,
    today,
    yesterday,
    type FieldError,
  } from './model';
  import type { Draft } from './draft';
  import { LOOKUP_TYPES, LookupError, fetchCover, lookup, lookupService, type LookupResult } from './lookup';
  import { lookupSetting } from './lookupSetting.svelte';
  import Cover from './Cover.svelte';
  import { GENRES } from './genres';
  import { LENGTH_FIELDS, WORDS_PER_PAGE, type ItemType } from './model';
  import { ImageError, prepareCover } from './image';

  /**
   * The item fields, shared by the add sheet and inline editing so both
   * look and validate the same. Each focusable field has data-field="<name>"
   * so the parent can move focus to the first error.
   */
  interface Props {
    form: Draft;
    errors: FieldError[];
    /** Used to keep ids unique when two forms exist on the page. */
    idPrefix: string;
    /** When false, the optional fields are always shown. */
    collapsible?: boolean;
    detailsOpen?: boolean;
    /** Cover image: a Blob, or null for none. */
    cover?: Blob | null;
  }
  let {
    form = $bindable(), errors, idPrefix, collapsible = true,
    detailsOpen = $bindable(false), cover = $bindable(null),
  }: Props = $props();

  // --- Optional lookup (off unless turned on in Settings) ---
  let results = $state<LookupResult[] | null>(null);
  let busy = $state(false);
  let lookupMessage = $state('');
  let filled = $state<{ title: string; creator: string; cover: Blob | null; from: string } | null>(null);
  const canLookUp = $derived(lookupSetting.on && (LOOKUP_TYPES as string[]).includes(form.type));

  async function runLookup() {
    if (busy || !form.title.trim()) {
      lookupMessage = form.title.trim() ? '' : 'Type a title first.';
      return;
    }
    busy = true;
    lookupMessage = '';
    results = null;
    try {
      results = await lookup(form.type as never, form.title);
      if (results.length === 0) lookupMessage = 'Nothing found. You can fill it in yourself.';
    } catch (e) {
      lookupMessage = e instanceof LookupError ? e.message : "Lookup isn't available right now. You can still save.";
    } finally {
      busy = false;
    }
  }

  async function pick(r: LookupResult) {
    const before = { title: form.title, creator: form.creator, cover, from: lookupService(form.type as never) };
    results = null;
    form.title = r.title;
    if (r.creator) form.creator = r.creator;
    // Only fill what's empty, so nothing the user typed is overwritten.
    if (r.pages && !form.pages) form.pages = String(r.pages);
    if (r.minutes && !form.minutes) form.minutes = String(r.minutes);
    if (r.episodes && !form.episodes) form.episodes = String(r.episodes);
    if (r.genre && !form.genre) form.genre = r.genre;
    filled = before;
    if (r.creator) detailsOpen = true;
    if (r.coverUrl) {
      busy = true;
      try {
        cover = await fetchCover(r.coverUrl);
      } catch (e) {
        lookupMessage = e instanceof LookupError ? e.message : "Couldn't get the cover. You can still save.";
      } finally {
        busy = false;
      }
    }
  }

  function undoFill() {
    if (!filled) return;
    form.title = filled.title;
    form.creator = filled.creator;
    cover = filled.cover;
    filled = null;
  }

  // --- Own cover image ---
  let fileInput = $state<HTMLInputElement>();
  let coverMessage = $state('');
  async function pickImage(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    coverMessage = '';
    try {
      cover = await prepareCover(file);
      coverMessage = 'Cover changed.';
    } catch (err) {
      coverMessage = err instanceof ImageError ? err.message : 'That image couldn’t be opened.';
    }
  }

  const lengths = $derived(LENGTH_FIELDS[(form.type || 'other') as ItemType] ?? []);
  const has = (f: string) => (lengths as readonly string[]).includes(f);
  const estimate = $derived(
    has('pages') && !form.words.trim() && /^\d+$/.test(form.pages.trim())
      ? `About ${(Number(form.pages) * WORDS_PER_PAGE).toLocaleString()} words (${WORDS_PER_PAGE} a page).`
      : '',
  );

  const id = (name: string) => `${idPrefix}-${name}`;
  const errorFor = (field: string) => errors.find((e) => e.field === field)?.message;
  const futureWarning = $derived(form.dateFinished > today() ? 'This date is in the future.' : '');
</script>

{#snippet more()}
  <div class="field">
    <label for={id('creator')}>By</label>
    <input id={id('creator')} data-field="creator" bind:value={form.creator} autocomplete="off" placeholder="Author, director, host" />
    {#if errorFor('creator')}<p class="error">{errorFor('creator')}</p>{/if}
  </div>

  <div class="field">
    <label for={id('status')}>Status</label>
    <select id={id('status')} data-field="status" bind:value={form.status}>
      {#each ITEM_STATUSES as s (s)}
        <option value={s}>{STATUS_LABELS[s]}</option>
      {/each}
    </select>
  </div>

  <fieldset class="field" data-field="rating" tabindex="-1">
    <legend>Rating</legend>
    <div class="stars">
      {#each [1, 2, 3, 4, 5] as n (n)}
        <label class="star" class:on={form.rating !== null && n <= form.rating}>
          <input type="radio" name={id('rating')} value={n} bind:group={form.rating} />
          <span aria-hidden="true">★</span>
          <span class="visually-hidden">{n} of 5</span>
        </label>
      {/each}
      <!-- Text as well as color, so the choice is clear without seeing the stars' color. -->
      <span class="rating-text" aria-hidden="true">{form.rating ? `${form.rating} of 5` : 'Not rated'}</span>
      {#if form.rating !== null}
        <button type="button" class="link" onclick={() => (form.rating = null)}>Clear<span class="visually-hidden"> rating</span></button>
      {/if}
    </div>
  </fieldset>

  <div class="field">
    <label for={id('genre')}>Category</label>
    <input id={id('genre')} data-field="genre" bind:value={form.genre} list={id('genres')} autocomplete="off" placeholder="Fantasy, Documentary…" aria-describedby={id('h-genre')} />
    <datalist id={id('genres')}>
      {#each GENRES as g (g)}<option value={g}></option>{/each}
    </datalist>
    <p class="hint" id={id('h-genre')}>Used to group your shelf. Pick one or type your own.</p>
    {#if errorFor('genre')}<p class="error">{errorFor('genre')}</p>{/if}
  </div>

  {#if lengths.some((f) => f !== 'audiobook')}
    <fieldset class="field">
      <legend>Length</legend>
      <div class="lengths">
        {#if has('pages')}
          <div class="num">
            <label for={id('pages')}>Pages</label>
            <input id={id('pages')} data-field="pages" bind:value={form.pages} inputmode="numeric" autocomplete="off" />
          </div>
        {/if}
        {#if has('words')}
          <div class="num">
            <label for={id('words')}>Words</label>
            <input id={id('words')} data-field="words" bind:value={form.words} inputmode="numeric" autocomplete="off" />
          </div>
        {/if}
        {#if has('episodes')}
          <div class="num">
            <label for={id('episodes')}>Episodes</label>
            <input id={id('episodes')} data-field="episodes" bind:value={form.episodes} inputmode="numeric" autocomplete="off" />
          </div>
        {/if}
        {#if has('minutes')}
          <div class="num">
            <label for={id('minutes')}>{form.type === 'movie' ? 'Minutes' : 'Minutes per episode'}</label>
            <input id={id('minutes')} data-field="minutes" bind:value={form.minutes} inputmode="numeric" autocomplete="off" />
          </div>
        {/if}
      </div>
      {#if estimate}<p class="hint">{estimate}</p>{/if}
      {#each ['pages', 'words', 'episodes', 'minutes'] as f (f)}
        {#if errorFor(f)}<p class="error">{errorFor(f)}</p>{/if}
      {/each}
    </fieldset>
  {/if}

  <div class="field">
    <label for={id('tags')}>Tags</label>
    <input id={id('tags')} data-field="tags" bind:value={form.tags} autocomplete="off" placeholder="sci-fi, Rome" aria-describedby={id('h-tags')} />
    <p class="hint" id={id('h-tags')}>Separate with commas.</p>
    {#if errorFor('tags')}<p class="error">{errorFor('tags')}</p>{/if}
  </div>

  <div class="field">
    <label for={id('note')}>Note</label>
    <textarea id={id('note')} data-field="note" bind:value={form.note} rows="3"></textarea>
    {#if errorFor('note')}<p class="error">{errorFor('note')}</p>{/if}
  </div>
{/snippet}

<div class="field">
  <label for={id('title')}>Title</label>
  <input
    id={id('title')}
    class="title-input"
    data-field="title"
    bind:value={form.title}
    maxlength={LIMITS.title + 50}
    autocomplete="off"
    enterkeyhint="done"
    aria-invalid={errorFor('title') ? 'true' : undefined}
    aria-describedby={errorFor('title') ? id('e-title') : undefined}
    placeholder="What did you finish?"
  />
  {#if errorFor('title')}<p class="error" id={id('e-title')}>{errorFor('title')}</p>{/if}

  {#if canLookUp}
    <div class="lookup">
      <button type="button" class="link" onclick={runLookup} disabled={busy} aria-describedby={id('lookup-what')}>
        {busy ? 'Looking up…' : `Look up on ${lookupService(form.type as never)}`}
      </button>
      <span class="hint" id={id('lookup-what')}>Sends only the title.</span>
    </div>
  {/if}
  <p class="hint" role="status">{lookupMessage}</p>
  {#if results && results.length > 0}
    <ul class="results" aria-label="Lookup results">
      {#each results as r, i (i)}
        <li>
          <button type="button" onclick={() => pick(r)}>
            <span class="r-title">{r.title}</span>
            <span class="r-meta">{[r.creator, r.year].filter(Boolean).join(' · ')}{r.coverUrl ? ' · has cover' : ''}</span>
          </button>
        </li>
      {/each}
      <li><button type="button" class="link" onclick={() => (results = null)}>None of these</button></li>
    </ul>
  {/if}
  {#if filled}
    <p class="hint">Filled from {filled.from}. Everything stays editable. <button type="button" class="link" onclick={undoFill}>Undo</button></p>
  {/if}
</div>

<div class="field cover-row">
  {#if cover}
    <span class="cover-box"><Cover {cover} type={form.type as never} alt="Cover" /></span>
  {/if}
  <input bind:this={fileInput} id={id('cover-file')} class="visually-hidden" type="file" accept="image/*" tabindex="-1" aria-label="Cover image" onchange={pickImage} />
  <button type="button" class="link" onclick={() => fileInput?.click()}>{cover ? 'Change cover' : 'Add a cover image'}</button>
  {#if cover}
    <button type="button" class="link" onclick={() => { cover = null; coverMessage = 'Cover removed.'; }}>Remove cover</button>
  {/if}
  <span class="hint" role="status">{coverMessage}</span>
</div>

<fieldset class="field" data-field="type" tabindex="-1">
  <legend>Type</legend>
  <div class="chips">
    {#each ITEM_TYPES as t (t)}
      <label class="chip" style:--chip={`var(--type-${t})`}>
        <input type="radio" name={id('type')} value={t} bind:group={form.type} />
        <span aria-hidden="true">{TYPE_ICONS[t]}</span>
        {TYPE_LABELS[t]}
      </label>
    {/each}
  </div>
  {#if errorFor('type')}<p class="error">{errorFor('type')}</p>{/if}
</fieldset>

{#if has('audiobook')}
  <div class="field">
    <label class="switch">
      <input type="checkbox" role="switch" data-field="audiobook" bind:checked={form.audiobook} />
      <span>Audiobook <span class="hint">(listened, not read)</span></span>
    </label>
  </div>
{/if}

<fieldset class="field">
  <legend>When</legend>
  <div class="when">
    <button type="button" class="chip-btn" aria-pressed={form.dateFinished === today()} onclick={() => (form.dateFinished = today())}>Today</button>
    <button type="button" class="chip-btn" aria-pressed={form.dateFinished === yesterday()} onclick={() => (form.dateFinished = yesterday())}>Yesterday</button>
    <label class="visually-hidden" for={id('date')}>Date</label>
    <input
      id={id('date')}
      type="date"
      data-field="dateFinished"
      bind:value={form.dateFinished}
      aria-invalid={errorFor('dateFinished') ? 'true' : undefined}
      aria-describedby={id('e-date')}
    />
  </div>
  <p class={errorFor('dateFinished') ? 'error' : 'hint'} id={id('e-date')}>{errorFor('dateFinished') ?? futureWarning}</p>
</fieldset>

{#if collapsible}
  <details bind:open={detailsOpen}>
    <summary>More details</summary>
    {@render more()}
  </details>
{:else}
  {@render more()}
{/if}

<style>
  button {
    min-height: var(--target);
    cursor: pointer;
  }

  .link {
    min-height: var(--target);
    min-width: var(--target);
    padding: 0 var(--space-2);
    border: 0;
    background: none;
    color: var(--accent);
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  .field {
    margin: 0 0 var(--space-4);
    padding: 0;
    border: 0;
    min-width: 0;
  }

  label,
  legend {
    display: block;
    margin-bottom: var(--space-1);
    font-weight: 600;
    font-size: var(--text-sm);
  }

  input:not([type='radio'], [type='checkbox'], [type='file']),
  select,
  textarea {
    width: 100%;
    min-height: var(--target);
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--bg);
  }

  .title-input {
    font-size: var(--text-lg);
  }

  [aria-invalid='true'] {
    border-color: var(--danger) !important;
    border-width: 2px !important;
  }

  .error,
  .hint {
    margin: var(--space-1) 0 0;
    font-size: var(--text-sm);
  }

  .error {
    color: var(--danger);
    font-weight: 600;
  }

  .hint {
    color: var(--text-muted);
  }

  .hint:empty {
    display: none;
  }

  .chips,
  .when,
  .stars {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }

  .chip,
  .chip-btn {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    min-height: var(--target);
    margin: 0;
    padding: 0 var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-pill);
    background: var(--surface-2);
    font-weight: 500;
    font-size: var(--text-sm);
    cursor: pointer;
  }

  .chip input,
  .star input {
    position: absolute;
    opacity: 0;
    width: 1px;
    height: 1px;
  }

  .chip:has(input:checked) {
    border: 2px solid var(--chip);
    background: var(--surface);
    font-weight: 700;
  }

  .chip:has(input:focus-visible),
  .star:has(input:focus-visible) {
    outline: 3px solid var(--focus);
    outline-offset: 2px;
  }

  .chip-btn[aria-pressed='true'] {
    border: 2px solid var(--accent);
    background: var(--surface);
    font-weight: 700;
  }

  .when input[type='date'] {
    width: auto;
    flex: 1 1 10rem;
  }

  details {
    margin-bottom: var(--space-2);
  }

  summary {
    display: flex;
    align-items: center;
    min-height: var(--target);
    margin-bottom: var(--space-2);
    color: var(--accent);
    font-weight: 600;
    cursor: pointer;
  }

  .star {
    position: relative;
    display: grid;
    place-items: center;
    width: var(--target);
    height: var(--target);
    margin: 0;
    font-size: 1.5rem;
    color: var(--border);
    cursor: pointer;
  }

  .rating-text {
    margin-left: var(--space-1);
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .lookup {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 var(--space-2);
    margin-top: var(--space-1);
  }

  .lookup .link {
    padding-left: 0;
  }

  .results {
    margin: var(--space-2) 0 0;
    padding: var(--space-1);
    list-style: none;
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
  }

  .results button:not(.link) {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    width: 100%;
    padding: var(--space-2) var(--space-3);
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    text-align: left;
  }

  .results button:not(.link):hover {
    background: var(--surface-2);
  }

  .r-title {
    font-weight: 600;
  }

  .r-meta {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .lengths {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
  }

  .num {
    flex: 1 1 8rem;
  }

  .num input {
    width: 100%;
  }

  .switch {
    display: inline-flex;
    align-items: center;
    gap: var(--space-3);
    min-height: var(--target);
    cursor: pointer;
    font-weight: 600;
  }

  .switch input {
    width: 1.25rem;
    height: 1.25rem;
    margin: 0;
    accent-color: var(--accent);
  }

  .cover-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
  }

  .cover-box {
    display: grid;
    place-items: center;
    width: 4rem;
    height: 5.5rem;
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    overflow: hidden;
    font-size: 2rem;
  }

  .star.on {
    color: var(--type-album);
  }
</style>
