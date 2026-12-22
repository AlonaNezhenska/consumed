<script module lang="ts">
  import type { Highlight as Hl } from './page';

  /** Words are selected: what can be done with them. */
  export interface Marks {
    quoted: boolean;
    apply: (change: { hl?: Hl | null; q?: boolean }) => void;
  }
</script>

<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { PAGE_LIMITS, isAllQuote, isHex, mark, plainText, type Highlight, type Run, type TextBlock } from './page';
  import { getSelectionOffsets, readRuns, renderRuns, setSelectionOffsets } from './richtext';

  /** A text box on a page. Select text and `onmarks` offers highlighting and quoting. */
  interface Props {
    block: TextBlock;
    editing: boolean;
    label: string;
    onchange: (runs: Run[]) => void;
    ondone: () => void;
    version?: number;
    onmarks?: (m: Marks | null) => void;
  }
  let { block, editing, label, onchange, ondone, version = 0, onmarks = () => {} }: Props = $props();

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
    const key = JSON.stringify(runs);
    if (key === last) return;
    last = key;
    onchange(runs);
  }

  // Undo while writing: show the text as it was, caret at the end.
  let seen = untrack(() => version);
  $effect(() => {
    if (version === seen) return;
    seen = version;
    untrack(() => {
      last = JSON.stringify(block.runs);
      renderRuns(el, block.runs);
      if (editing) setSelectionOffsets(el, plainText(block.runs).length);
    });
  });

  $effect(() => {
    if (!editing) return;
    const m = range ? { quoted: allQuote, apply } : null;
    untrack(() => onmarks(m));
    return () => untrack(() => onmarks(null));
  });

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
</style>
