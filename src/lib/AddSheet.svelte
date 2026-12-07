<script lang="ts">
  import { tick } from 'svelte';
  import { addItem, ValidationError } from './db';
  import {
    ITEM_STATUSES,
    ITEM_TYPES,
    LIMITS,
    STATUS_LABELS,
    TYPE_LABELS,
    parseTags,
    today,
    validateItem,
    yesterday,
    type FieldError,
    type Item,
    type ItemInput,
  } from './model';
  import { clearDraft, hasContent, loadDraft, saveDraft, type Draft } from './draft';

  interface Props {
    onsaved: (item: Item) => void;
  }
  let { onsaved }: Props = $props();

  const TYPE_ICONS: Record<string, string> = {
    book: '📖', movie: '🎬', series: '📺', podcast: '🎧', article: '📰',
    game: '🎮', album: '💿', course: '🎓', other: '✨',
  };

  const blank = (): Draft => ({
    type: 'book', title: '', creator: '', status: 'finished',
    dateFinished: today(), rating: null, note: '', tags: '',
  });

  let dialog: HTMLDialogElement;
  let titleInput: HTMLInputElement;
  let form = $state<Draft>(blank());
  let errors = $state<FieldError[]>([]);
  let restored = $state(false);
  let saving = $state(false);
  let detailsOpen = $state(false);

  const errorFor = (field: string) => errors.find((e) => e.field === field)?.message;
  const futureWarning = $derived(form.dateFinished > today() ? 'This date is in the future.' : '');

  // Save the draft as it changes, so an accidental close loses nothing.
  $effect(() => {
    const snapshot = $state.snapshot(form);
    if (dialog?.open) saveDraft(snapshot);
  });

  export async function open() {
    if (dialog.open) return;
    const draft = loadDraft();
    restored = draft !== null && hasContent(draft);
    form = restored && draft ? { ...blank(), ...draft, type: draft.type || 'book', status: draft.status || 'finished', dateFinished: draft.dateFinished || today() } : blank();
    detailsOpen = restored && !!(form.creator || form.note || form.tags || form.rating || form.status !== 'finished');
    errors = [];
    dialog.showModal();
    await tick();
    titleInput.focus();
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
    titleInput.focus();
  }

  function toInput(): ItemInput {
    return {
      type: form.type,
      title: form.title,
      creator: form.creator,
      status: form.status,
      dateFinished: form.dateFinished,
      rating: form.rating ?? undefined,
      note: form.note,
      tags: parseTags(form.tags),
    };
  }

  async function focusFirstError() {
    await tick();
    const first = errors[0];
    if (!first) return;
    if (['creator', 'status', 'rating', 'note', 'tags'].includes(first.field)) detailsOpen = true;
    await tick();
    dialog.querySelector<HTMLElement>(`[data-field="${first.field}"]`)?.focus();
  }

  async function save(event?: SubmitEvent) {
    event?.preventDefault();
    if (saving) return;
    const check = validateItem(toInput());
    if (!check.ok) {
      errors = check.errors;
      await focusFirstError();
      return;
    }
    saving = true;
    try {
      const item = await addItem(toInput());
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
<dialog bind:this={dialog} aria-labelledby="add-title" onclick={onDialogClick} onkeydown={onKeydown}>
  <form class="sheet" onsubmit={save} novalidate>
    <header class="sheet-head">
      <button type="button" class="ghost" onclick={close}>Cancel</button>
      <h2 id="add-title">Add</h2>
      <button type="submit" class="primary" disabled={saving}>Save</button>
    </header>

    {#if restored}
      <p class="restored">
        Your unsaved draft is back.
        <button type="button" class="link" onclick={discardDraft}>Discard it</button>
      </p>
    {/if}

    <div class="field">
      <label for="f-title">Title</label>
      <input
        id="f-title"
        data-field="title"
        bind:this={titleInput}
        bind:value={form.title}
        maxlength={LIMITS.title + 50}
        autocomplete="off"
        enterkeyhint="done"
        aria-invalid={errorFor('title') ? 'true' : undefined}
        aria-describedby={errorFor('title') ? 'e-title' : undefined}
        placeholder="What did you finish?"
      />
      {#if errorFor('title')}<p class="error" id="e-title">{errorFor('title')}</p>{/if}
    </div>

    <fieldset class="field" data-field="type" tabindex="-1">
      <legend>Type</legend>
      <div class="chips">
        {#each ITEM_TYPES as t (t)}
          <label class="chip" style:--chip={`var(--type-${t})`}>
            <input type="radio" name="type" value={t} bind:group={form.type} />
            <span aria-hidden="true">{TYPE_ICONS[t]}</span>
            {TYPE_LABELS[t]}
          </label>
        {/each}
      </div>
      {#if errorFor('type')}<p class="error">{errorFor('type')}</p>{/if}
    </fieldset>

    <fieldset class="field">
      <legend>When</legend>
      <div class="when">
        <button type="button" class="chip-btn" aria-pressed={form.dateFinished === today()} onclick={() => (form.dateFinished = today())}>Today</button>
        <button type="button" class="chip-btn" aria-pressed={form.dateFinished === yesterday()} onclick={() => (form.dateFinished = yesterday())}>Yesterday</button>
        <label class="visually-hidden" for="f-date">Date</label>
        <input
          id="f-date"
          type="date"
          data-field="dateFinished"
          bind:value={form.dateFinished}
          aria-invalid={errorFor('dateFinished') ? 'true' : undefined}
          aria-describedby="e-date"
        />
      </div>
      <p class={errorFor('dateFinished') ? 'error' : 'hint'} id="e-date">{errorFor('dateFinished') ?? futureWarning}</p>
    </fieldset>

    <details bind:open={detailsOpen}>
      <summary>More details</summary>

      <div class="field">
        <label for="f-creator">By</label>
        <input id="f-creator" data-field="creator" bind:value={form.creator} autocomplete="off" placeholder="Author, director, host" />
        {#if errorFor('creator')}<p class="error">{errorFor('creator')}</p>{/if}
      </div>

      <div class="field">
        <label for="f-status">Status</label>
        <select id="f-status" data-field="status" bind:value={form.status}>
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
              <input type="radio" name="rating" value={n} bind:group={form.rating} />
              <span aria-hidden="true">★</span>
              <span class="visually-hidden">{n} of 5</span>
            </label>
          {/each}
          {#if form.rating !== null}
            <button type="button" class="link" onclick={() => (form.rating = null)}>Clear</button>
          {/if}
        </div>
      </fieldset>

      <div class="field">
        <label for="f-tags">Tags</label>
        <input id="f-tags" data-field="tags" bind:value={form.tags} autocomplete="off" placeholder="sci-fi, Rome" aria-describedby="h-tags" />
        <p class="hint" id="h-tags">Separate with commas.</p>
        {#if errorFor('tags')}<p class="error">{errorFor('tags')}</p>{/if}
      </div>

      <div class="field">
        <label for="f-note">Note</label>
        <textarea id="f-note" data-field="note" bind:value={form.note} rows="3"></textarea>
        {#if errorFor('note')}<p class="error">{errorFor('note')}</p>{/if}
      </div>
    </details>
  </form>
</dialog>

<style>
  dialog {
    width: 100%;
    max-width: 34rem;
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
    min-height: auto;
    padding: var(--space-1);
    border: 0;
    background: none;
    color: var(--accent);
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  .restored {
    margin: 0 0 var(--space-3);
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    font-size: var(--text-sm);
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

  input:not([type='radio']),
  select,
  textarea {
    width: 100%;
    min-height: var(--target);
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--bg);
  }

  #f-title {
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

  .star.on {
    color: var(--type-album);
  }
</style>
