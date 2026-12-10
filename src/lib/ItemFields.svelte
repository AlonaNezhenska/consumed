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
    MOODS,
    ANIMATED_TYPES,
    MOOD_ICONS,
    MAX_MOODS,
    type FieldError,
  } from './model';
  import type { Draft } from './draft';
  import { LOOKUP_TYPES, LookupError, fetchCover, lookup, lookupService, lookupWikidata, type LookupResult } from './lookup';
  import { lookupSetting, setLookup } from './lookupSetting.svelte';
  import MediaObject from './MediaObject.svelte';
  import CoverCropper from './CoverCropper.svelte';
  import { GENRES, OWN_GENRE_SWATCHES, addCustomGenre, genreColor, genrePillsFor, loadCustomGenreList, loadCustomGenres } from './genres';
  import { tick } from 'svelte';
  import { LENGTH_FIELDS, WORDS_PER_PAGE, isManga, type ItemType } from './model';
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
    /** Title suggestions while typing. Off where a fuller search came first. */
    suggest?: boolean;
  }
  let {
    form = $bindable(), errors, idPrefix, collapsible = true,
    detailsOpen = $bindable(false), cover = $bindable(null), suggest = true,
  }: Props = $props();

  // --- Suggestions while typing (optional: only the title is ever sent) ---
  type Suggestion = LookupResult & { type: ItemType; key: string };
  let results = $state<Suggestion[] | null>(null);
  let thumbs = $state<Record<string, string>>({});
  let busy = $state(false);
  let lookupMessage = $state('');
  let filled = $state<{ title: string; creator: string; cover: Blob | null; type: string; from: string } | null>(null);
  let titleFocused = $state(false);
  /** The title the user last picked, so picking doesn't search again. */
  let pickedTitle = '';
  let searchToken = 0;

  const searchable = $derived(!form.type || (LOOKUP_TYPES as string[]).includes(form.type));

  // Search a moment after typing stops: every type at once.
  $effect(() => {
    const q = form.title.trim();
    const on = lookupSetting.on;
    if (!suggest || !on || q.length < 2 || q === pickedTitle || !searchable) {
      results = null;
      return;
    }
    const token = ++searchToken;
    const timer = setTimeout(async () => {
      busy = true;
      // Books from Open Library; films, series, games, albums and podcasts from one Wikidata search.
      const settled = await Promise.allSettled([
        lookup('book', q).then((list) => list.slice(0, 4).map((r, i) => ({ ...r, type: 'book', key: `book-${i}` }) as Suggestion)),
        lookupWikidata(q).then((list) => {
          const per: Record<string, number> = {};
          return list
            .filter((r) => (per[r.type] = (per[r.type] ?? 0) + 1) <= 3)
            .map((r, i) => ({ ...r, key: `${r.type}-${i}` }) as Suggestion);
        }),
      ]);
      if (token !== searchToken) return;
      busy = false;
      const list = settled.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
      // The type you already chose comes first.
      list.sort((x, y) => Number(y.type === form.type) - Number(x.type === form.type));
      results = list;
      lookupMessage = list.length === 0 && settled.some((r) => r.status === 'rejected') ? "Suggestions aren't available right now." : '';
      loadThumbs(list, token);
    }, 450);
    return () => clearTimeout(timer);
  });

  async function loadThumbs(list: Suggestion[], token: number) {
    for (const r of list) {
      if (!r.coverUrl || thumbs[r.key + r.title]) continue;
      try {
        const blob = await fetchCover(r.coverUrl.replace('-M.jpg', '-S.jpg'));
        if (token !== searchToken) return;
        thumbs = { ...thumbs, [r.key + r.title]: URL.createObjectURL(blob) };
      } catch {
        /* no thumbnail; the type icon shows instead */
      }
    }
  }

  async function pick(r: Suggestion) {
    const before = { title: form.title, creator: form.creator, cover, type: form.type, from: lookupService(r.type) };
    results = null;
    pickedTitle = r.title;
    form.title = r.title;
    form.type = r.type;
    if (r.creator) form.creator = r.creator;
    // Only fill what's empty, so nothing the user typed is overwritten.
    if (r.pages && !form.pages) form.pages = String(r.pages);
    if (r.minutes && !form.minutes) form.minutes = String(r.minutes);
    if (r.episodes && !form.episodes) form.episodes = String(r.episodes);
    if (r.genre && !form.genre) form.genre = r.genre;
    filled = before;
    if (r.coverUrl && !cover) {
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
    pickedTitle = filled.title;
    form.title = filled.title;
    form.creator = filled.creator;
    form.type = filled.type as never;
    cover = filled.cover;
    filled = null;
  }

  // --- Own cover image ---
  let fileInput = $state<HTMLInputElement>();
  let coverMessage = $state('');
  /** The picture being cropped; a fresh pick is kept whole if cropping is cancelled. */
  let cropping = $state<{ image: Blob; fresh: boolean } | null>(null);
  async function pickImage(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    coverMessage = '';
    try {
      // Straight to cropping: Cancel keeps the whole picture.
      cropping = { image: await prepareCover(file), fresh: true };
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

  /** Your own genres, added with "+ Your own" (kept on this device). */
  let customGenres = $state<string[]>(loadCustomGenres());
  let addingGenre = $state(false);
  let ownGenre = $state('');
  let ownInput = $state<HTMLInputElement>();
  let ownColor = $state(OWN_GENRE_SWATCHES[0]!);
  /** Each genre's colour (yours included), for the dot on its pill. */
  const colorFor = $derived.by(() => {
    void customGenres;
    const list = loadCustomGenreList();
    return (g: string) => genreColor(g, list);
  });

  async function startOwnGenre() {
    addingGenre = true;
    ownGenre = '';
    await tick();
    ownInput?.focus();
  }

  function saveOwnGenre() {
    const g = ownGenre.trim().slice(0, 40);
    if (g) {
      form.genre = g;
      customGenres = addCustomGenre(g, ownColor);
    }
    addingGenre = false;
  }

  /** Common genres for the chosen type as pills, then your own; the one filled in (if any) always shows. */
  const genrePills = $derived.by(() => {
    const out: string[] = [];
    const push = (g: string) => {
      if (g && !out.some((t) => t.toLowerCase() === g.toLowerCase())) out.push(g);
    };
    push(form.genre.trim());
    for (const g of genrePillsFor(form.type)) push(g);
    for (const g of customGenres) push(g);
    return out;
  });

  const id = (name: string) => `${idPrefix}-${name}`;
  const errorFor = (field: string) => errors.find((e) => e.field === field)?.message;
  const futureWarning = $derived(form.dateFinished > today() ? 'This date is in the future.' : '');
  /** What the cover stands as (a manga volume, a DVD…) follows the form as you fill it in. */
  const looks = $derived({ type: (form.type || 'other') as ItemType, genre: form.genre, tags: form.tags.split(',').map((t) => t.trim()) });

  // Manga is a book tagged manga; the picker offers it as its own choice.
  const MANGA_TAG = /^man(ga|hwa|hua)$/i;
  const pickedType = $derived(isManga(looks) ? 'manga' : form.type);
  const pickTypes = ITEM_TYPES.flatMap((t) => (t === 'book' ? (['book', 'manga'] as const) : [t]));
  function pickType(t: ItemType | 'manga') {
    const tags = form.tags.split(',').map((x) => x.trim()).filter(Boolean);
    if (t === 'manga') {
      form.type = 'book';
      if (!isManga(looks)) form.tags = ['manga', ...tags].join(', ');
      return;
    }
    if (isManga(looks)) {
      form.tags = tags.filter((x) => !MANGA_TAG.test(x)).join(', ');
      if (MANGA_TAG.test(form.genre.trim())) form.genre = '';
    }
    form.type = t;
  }
</script>

{#snippet more()}
  <div class="field">
    <label for={id('creator')}>By</label>
    <input id={id('creator')} data-field="creator" bind:value={form.creator} autocomplete="off" placeholder="Author, director, host" />
    {#if errorFor('creator')}<p class="error">{errorFor('creator')}</p>{/if}
  </div>

  <div class="field">
    <label for={id('genre')}>Category</label>
    <input id={id('genre')} data-field="genre" bind:value={form.genre} list={id('genres')} autocomplete="off" placeholder="Fantasy, Documentary…" aria-describedby={id('h-genre')} />
    <datalist id={id('genres')}>
      {#each [...GENRES, ...customGenres] as g (g)}<option value={g}></option>{/each}
    </datalist>
    <p class="hint" id={id('h-genre')}>Used to group your shelf. Pick one or type your own.</p>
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

  <fieldset class="field" data-field="moods" tabindex="-1">
    <legend>Mood <span class="opt">up to {MAX_MOODS}</span></legend>
    <div class="moods">
      {#each MOODS as m (m)}
        {@const on = form.moods.includes(m)}
        <label class="mood" class:on>
          <input type="checkbox" checked={on} disabled={!on && form.moods.length >= MAX_MOODS}
            onchange={() => (form.moods = on ? form.moods.filter((x) => x !== m) : [...form.moods, m])} />
          <span aria-hidden="true">{MOOD_ICONS[m]}</span>{m}
        </label>
      {/each}
    </div>
  </fieldset>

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

<div class="hero">
  <input bind:this={fileInput} id={id('cover-file')} class="visually-hidden" type="file" accept="image/*" tabindex="-1" aria-label="Cover image" onchange={pickImage} />
  <button
    type="button"
    class="cover-tile"
    class:has-cover={!!cover}
    style:--chip={`var(--type-${form.type || 'other'})`}
    onclick={() => fileInput?.click()}
    aria-label={cover ? 'Change cover' : 'Add a cover image'}
  >
    {#if cover}
      <MediaObject of={looks} type={(form.type || 'other') as ItemType} title={form.title} {cover} flat />
    {:else}
      <span class="tile-icon" aria-hidden="true">{TYPE_ICONS[(form.type || 'other') as ItemType]}</span>
      <span class="tile-plus" aria-hidden="true">+</span>
    {/if}
  </button>

  <div class="title-wrap">
    <label for={id('title')}>Title</label>
    <input
      id={id('title')}
      class="title-input"
      data-field="title"
      bind:value={form.title}
      maxlength={LIMITS.title + 50}
      autocomplete="off"
      enterkeyhint="done"
      role="combobox"
      aria-expanded={!!results && results.length > 0 && titleFocused}
      aria-controls={id('suggestions')}
      aria-autocomplete="list"
      aria-invalid={errorFor('title') ? 'true' : undefined}
      aria-describedby={errorFor('title') ? id('e-title') : undefined}
      placeholder="What did you finish?"
      onfocus={() => (titleFocused = true)}
      onblur={(e) => { const el = e.currentTarget; setTimeout(() => (titleFocused = document.activeElement === el), 150); }}
    />
    {#if busy}<span class="spinner" aria-hidden="true"></span>{/if}
    {#if cover}
      <span class="cover-links">
        <button type="button" class="tiny-link" onclick={() => (cropping = { image: cover!, fresh: false })}>Crop cover</button>
        <button type="button" class="tiny-link" onclick={() => { cover = null; coverMessage = 'Cover removed.'; }}>Remove cover</button>
      </span>
    {/if}
  </div>
</div>
{#if cropping}
  <CoverCropper
    image={cropping.image}
    preview={{ title: form.title, creator: form.creator, kind: TYPE_LABELS[(form.type || 'other') as ItemType], type: (form.type || 'other') as ItemType, of: looks }}
    onsave={(blob) => { cover = blob; cropping = null; coverMessage = 'Cover cropped.'; }}
    oncancel={() => { if (cropping?.fresh) { cover = cropping.image; coverMessage = 'Cover changed.'; } cropping = null; }}
  />
{/if}
{#if errorFor('title')}<p class="error" id={id('e-title')}>{errorFor('title')}</p>{/if}

{#if results && results.length > 0 && titleFocused}
  <ul class="suggestions" id={id('suggestions')} role="listbox" aria-label="Suggestions">
    {#each results as r (r.key + r.title)}
      <li role="option" aria-selected="false">
        <button type="button" onmousedown={(e) => e.preventDefault()} onclick={() => pick(r)}>
          <span class="s-thumb" style:--chip={`var(--type-${r.type})`}>
            {#if thumbs[r.key + r.title]}<img src={thumbs[r.key + r.title]} alt="" />{:else}<span aria-hidden="true">{TYPE_ICONS[r.type]}</span>{/if}
          </span>
          <span class="s-text">
            <span class="s-title">{r.title}</span>
            <span class="s-meta">{[TYPE_LABELS[r.type], r.creator, r.year].filter(Boolean).join(' · ')}</span>
          </span>
        </button>
      </li>
    {/each}
    <li><button type="button" class="manual" onmousedown={(e) => e.preventDefault()} onclick={() => { pickedTitle = form.title.trim(); results = null; }}>Can't find it? Add it yourself</button></li>
  </ul>
{/if}

{#if suggest && !lookupSetting.on && searchable && form.title.trim().length >= 2}
  <div class="suggest-offer">
    <span aria-hidden="true">✨</span>
    <p>Fill in author, cover and details automatically? Only the title is sent to Open Library and Wikidata.</p>
    <button type="button" class="soft-btn" onclick={() => { setLookup(true); document.getElementById(id('title'))?.focus(); }}>Turn on suggestions</button>
  </div>
{/if}

<p class="hint" role="status">{lookupMessage}{coverMessage ? ` ${coverMessage}` : ''}</p>
{#if filled}
  <p class="filled">✓ Filled from {filled.from}. Everything stays editable. <button type="button" class="tiny-link" onclick={undoFill}>Undo</button></p>
{/if}

<fieldset class="field" data-field="type" tabindex="-1">
  <legend>Type</legend>
  <div class="chips">
    {#each pickTypes as t (t)}
      <label class="chip" style:--chip={`var(--type-${t === 'manga' ? 'book' : t})`}>
        <input type="radio" name={id('type')} value={t} checked={pickedType === t} onchange={() => pickType(t)} />
        <span aria-hidden="true">{t === 'manga' ? '🍥' : TYPE_ICONS[t]}</span>
        {t === 'manga' ? 'Manga' : TYPE_LABELS[t]}
      </label>
    {/each}
  </div>
  {#if errorFor('type')}<p class="error">{errorFor('type')}</p>{/if}
</fieldset>

<fieldset class="field" data-field="status" tabindex="-1">
  <legend>Status</legend>
  <div class="when status">
    {#each ['want', 'in_progress', 'finished', 'revisiting', 'abandoned'] as const as st (st)}
      <label class="seg" class:on={form.status === st}>
        <input type="radio" name={id('status')} value={st} bind:group={form.status} />
        {STATUS_LABELS[st]}
      </label>
    {/each}
  </div>
</fieldset>

{#if form.status === 'finished' || form.status === 'revisiting'}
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
{/if}

<fieldset class="field" data-field="genre" tabindex="-1" aria-describedby={errorFor('genre') ? id('e-genre') : undefined}>
  <legend>Genre <span class="req">required</span></legend>
  <div class="pills">
    {#each genrePills as g (g)}
      <button type="button" class="pill" aria-pressed={form.genre.trim().toLowerCase() === g.toLowerCase()} onclick={() => (form.genre = form.genre.trim().toLowerCase() === g.toLowerCase() ? '' : g)}><span class="genre-dot" style:background={colorFor(g)} aria-hidden="true"></span>{g}</button>
    {/each}
    {#if addingGenre}
      <span class="own-genre">
        <input
          bind:this={ownInput}
          bind:value={ownGenre}
          maxlength="40"
          aria-label="Your own genre"
          placeholder="Your genre"
          onkeydown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); saveOwnGenre(); }
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); addingGenre = false; }
          }}
        />
        <button type="button" class="pill" onclick={saveOwnGenre}>Add</button>
      </span>
      <!-- Its colour in your energy ball. -->
      <span class="own-colors" role="radiogroup" aria-label="Colour for your genre">
        {#each OWN_GENRE_SWATCHES as c (c)}
          <button
            type="button"
            class="own-swatch"
            role="radio"
            aria-checked={ownColor === c}
            aria-label={`Colour ${c}`}
            style:background={c}
            onclick={() => (ownColor = c)}
          ></button>
        {/each}
        <label class="own-swatch own-custom" style:background={ownColor}>
          <span class="visually-hidden">Any colour</span>
          <input type="color" bind:value={ownColor} />
        </label>
      </span>
    {:else}
      <button type="button" class="pill more-pill" onclick={startOwnGenre}>+ Your own</button>
    {/if}
  </div>
  {#if errorFor('genre')}<p class="error" id={id('e-genre')}>{errorFor('genre')}</p>{/if}
</fieldset>

{#if ANIMATED_TYPES.includes(form.type as ItemType)}
  <div class="field">
    <label class="switch">
      <input type="checkbox" role="switch" data-field="animated" bind:checked={form.animated} />
      <span class="track" aria-hidden="true"></span>
      <span>Animated <span class="hint">(cartoon, anime, stop-motion)</span></span>
    </label>
  </div>
{/if}

{#if has('audiobook')}
  <div class="field">
    <label class="switch">
      <input type="checkbox" role="switch" data-field="audiobook" bind:checked={form.audiobook} />
      <span class="track" aria-hidden="true"></span>
      <span>Audiobook <span class="hint">(listened, not read)</span></span>
    </label>
  </div>
{/if}

<fieldset class="field">
  <legend>When</legend>
  <div class="when">
    <button type="button" class="seg" aria-pressed={form.dateFinished === today()} onclick={() => (form.dateFinished = today())}>Today</button>
    <button type="button" class="seg" aria-pressed={form.dateFinished === yesterday()} onclick={() => (form.dateFinished = yesterday())}>Yesterday</button>
    <label class="visually-hidden" for={id('date')}>Date</label>
    <input
      id={id('date')}
      class="seg date"
      class:on={form.dateFinished !== today() && form.dateFinished !== yesterday()}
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

  .moods {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
  }

  .mood {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    min-height: 2.4rem;
    padding: 0 0.7rem;
    border: 1px solid var(--border);
    border-radius: var(--radius-pill);
    background: var(--surface-2);
    font-size: var(--text-sm);
    cursor: pointer;
  }

  .mood input {
    position: absolute;
    opacity: 0;
    width: 1px;
    height: 1px;
  }

  .mood.on {
    border: 2px solid var(--accent);
    background: var(--surface);
    font-weight: 700;
  }

  .mood:has(input:focus-visible) {
    outline: 3px solid var(--focus);
    outline-offset: 2px;
  }

  .mood:has(input:disabled) {
    opacity: 0.5;
    cursor: default;
  }

  .req {
    color: var(--text-muted);
    font-size: var(--text-sm);
    font-weight: 400;
  }

  .opt {
    color: var(--text-muted);
    font-size: var(--text-sm);
    font-weight: 400;
  }

  .chip {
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




  .star.on {
    color: var(--type-album);
  }

  /* ---------- Hero: cover tile + big title ---------- */
  .hero {
    display: flex;
    align-items: flex-end;
    gap: var(--space-3);
    margin-bottom: var(--space-2);
  }

  .cover-links {
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--space-3);
  }

  .cover-tile {
    position: relative;
    flex: none;
    display: grid;
    place-items: center;
    width: 4.25rem;
    height: 5.75rem;
    padding: 0;
    overflow: hidden;
    border: 2px dashed color-mix(in srgb, var(--chip) 55%, var(--border));
    border-radius: 0.9rem;
    background: color-mix(in srgb, var(--chip) 14%, var(--surface));
    font-size: 1.9rem;
    transition: transform 160ms ease;
  }

  /* With a cover it's the same object as on the shelf: a tape, a box set, a book… */
  .cover-tile.has-cover {
    display: flex;
    align-items: flex-end;
    overflow: visible;
    border: 0;
    border-radius: 0;
    background: none;
  }

  .cover-tile:active {
    transform: scale(0.96);
  }

  .tile-plus {
    position: absolute;
    right: 0.3rem;
    bottom: 0.3rem;
    display: grid;
    place-items: center;
    width: 1.3rem;
    height: 1.3rem;
    border-radius: 50%;
    background: var(--accent);
    color: var(--accent-text);
    font-size: 0.95rem;
    font-weight: 700;
    line-height: 1;
  }

  .title-wrap {
    position: relative;
    flex: 1;
    min-width: 0;
  }

  .hero input.title-input {
    min-height: 3.25rem;
    padding: var(--space-2) 2.5rem var(--space-2) var(--space-3);
    border: 0;
    border-bottom: 2px solid var(--border);
    border-radius: 0.9rem 0.9rem 0.35rem 0.35rem;
    background: var(--surface-2);
    font-size: var(--text-lg);
    font-weight: 600;
  }

  .hero input.title-input:focus {
    outline: none;
    border-bottom-color: var(--accent);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 30%, transparent);
  }

  .spinner {
    position: absolute;
    right: 0.85rem;
    bottom: 1rem;
    width: 1.1rem;
    height: 1.1rem;
    border: 2px solid var(--border);
    border-top-color: var(--accent);
    border-radius: 50%;
    animation: spin 0.8s linear infinite;
  }

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }

  .tiny-link {
    min-height: 2rem;
    padding: 0;
    border: 0;
    background: none;
    color: var(--text-muted);
    font-size: var(--text-sm);
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  /* ---------- Suggestions ---------- */
  .suggestions {
    margin: 0 0 var(--space-3);
    padding: var(--space-1);
    list-style: none;
    border-radius: 1rem;
    background: var(--surface);
    box-shadow: 0 12px 32px rgb(0 0 0 / 0.16);
    border: 1px solid var(--border);
    max-height: 19rem;
    overflow-y: auto;
  }

  .suggestions button {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    width: 100%;
    padding: var(--space-2);
    border: 0;
    border-radius: 0.75rem;
    background: transparent;
    color: inherit;
    text-align: left;
  }

  .suggestions button:hover,
  .suggestions button:focus-visible {
    background: var(--surface-2);
  }

  .s-thumb {
    flex: none;
    display: grid;
    place-items: center;
    width: 2.4rem;
    height: 3.3rem;
    overflow: hidden;
    border-radius: 0.4rem;
    background: color-mix(in srgb, var(--chip) 20%, var(--surface-2));
    font-size: 1.2rem;
  }

  .s-thumb img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .s-text {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .s-title {
    overflow: hidden;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .s-meta {
    overflow: hidden;
    color: var(--text-muted);
    font-size: var(--text-sm);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .suggest-offer {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: var(--space-1) var(--space-2);
    align-items: start;
    margin: 0 0 var(--space-3);
    padding: var(--space-3);
    border-radius: 1rem;
    background: color-mix(in srgb, var(--accent) 10%, var(--surface));
  }

  .suggest-offer p {
    margin: 0;
    font-size: var(--text-sm);
  }

  .soft-btn {
    grid-column: 2;
    justify-self: start;
    padding: 0 var(--space-4);
    border: 0;
    border-radius: var(--radius-pill);
    background: var(--accent);
    color: var(--accent-text);
    font-weight: 700;
  }

  .filled {
    margin: 0 0 var(--space-3);
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  /* ---------- Type: one scrolling row ---------- */
  .chips {
    flex-wrap: nowrap;
    overflow-x: auto;
    margin: 0 calc(-1 * var(--space-4));
    padding: 0.2rem var(--space-4) 0.4rem;
    scroll-snap-type: x proximity;
    scrollbar-width: none;
  }

  .chips::-webkit-scrollbar {
    display: none;
  }

  /* With a mouse there is no sideways swipe, so every type shows, wrapped onto more lines. */
  @media (hover: hover) and (pointer: fine) {
    .chips {
      flex-wrap: wrap;
      overflow-x: visible;
      margin: 0;
      padding: 0.2rem 0 0.4rem;
    }
  }

  .chip {
    position: relative;
    flex: none;
    scroll-snap-align: start;
    border: 0;
    background: var(--surface-2);
    transition: background 150ms ease;
  }

  /* ---------- Audiobook toggle ---------- */
  .switch {
    position: relative;
  }

  .switch input {
    position: absolute;
    opacity: 0;
    width: 1px;
    height: 1px;
  }

  .track {
    position: relative;
    flex: none;
    width: 2.75rem;
    height: 1.6rem;
    border-radius: 999px;
    background: var(--border);
    transition: background 160ms ease;
  }

  .track::after {
    content: '';
    position: absolute;
    top: 0.2rem;
    left: 0.2rem;
    width: 1.2rem;
    height: 1.2rem;
    border-radius: 50%;
    background: #fff;
    box-shadow: 0 1px 3px rgb(0 0 0 / 0.3);
    transition: transform 160ms ease;
  }

  .switch:has(input:checked) .track {
    background: var(--accent);
  }

  .switch:has(input:checked) .track::after {
    transform: translateX(1.15rem);
  }

  .switch:has(input:focus-visible) .track {
    outline: 3px solid var(--focus);
    outline-offset: 2px;
  }

  /* ---------- When: one segmented control ---------- */
  .when {
    flex-wrap: nowrap;
    gap: 0;
    padding: 0.25rem;
    border-radius: var(--radius-pill);
    background: var(--surface-2);
  }

  .when .seg {
    flex: 1;
    min-height: 2.5rem;
    padding: 0 var(--space-3);
    border: 0;
    border-radius: var(--radius-pill);
    background: transparent;
    color: var(--text-muted);
    font: inherit;
    font-size: var(--text-sm);
    font-weight: 600;
  }

  .when input.seg.date {
    width: auto;
    min-width: 0;
    flex: 1.4;
  }

  .when .seg[aria-pressed='true'],
  .when .seg.on {
    background: var(--surface);
    color: var(--text);
    box-shadow: 0 1px 4px rgb(0 0 0 / 0.15);
  }

  @media (prefers-reduced-motion: reduce) {
    .spinner {
      animation-duration: 2s;
    }
  }

  /* Status as one segmented bar (radios) */
  .status {
    flex-wrap: wrap;
  }

  .status .seg {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    margin: 0;
    cursor: pointer;
    white-space: nowrap;
  }

  .status .seg input {
    position: absolute;
    opacity: 0;
    width: 1px;
    height: 1px;
  }

  .status .seg:has(input:focus-visible) {
    outline: 3px solid var(--focus);
    outline-offset: 1px;
  }

  .star.on span[aria-hidden='true'] {
    animation: pop 220ms ease-out;
  }

  @keyframes pop {
    50% {
      transform: scale(1.3);
    }
  }

  /* Genre pills */
  .pills {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .pill {
    min-height: 2.5rem;
    padding: 0 var(--space-3);
    border: 0;
    border-radius: var(--radius-pill);
    background: var(--surface-2);
    color: inherit;
    font: inherit;
    font-size: var(--text-sm);
  }

  .pill[aria-pressed='true'] {
    background: var(--accent);
    color: var(--accent-text);
    font-weight: 700;
  }

  .own-genre {
    display: inline-flex;
    gap: 0.35rem;
    align-items: center;
  }

  .genre-dot {
    display: inline-block;
    width: 0.6rem;
    height: 0.6rem;
    margin-right: 0.4rem;
    border-radius: 50%;
    box-shadow: 0 0 0 1px rgb(0 0 0 / 0.12);
    vertical-align: 0.05em;
  }

  .own-colors {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    width: 100%;
    padding: 0.2rem 0;
  }

  .own-swatch {
    position: relative;
    width: 2rem;
    height: 2rem;
    padding: 0;
    border: 2px solid var(--surface);
    border-radius: 50%;
    box-shadow: 0 0 0 1px var(--border);
    cursor: pointer;
  }

  .own-swatch[aria-checked='true'] {
    box-shadow: 0 0 0 2px var(--text);
  }

  .own-custom {
    display: grid;
    place-items: center;
    background-image: conic-gradient(red, yellow, lime, aqua, blue, magenta, red) !important;
  }

  .own-custom input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    opacity: 0;
    cursor: pointer;
  }

  .own-genre input {
    width: 9rem;
    min-height: var(--target);
    padding: 0 0.8rem;
    border: 1px solid var(--border);
    border-radius: var(--radius-pill);
    background: var(--surface);
    color: var(--text);
    font: inherit;
  }

  .more-pill {
    background: transparent;
    border: 1px dashed var(--border);
  }

  .manual {
    justify-content: center;
    color: var(--accent) !important;
    font-size: var(--text-sm);
    font-weight: 600;
  }

  /* Once a cover is picked, show it big: it's the reward. */
  .cover-tile.has-cover {
    width: 6.5rem;
    height: auto;
  }
</style>
