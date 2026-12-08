<script lang="ts">
  import { tick } from 'svelte';
  import { addItem, setCover, ValidationError } from './db';
  import { today, validateItem, type FieldError, type Item } from './model';
  import { clearDraft, draftToInput, hasContent, loadDraft, saveDraft, type Draft } from './draft';
  import ItemFields from './ItemFields.svelte';

  interface Props {
    onsaved: (item: Item) => void;
  }
  let { onsaved }: Props = $props();

  const blank = (): Draft => ({
    type: 'book', title: '', creator: '', status: 'finished',
    dateFinished: today(), rating: null, note: '', tags: '',
    genre: '', audiobook: false, pages: '', words: '', minutes: '', episodes: '',
  });

  let dialog: HTMLDialogElement;
  let form = $state<Draft>(blank());
  let errors = $state<FieldError[]>([]);
  let restored = $state(false);
  let saving = $state(false);
  let detailsOpen = $state(false);
  let cover = $state<Blob | null>(null);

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
    dialog.showModal();
    await tick();
    focusField('title');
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

  async function save(event?: SubmitEvent) {
    event?.preventDefault();
    if (saving) return;
    const check = validateItem(draftToInput(form));
    if (!check.ok) {
      errors = check.errors;
      await focusFirstError();
      return;
    }
    saving = true;
    try {
      const item = await addItem(draftToInput(form));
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
      <button type="submit" class="primary" disabled={saving}>Add to shelf</button>
    </header>

    {#if restored}
      <p class="restored">
        Your unsaved draft is back.
        <button type="button" class="link" onclick={discardDraft}>Discard it</button>
      </p>
    {/if}

    <ItemFields bind:form bind:detailsOpen bind:cover {errors} idPrefix="add" />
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
    min-height: var(--target);
    min-width: var(--target);
    padding: 0 var(--space-2);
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

</style>
