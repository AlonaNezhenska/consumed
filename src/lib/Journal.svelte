<script lang="ts">
  import { addJournalEntry, getItem, removeJournalEntry, restoreJournalEntry } from './db';
  import { onMount, tick } from 'svelte';
  import { journalFocus } from './journalFocus';
  import { LIMITS, type Item, type JournalEntry, type JournalKind } from './model';

  /** Notes, comments and quotes written along the way. */
  interface Props {
    item: Item;
    onchanged: (item: Item) => void;
  }
  let { item, onchanged }: Props = $props();

  let kind = $state<JournalKind>('note');
  let text = $state('');
  let place = $state('');
  let message = $state('');
  let busy = $state(false);
  let removed = $state.raw<JournalEntry | null>(null);
  let box = $state<HTMLTextAreaElement>();

  const entries = $derived([...(item.journal ?? [])].reverse());
  const when = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
  const placeLabel = $derived(item.type === 'book' || item.type === 'fanfiction' ? 'Page or chapter' : 'Episode or time');

  onMount(() => {
    if (journalFocus.id !== item.id) return;
    journalFocus.id = null;
    // After the router has restored scroll, bring the note box into view.
    void tick().then(() => requestAnimationFrame(() => {
      box?.scrollIntoView({ block: 'center' });
      box?.focus({ preventScroll: true });
    }));
  });

  async function refresh() {
    const fresh = await getItem(item.id);
    if (fresh) onchanged(fresh);
  }

  async function add(e: SubmitEvent) {
    e.preventDefault();
    if (busy) return;
    if (!text.trim()) {
      message = 'Write something first.';
      box?.focus();
      return;
    }
    busy = true;
    try {
      await addJournalEntry(item.id, { kind, text, place });
      text = '';
      place = '';
      removed = null;
      message = kind === 'quote' ? 'Quote saved.' : 'Note saved.';
      await refresh();
      box?.focus();
    } catch (err) {
      message = err instanceof Error && err.message.length < 80 ? err.message : "Couldn't save. Try again.";
    } finally {
      busy = false;
    }
  }

  async function remove(entry: JournalEntry) {
    await removeJournalEntry(item.id, entry.id);
    removed = $state.snapshot(entry);
    message = 'Deleted.';
    await refresh();
    box?.focus();
  }

  async function undo() {
    if (!removed) return;
    // A plain copy: IndexedDB can't store Svelte's reactive proxies.
    await restoreJournalEntry(item.id, $state.snapshot(removed));
    removed = null;
    message = 'Restored.';
    await refresh();
  }
</script>

<section class="journal" aria-labelledby="j-title">
  <h2 id="j-title">Notes and quotes <span class="count">{entries.length || ''}</span></h2>

  <form onsubmit={add} novalidate>
    <fieldset class="kinds">
      <legend class="visually-hidden">Kind</legend>
      <label class="kind"><input type="radio" name="j-kind" value="note" bind:group={kind} /> Note or comment</label>
      <label class="kind"><input type="radio" name="j-kind" value="quote" bind:group={kind} /> Quote</label>
    </fieldset>
    <label for="j-text" class="visually-hidden">{kind === 'quote' ? 'Quote' : 'Note'}</label>
    <textarea
      id="j-text"
      bind:this={box}
      bind:value={text}
      rows="3"
      maxlength={LIMITS.journalText}
      placeholder={kind === 'quote' ? 'Copy a line you want to keep' : 'What do you think so far?'}
    ></textarea>
    <div class="row">
      <div class="place">
        <label for="j-place">{placeLabel} <span class="opt">(optional)</span></label>
        <input id="j-place" bind:value={place} maxlength={LIMITS.journalPlace} autocomplete="off" />
      </div>
      <button type="submit" class="primary" disabled={busy}>Add {kind === 'quote' ? 'quote' : 'note'}</button>
    </div>
    <p class="status" role="status">
      {message}
      {#if removed}<button type="button" class="link" onclick={undo}>Undo<span class="visually-hidden"> delete</span></button>{/if}
    </p>
  </form>

  {#if entries.length}
    <ol class="entries">
      {#each entries as e (e.id)}
        <li class:quote={e.kind === 'quote'}>
          {#if e.kind === 'quote'}
            <blockquote>{e.text}</blockquote>
          {:else}
            <p class="text">{e.text}</p>
          {/if}
          <p class="meta">
            <span>{e.kind === 'quote' ? 'Quote' : 'Note'} · {when.format(e.at)}{e.place ? ` · ${e.place}` : ''}</span>
            <button type="button" class="link" onclick={() => remove(e)}>Delete<span class="visually-hidden"> this {e.kind}</span></button>
          </p>
        </li>
      {/each}
    </ol>
  {:else}
    <p class="empty">Nothing yet. Notes and quotes you add here stay with this {item.type === 'book' ? 'book' : 'item'}.</p>
  {/if}
</section>

<style>
  .journal {
    margin: var(--space-6) 0;
  }

  h2 {
    margin-bottom: var(--space-3);
    font-size: var(--text-lg);
  }

  .count {
    color: var(--text-muted);
    font-size: var(--text-sm);
    font-weight: 400;
  }

  .kinds {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-4);
    margin: 0 0 var(--space-2);
    padding: 0;
    border: 0;
  }

  .kind {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--target);
    cursor: pointer;
    font-weight: 600;
  }

  .kind input {
    width: 1.1rem;
    height: 1.1rem;
    margin: 0;
    accent-color: var(--accent);
  }

  textarea,
  .place input {
    width: 100%;
    min-height: var(--target);
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--bg);
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--space-3);
    margin-top: var(--space-2);
  }

  .place {
    flex: 1 1 10rem;
  }

  .place label {
    display: block;
    margin-bottom: var(--space-1);
    font-size: var(--text-sm);
    font-weight: 600;
  }

  .opt {
    color: var(--text-muted);
    font-weight: 400;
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

  .link {
    min-width: var(--target);
    padding: 0 var(--space-2);
    border: 0;
    background: none;
    color: var(--accent);
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  .status {
    min-height: 1.5em;
    margin: var(--space-1) 0 0;
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .entries {
    margin: var(--space-3) 0 0;
    padding: 0;
    list-style: none;
  }

  .entries li {
    padding: var(--space-3) var(--space-4);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
  }

  .entries li + li {
    margin-top: var(--space-2);
  }

  blockquote {
    margin: 0;
    padding-left: var(--space-3);
    border-left: 3px solid var(--accent);
    font-family: var(--font-serif, Georgia, serif);
    font-style: italic;
    white-space: pre-wrap;
  }

  .text {
    margin: 0;
    white-space: pre-wrap;
  }

  .meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    margin: var(--space-1) 0 0;
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .empty {
    color: var(--text-muted);
  }
</style>
