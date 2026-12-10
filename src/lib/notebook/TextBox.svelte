<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { HIGHLIGHTS, HIGHLIGHT_LABELS, PAGE_LIMITS, isAllQuote, isHex, mark, plainText, type Highlight, type Run, type TextBlock } from './page';
  import { getSelectionOffsets, readRuns, renderRuns, setSelectionOffsets } from './richtext';

  /** A text box on a page. Select text to highlight it or make it a quote. */
  interface Props {
    block: TextBlock;
    editing: boolean;
    label: string;
    onchange: (runs: Run[]) => void;
    ondone: () => void;
  }
  let { block, editing, label, onchange, ondone }: Props = $props();

  let el: HTMLDivElement;
  let range = $state<{ start: number; end: number } | null>(null);
  let message = $state('');

  onMount(() => renderRuns(el, untrack(() => block.runs)));

  // Redraw when the runs change from outside (not while typing in here).
  let last = '';
  $effect(() => {
    const key = JSON.stringify(block.runs);
    if (key === last) return;
    last = key;
    if (!el || (editing && document.activeElement === el)) return;
    renderRuns(el, block.runs);
  });

  // Only when writing starts: focus the box with the caret at the end.
  // (Reading the text is untracked, so saving it never steals focus back.)
  $effect(() => {
    if (editing) {
      untrack(() => {
        el.focus({ preventScroll: true });
        setSelectionOffsets(el, plainText(block.runs).length);
      });
    } else {
      range = null;
    }
  });

  function commit() {
    const runs = readRuns(el);
    if (plainText(runs).length > PAGE_LIMITS.text) {
      message = 'This box is full. Start a new one.';
      renderRuns(el, block.runs);
      return;
    }
    last = JSON.stringify(runs);
    onchange(runs);
  }

  function onSelection() {
    if (!editing) return;
    const r = getSelectionOffsets(el);
    range = r && r.end > r.start ? r : null;
  }

  function apply(change: { hl?: Highlight | null; q?: boolean }) {
    if (!range) return;
    const runs = mark(readRuns(el), range.start, range.end, change);
    renderRuns(el, runs);
    last = JSON.stringify(runs);
    onchange(runs);
    setSelectionOffsets(el, range.end);
    message = change.q === true ? 'Saved as a quote.' : change.q === false ? 'No longer a quote.' : change.hl ? 'Highlighted.' : 'Highlight removed.';
    range = null;
  }

  function onKeydown(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      commit();
      ondone();
    } else if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
      // A plain line break, not a new <div>.
      e.preventDefault();
      document.execCommand('insertLineBreak');
    }
  }

  function onPaste(e: ClipboardEvent) {
    // Plain text only: formatting and markup from elsewhere are dropped.
    e.preventDefault();
    const text = e.clipboardData?.getData('text/plain') ?? '';
    document.execCommand('insertText', false, text.slice(0, PAGE_LIMITS.text));
  }

  const allQuote = $derived(range ? isAllQuote(readRunsSafe(), range.start, range.end) : false);
  function readRunsSafe(): Run[] {
    return el ? readRuns(el) : block.runs;
  }
</script>

<svelte:document onselectionchange={onSelection} />

{#if editing && range}
  <div class="marker" role="toolbar" aria-label="Highlight selected text">
    {#each HIGHLIGHTS as h (h)}
      <button type="button" class={`swatch hl-${h}`} onpointerdown={(e) => e.preventDefault()} onclick={() => apply({ hl: h })}>
        <span class="visually-hidden">{HIGHLIGHT_LABELS[h]} highlight</span>
      </button>
    {/each}
    <button type="button" class="word" onpointerdown={(e) => e.preventDefault()} onclick={() => apply({ hl: null })}>Clear</button>
    <button type="button" class="word quote-btn" onpointerdown={(e) => e.preventDefault()} onclick={() => apply({ q: !allQuote })}>
      {allQuote ? 'Unquote' : '“ Quote'}
    </button>
  </div>
{/if}

<div
  bind:this={el}
  class={`text font-${block.font} size-${block.size} ${isHex(block.pen) ? '' : `pen-${block.pen}`}`}
  class:editing
  class:note={!!block.note}
  style:--ink={isHex(block.pen) ? block.pen : undefined}
  style:--note={block.note}
  style:text-align={block.align}
  contenteditable={editing ? 'true' : 'false'}
  role="textbox"
  aria-multiline="true"
  aria-label={label}
  tabindex={editing ? 0 : -1}
  spellcheck={editing}
  data-placeholder="Write anything…"
  oninput={commit}
  onblur={commit}
  onkeydown={onKeydown}
  onpaste={onPaste}
></div>
<span class="visually-hidden" role="status">{message}</span>

<style>
  .text {
    min-height: 1.4em;
    white-space: pre-wrap;
    overflow-wrap: break-word;
    outline: none;
    line-height: 1.35;
    color: var(--ink);
    cursor: inherit;
  }

  /* Sticky note behind the words. */
  .text.note {
    padding: 0.5em 0.6em;
    background: var(--note);
    border-radius: 2px;
    box-shadow: 0 3px 8px rgb(0 0 0 / 0.14);
    /* Black ink stays dark on a note, even on dark paper. */
    --pen-ink: #2b2620;
  }

  .text.editing {
    cursor: text;
    background: rgb(255 255 255 / 0.35);
    box-shadow: 0 0 0 2px var(--nb-focus);
    border-radius: 4px;
  }

  .text:empty::before {
    content: attr(data-placeholder);
    color: var(--ink-faint);
  }

  .marker {
    position: absolute;
    bottom: calc(100% + 6px);
    left: 0;
    z-index: 10;
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    padding: 4px;
    border-radius: 999px;
    background: #2b2620;
    box-shadow: 0 4px 14px rgb(0 0 0 / 0.25);
    transform: rotate(calc(-1 * var(--r, 0deg)));
    width: max-content;
    max-width: 90vw;
  }

  .marker button {
    min-width: 36px;
    min-height: 36px;
    border: 2px solid transparent;
    border-radius: 999px;
    cursor: pointer;
  }

  .marker button:focus-visible {
    outline: 3px solid #fff;
  }

  .swatch {
    background: var(--hl);
  }

  .word {
    padding: 0 10px;
    background: transparent;
    color: #fbf7ee;
    font: 600 14px/1 system-ui, sans-serif;
  }

  .quote-btn {
    font-family: Georgia, serif;
    font-style: italic;
  }
</style>
