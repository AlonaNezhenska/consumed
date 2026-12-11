<script lang="ts">
  import { tick } from 'svelte';
  import { addItem, linkItems, listItems, setCover, ValidationError } from './db';
  import { ITEM_TYPES, TYPE_LABELS, today, validateItem, type FieldError, type Item, type ItemType } from './model';
  import { clearDraft, draftToInput, formErrors, hasContent, loadDraft, saveDraft, type Draft } from './draft';
  import ItemFields from './ItemFields.svelte';
  import MediaObject from './MediaObject.svelte';
  import FindPanel from './search/FindPanel.svelte';
  import { coverFor, getDetails } from './search/client';
  import { findCover } from './findCover';
  import { LINK_LABELS, type MediaResult, type RelationHint } from './search/types';
  import { findByHint, findDuplicate, hintKey, metaFromResult } from './meta';
  import { lookupSetting, setLookup } from './lookupSetting.svelte';
  import { GENRES } from './genres';

  interface Props {
    onsaved: (item: Item) => void;
  }
  let { onsaved }: Props = $props();

  const blank = (): Draft => ({
    type: 'book', title: '', creator: '', status: 'finished',
    dateFinished: today(), rating: null, note: '', tags: '',
    genre: '', audiobook: false, animated: false, pages: '', words: '', minutes: '', episodes: '', moods: [],
  });

  let dialog: HTMLDialogElement;
  let form = $state<Draft>(blank());
  let errors = $state<FieldError[]>([]);
  let restored = $state(false);
  let saving = $state(false);
  let detailsOpen = $state(false);
  let cover = $state<Blob | null>(null);

  /** Search first (when it's on), then the form. */
  let step = $state<'find' | 'form'>('form');
  let findText = $state('');
  let finder = $state<FindPanel>();
  /** The search result this is being added from, with its fuller details once they arrive. */
  let picked = $state<MediaResult | null>(null);
  let pickedUrl = $state<string | null>(null);
  let detailsBusy = $state(false);
  let library: Item[] = [];
  let duplicate = $state<Pick<Item, 'id' | 'type' | 'title'> | null>(null);
  let addAnyway = $state(false);
  /** Related titles: chosen to link (and add as Want if not in the library), or turned down. */
  let chosen = $state<Record<string, boolean>>({});
  let dismissed = $state<Record<string, boolean>>({});
  let showAllRelated = $state(false);
  let pickToken = 0;

  // Save the draft as it changes, so an accidental close loses nothing.
  $effect(() => {
    const snapshot = $state.snapshot(form);
    if (dialog?.open) saveDraft(snapshot);
  });

  const focusField = (field: string) => dialog.querySelector<HTMLElement>(`[data-field="${field}"]`)?.focus();

  /** Opens the sheet. `prefill` (from a shortcut or a shared link) wins over a saved draft. */
  export async function open(prefill?: Partial<Draft>) {
    if (dialog.open) return;
    const draft = prefill ? null : loadDraft();
    restored = draft !== null && hasContent(draft);
    form = restored && draft ? { ...blank(), ...draft, type: draft.type || 'book', status: draft.status || 'finished', dateFinished: draft.dateFinished || today() } : { ...blank(), ...prefill };
    detailsOpen = (restored || !!prefill) && !!(form.creator || form.note || form.tags || form.rating || form.status !== 'finished');
    errors = [];
    cover = null;
    resetPick();
    library = await listItems().catch(() => []);
    // Search first when it's on and nothing was already typed.
    step = lookupSetting.on && !prefill && !restored ? 'find' : 'form';
    findText = '';
    dialog.showModal();
    await tick();
    if (step === 'find') await finder?.focus();
    else focusField('title');
  }

  function resetPick() {
    pickToken++;
    picked = null;
    if (pickedUrl) URL.revokeObjectURL(pickedUrl);
    pickedUrl = null;
    duplicate = null;
    addAnyway = false;
    chosen = {};
    dismissed = {};
    showAllRelated = false;
    detailsBusy = false;
  }

  async function backToSearch() {
    findText = picked?.title ?? form.title;
    resetPick();
    step = 'find';
    await tick();
    await finder?.focus();
  }

  async function searchInstead() {
    if (!lookupSetting.on) setLookup(true);
    await backToSearch();
  }

  async function addManually(text: string, category: ItemType | null) {
    resetPick();
    form = { ...blank(), title: text, ...(category ? { type: category } : {}) };
    step = 'form';
    await tick();
    focusField('title');
  }

  const knownGenre = (g?: string) => (g && (GENRES as readonly string[]).includes(g) ? g : '');

  /** Fills the form from a result. Only empty fields, so nothing typed is overwritten. */
  function fill(r: MediaResult, onlyEmpty: boolean) {
    const set = <K extends keyof Draft>(k: K, v: Draft[K] | undefined) => {
      if (v === undefined || v === '' ) return;
      if (onlyEmpty && form[k] !== '' && form[k] !== false) return;
      form[k] = v;
    };
    set('title', r.title);
    set('creator', r.creator);
    set('genre', knownGenre(r.genre));
    for (const f of ['pages', 'words', 'minutes', 'episodes'] as const) if (r[f]) set(f, String(r[f]));
    if (r.audiobook && !onlyEmpty) form.audiobook = true;
    if (r.animated && (!onlyEmpty || !form.animated)) form.animated = true;
    if (r.tags?.length && !form.tags.trim()) form.tags = r.tags.join(', ');
  }

  async function pick(r: MediaResult) {
    resetPick();
    const mine = pickToken;
    picked = r;
    form = { ...blank(), type: r.category, status: 'finished' };
    fill(r, false);
    duplicate = findDuplicate(library, r) ?? null;
    step = 'form';
    await tick();
    focusField('title');
    detailsBusy = true;
    const [blob, full] = await Promise.all([
      coverFor(r).catch(() => null),
      getDetails(r).catch(() => null),
    ]);
    if (mine !== pickToken) return;
    detailsBusy = false;
    if (blob && !cover) {
      cover = blob;
      pickedUrl = URL.createObjectURL(blob);
    }
    if (full) {
      picked = { ...r, ...full, key: r.key, also: [...(r.also ?? []), ...(full.also ?? [])], relations: full.relations ?? r.relations };
      fill(picked, true);
      duplicate = duplicate ?? findDuplicate(library, picked) ?? null;
      if (!cover && (full.coverUrl || full.coverData)) {
        const b = await coverFor(full).catch(() => null);
        if (b && mine === pickToken && !cover) {
          cover = b;
          pickedUrl = URL.createObjectURL(b);
        }
      }
    }
  }

  const related = $derived.by(() => {
    const list = picked?.relations ?? [];
    const seen = new Set<string>();
    const ORDER = ['part_of', 'has_part', 'prequel', 'sequel', 'spinoff', 'adapted_as', 'adaptation_of', 'same_universe', 'related'];
    const sameKind = (h: RelationHint) => (h.category === picked?.category ? 0 : 1);
    return list
      .filter((h) => {
        const k = hintKey(h);
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      .map((h, i) => ({ h, i }))
      .sort((a, b) => sameKind(a.h) - sameKind(b.h) || ORDER.indexOf(a.h.kind) - ORDER.indexOf(b.h.kind) || a.h.title.localeCompare(b.h.title, undefined, { numeric: true }) || a.i - b.i)
      .map(({ h }) => h);
  });
  const visibleRelated = $derived(showAllRelated ? related : related.slice(0, 6));
  const owned = (h: RelationHint) => findByHint(library, h);
  /** For ones not in the library yet: on the Want list, or already finished. */
  let addAs = $state<Record<string, 'want' | 'finished'>>({});
  const toggle = (h: RelationHint) => {
    const k = hintKey(h);
    chosen = { ...chosen, [k]: !chosen[k] };
    if (chosen[k]) dismissed = { ...dismissed, [k]: false };
  };
  const dismiss = (h: RelationHint) => {
    const k = hintKey(h);
    dismissed = { ...dismissed, [k]: !dismissed[k] };
    if (dismissed[k]) chosen = { ...chosen, [k]: false };
  };

  /** Links the new item to the related titles you chose; ones not in your library are added to Want. */
  async function addRelated(item: Item) {
    for (const h of related) {
      if (!chosen[hintKey(h)]) continue;
      try {
        let other = findByHint(library, h);
        if (!other) {
          const type = h.category && (ITEM_TYPES as readonly string[]).includes(h.category) ? h.category : item.type;
          const found = await findCover({ title: h.title, category: type, provider: h.provider, providerId: h.providerId, coverUrl: h.coverUrl, released: h.released });
          other = await addItem({
            type, title: h.title, status: addAs[hintKey(h)] ?? 'want', dateFinished: today(), ...(found.creator ? { creator: found.creator } : {}), ...(found.genre ? { genre: found.genre } : {}), ...(found.animated ? { animated: true } : {}),
            meta: h.provider && h.providerId ? { source: { provider: h.provider, id: h.providerId }, ...(h.released ? { released: h.released } : {}) } : h.released ? { released: h.released } : undefined,
          });
          if (found.cover) await setCover(other.id, found.cover).catch(() => {});
          library = [...library, other as Item];
        }
        await linkItems(item.id, other.id, h.kind);
      } catch {
        // One related title failing never undoes the item itself.
      }
    }
  }

  function close() {
    dialog.close();
  }

  function discardDraft() {
    clearDraft();
    form = blank();
    restored = false;
    detailsOpen = false;
    errors = [];
    focusField('title');
  }

  async function focusFirstError() {
    await tick();
    const first = errors[0];
    if (!first) return;
    if (['creator', 'status', 'rating', 'note', 'tags'].includes(first.field)) detailsOpen = true;
    await tick();
    focusField(first.field);
  }

  const input = () => {
    const base = draftToInput(form);
    if (!picked) return base;
    const meta = metaFromResult(picked);
    const off = related.filter((h) => dismissed[hintKey(h)]).map(hintKey);
    return { ...base, meta: { ...meta, ...(off.length ? { dismissed: off } : {}) } };
  };

  async function save(event?: SubmitEvent) {
    event?.preventDefault();
    if (saving) return;
    if (step === 'find') return;
    if (duplicate && !addAnyway) {
      errors = [];
      await tick();
      dialog.querySelector<HTMLElement>('[data-field="dup"]')?.focus();
      return;
    }
    const check = validateItem(input());
    const required = formErrors(form);
    if (!check.ok || required.length) {
      errors = [...(check.ok ? [] : check.errors), ...required];
      await focusFirstError();
      return;
    }
    saving = true;
    try {
      const item = await addItem(input());
      await addRelated(item);
      if (cover) {
        // A cover that fails to store never blocks saving the item.
        await setCover(item.id, cover).then(() => (item.cover = cover ?? undefined)).catch(() => {});
      }
      clearDraft();
      errors = [];
      close();
      onsaved(item);
    } catch (err) {
      if (err instanceof ValidationError) {
        errors = err.errors;
        await focusFirstError();
      } else {
        errors = [{ field: 'title', message: "Couldn't save. Your draft is kept; try again." }];
      }
    } finally {
      saving = false;
    }
  }

  function onKeydown(e: KeyboardEvent) {
    // Ctrl/Cmd + Enter saves from anywhere, including the note field.
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      void save();
    }
  }

  // Clicking the dimmed backdrop closes the sheet (the draft is kept).
  function onDialogClick(e: MouseEvent) {
    if (e.target === dialog) close();
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog bind:this={dialog} aria-labelledby="add-heading" onclick={onDialogClick} onkeydown={onKeydown}>
  <form class="sheet" onsubmit={save} novalidate>
    <header class="sheet-head">
      <button type="button" class="ghost" onclick={close}>Cancel</button>
      <h2 id="add-heading">Add</h2>
      {#if step === 'form'}
        <button type="submit" class="primary" disabled={saving}>Add to shelf</button>
      {:else}
        <span class="head-space"></span>
      {/if}
    </header>

    {#if step === 'find'}
      <FindPanel bind:this={finder} initial={findText} onpick={pick} onmanual={addManually} />
    {:else}
    {#if picked}
      <section class="preview" aria-label="Found">
        <span class="p-thing">
          <MediaObject type={picked.category} title={picked.title} src={pickedUrl ?? undefined} audiobook={picked.audiobook} seed={picked.key} />
        </span>
        <div class="p-what">
          <p class="p-title">{picked.title}</p>
          {#if picked.creator}<p class="p-line">{picked.creator}</p>{/if}
          <p class="p-line">{[picked.subcategory ?? TYPE_LABELS[picked.category], picked.released?.slice(0, 4), picked.publisher].filter(Boolean).join(' · ')}</p>
          {#if picked.altTitles?.length}<p class="p-line">Also known as {picked.altTitles.join(', ')}</p>{/if}
          {#if picked.description}<p class="p-desc">{picked.description}</p>{/if}
          {#if picked.genres?.length}<p class="p-tags">{#each picked.genres.slice(0, 6) as g (g)}<span>{g}</span>{/each}</p>{/if}
          <p class="p-src">
            {#if detailsBusy}Getting the details…{:else}Details below are yours to change; the original is kept.{/if}
            {#if picked.url}<a href={picked.url} target="_blank" rel="noopener noreferrer">View source</a>{/if}
          </p>
          <button type="button" class="link" onclick={backToSearch}>Not this one</button>
        </div>
      </section>

      {#if duplicate}
        <div class="dup" role="alert" tabindex="-1" data-field="dup">
          <p>You already have <strong>{duplicate.title}</strong> ({TYPE_LABELS[duplicate.type].toLowerCase()}).</p>
          <label><input type="checkbox" bind:checked={addAnyway} /> Add it again anyway</label>
        </div>
      {/if}
    {:else if !restored}
      <div class="search-offer">
        <p>{lookupSetting.on ? 'Search books, films, shows, games, podcasts and papers to fill this in.' : 'Search for it to fill in the details and cover? Only what you type is sent.'}</p>
        <button type="button" class="link" onclick={searchInstead}>{lookupSetting.on ? 'Search instead' : 'Turn on search'}</button>
      </div>
    {/if}

    {#if restored}
      <p class="restored">
        Your unsaved draft is back.
        <button type="button" class="link" onclick={discardDraft}>Discard it</button>
      </p>
    {/if}

    <ItemFields bind:form bind:detailsOpen bind:cover {errors} idPrefix="add" suggest={false} />

    {#if related.length}
      <section class="related" aria-labelledby="rel-heading">
        <h3 id="rel-heading">Related</h3>
        <p class="hint">Pick any to link to this one. Ones you don't have yet are added too: choose Want or Finished for each. Nothing is merged.</p>
        <ul>
          {#each visibleRelated as h (hintKey(h))}
            {@const k = hintKey(h)}
            {@const have = owned(h)}
            <li class:off={dismissed[k]}>
              <label class="rel-pick">
                <input type="checkbox" checked={!!chosen[k]} onchange={() => toggle(h)} disabled={dismissed[k]} />
                <span>
                  <span class="rel-kind">{LINK_LABELS[h.kind]}</span>
                  <span class="rel-title">{h.title}</span>
                  <span class="rel-meta">{[h.category ? TYPE_LABELS[h.category] : '', h.released?.slice(0, 4), have ? 'in your library' : ''].filter(Boolean).join(' · ')}</span>
                </span>
              </label>
              {#if chosen[k] && !have && !dismissed[k]}
                <span class="rel-as" role="radiogroup" aria-label={`Add ${h.title} as`}>
                  {#each [['want', 'Want'], ['finished', 'Finished']] as const as [v, label] (v)}
                    <button type="button" role="radio" aria-checked={(addAs[k] ?? 'want') === v} onclick={() => (addAs = { ...addAs, [k]: v })}>{label}</button>
                  {/each}
                </span>
              {/if}
              <button type="button" class="rel-x" aria-pressed={!!dismissed[k]} aria-label={dismissed[k] ? `Suggest ${h.title} again` : `Not related: ${h.title}`} onclick={() => dismiss(h)}>{dismissed[k] ? '↺' : '✕'}</button>
            </li>
          {/each}
        </ul>
        {#if related.length > 6}
          <button type="button" class="link" onclick={() => (showAllRelated = !showAllRelated)}>{showAllRelated ? 'Fewer' : `All ${related.length}`}</button>
        {/if}
      </section>
    {/if}
    {/if}
  </form>
</dialog>

<style>
  .rel-as {
    display: inline-flex;
    flex: none;
    align-self: center;
    padding: 2px;
    border-radius: var(--radius-pill);
    background: var(--surface-2);
  }

  .rel-as button {
    min-height: 2.25rem;
    padding: 0 0.7rem;
    border: 0;
    border-radius: var(--radius-pill);
    background: none;
    color: var(--text);
    font-size: var(--text-sm);
    cursor: pointer;
  }

  .rel-as button[aria-checked='true'] {
    background: var(--surface);
    box-shadow: 0 1px 3px rgb(0 0 0 / 0.15);
    font-weight: 700;
  }

  dialog {
    width: 100%;
    max-width: 46rem;
    max-height: 92dvh;
    margin: auto auto 0;
    padding: 0;
    border: 0;
    border-radius: var(--radius-lg) var(--radius-lg) 0 0;
    background: var(--surface);
    color: var(--text);
    box-shadow: var(--shadow);
  }

  dialog[open] {
    animation: up var(--duration) var(--ease);
  }

  dialog::backdrop {
    background: rgb(20 14 10 / 0.45);
  }

  @media (min-width: 40rem) {
    dialog {
      margin: auto;
      border-radius: var(--radius-lg);
    }
  }

  @keyframes up {
    from { transform: translateY(2rem); opacity: 0; }
  }

  .sheet {
    padding: 0 var(--space-4) calc(var(--space-5) + env(safe-area-inset-bottom));
  }

  .sheet-head {
    position: sticky;
    top: 0;
    z-index: 1;
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin: 0 calc(-1 * var(--space-4)) var(--space-3);
    padding: var(--space-2) var(--space-2);
    background: var(--surface);
    border-bottom: 1px solid var(--border);
  }

  .sheet-head h2 {
    font-size: var(--text-lg);
  }

  button {
    min-height: var(--target);
    cursor: pointer;
  }

  .primary {
    padding: 0 var(--space-5);
    border: 0;
    border-radius: var(--radius-pill);
    background: var(--accent);
    color: var(--accent-text);
    font-weight: 700;
  }

  .primary:disabled {
    opacity: 0.6;
  }

  .ghost {
    padding: 0 var(--space-3);
    border: 0;
    background: transparent;
    color: var(--accent);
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

  .head-space {
    width: 5rem;
  }

  .preview {
    display: flex;
    gap: var(--space-4);
    margin-bottom: var(--space-3);
    padding: var(--space-3);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
  }

  .p-thing {
    flex: none;
    display: flex;
    align-items: flex-end;
    width: 6rem;
    padding-bottom: 4px;
    border-bottom: 5px solid color-mix(in srgb, var(--text) 25%, transparent);
  }

  .p-what {
    min-width: 0;
  }

  .p-what p {
    margin: 0 0 0.2rem;
  }

  .p-title {
    font-family: var(--font-serif, Georgia, serif);
    font-size: var(--text-lg);
    font-weight: 700;
    line-height: 1.2;
  }

  .p-line,
  .p-src {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .p-src a {
    margin-left: 0.3rem;
    color: var(--accent);
  }

  .p-desc {
    max-height: 7.5em;
    overflow: auto;
    font-size: var(--text-sm);
    line-height: 1.4;
  }

  .p-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
  }

  .p-tags span {
    padding: 0.05rem 0.45rem;
    border-radius: var(--radius-pill);
    background: var(--surface);
    font-size: 0.72rem;
  }

  .dup,
  .search-offer {
    margin: 0 0 var(--space-3);
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-sm);
    font-size: var(--text-sm);
  }

  .dup {
    border: 2px solid var(--warning, #b7791f);
    background: color-mix(in srgb, var(--warning, #b7791f) 12%, var(--surface));
  }

  .dup p,
  .search-offer p {
    margin: 0 0 0.2rem;
  }

  .dup label {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    min-height: var(--target);
  }

  .search-offer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    background: var(--surface-2);
  }

  .search-offer p {
    flex: 1 1 14rem;
  }

  .related {
    margin-top: var(--space-4);
  }

  .related h3 {
    margin: 0;
    font-size: var(--text-md, 1rem);
  }

  .related .hint {
    margin: 0.2rem 0 var(--space-2);
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .related ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .related li {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    border-bottom: 1px solid var(--border);
  }

  .related li.off .rel-pick {
    opacity: 0.45;
    text-decoration: line-through;
  }

  .rel-pick {
    flex: 1;
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--target);
    padding: 0.3rem 0;
    cursor: pointer;
  }

  .rel-pick > span {
    display: flex;
    flex-direction: column;
  }

  .rel-kind {
    color: var(--text-muted);
    font-size: 0.7rem;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .rel-title {
    font-weight: 600;
  }

  .rel-meta {
    color: var(--text-muted);
    font-size: 0.75rem;
  }

  .rel-x {
    min-width: var(--target);
    border: 0;
    background: none;
    color: var(--text-muted);
  }

  .restored {
    margin: 0 0 var(--space-3);
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    font-size: var(--text-sm);
  }

</style>
