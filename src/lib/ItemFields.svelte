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
  }
  let { form = $bindable(), errors, idPrefix, collapsible = true, detailsOpen = $bindable(false) }: Props = $props();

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

  .star.on {
    color: var(--type-album);
  }
</style>
