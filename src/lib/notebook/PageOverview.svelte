<script lang="ts" generics="T extends { page: Page; label: string; group?: string }">
  import { onMount, tick } from 'svelte';
  import { fold } from '../library';
  import PageCanvas from './PageCanvas.svelte';
  import { pageText, type Page } from './page';

  /**
   * Every page as a small picture: find one, jump to it, and (in a notebook
   * you're editing) put pages in another order, copy or delete them.
   */
  interface Props {
    entries: T[];
    current: number;
    /** Start in the search box. */
    search?: boolean;
    /** What can be searched, for the box's label. */
    placeholder: string;
    onopen: (i: number) => void;
    onmove?: (from: number, to: number) => void;
    onduplicate?: (i: number) => void;
    ondelete?: (i: number) => void;
    /** After a change, with Undo. */
    canUndo?: boolean;
    onundo?: () => void;
    message?: string;
    /** Choosing where something goes: what to ask, and what a new page does. */
    title?: string;
    onnew?: () => void;
    onclose: () => void;
  }
  let { entries, current, search = false, placeholder, onopen, onmove, onduplicate, ondelete, canUndo = false, onundo, message = '', title = 'All pages', onnew, onclose }: Props = $props();

  const FEW = 60;
  let dialog = $state<HTMLDialogElement>();
  let box = $state<HTMLInputElement>();
  let list = $state<HTMLOListElement>();
  let query = $state('');
  let limit = $state(FEW);
  let menu = $state<string | null>(null);

  onMount(() => {
    limit = Math.max(FEW, current + 12);
    dialog?.showModal();
    void tick().then(() => {
      if (search) box?.focus();
      list?.querySelector('[aria-current]')?.scrollIntoView({ block: 'center' });
    });
  });

  /** The words around what was found. */
  function around(text: string, words: string[]): string {
    const flat = text.replace(/\s+/g, ' ');
    const at = fold(flat).indexOf(words[0] ?? '');
    if (at < 0) return '';
    const from = at < 20 ? 0 : flat.lastIndexOf(' ', at - 12) + 1; // from the start of a word
    return `${from ? '…' : ''}${flat.slice(from, from + 70)}${from + 70 < flat.length ? '…' : ''}`;
  }

  const found = $derived.by(() => {
    const words = fold(query.trim()).split(/\s+/).filter(Boolean);
    return entries.flatMap((e, i) => {
      if (!words.length) return [{ e, i, snippet: '' }];
      const text = pageText(e.page);
      const all = fold(`${e.group ?? ''} ${text}`);
      return words.every((w) => all.includes(w)) ? [{ e, i, snippet: around(text, words) }] : [];
    });
  });
  const shown = $derived(found.slice(0, limit));
  const canMove = $derived(!!onmove && !query.trim() && entries.length > 1);

  // --- Dragging a page by its handle, with a mouse or a finger ---
  let dragging = $state<number | null>(null);
  let over = $state<number | null>(null);
  function grab(e: PointerEvent, i: number) {
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragging = over = i;
    menu = null;
  }
  function drag(e: PointerEvent) {
    if (dragging === null) return;
    const at = document.elementsFromPoint(e.clientX, e.clientY).map((x) => x.closest<HTMLElement>('[data-page]')).find(Boolean);
    if (at) over = Number(at.dataset.page);
    // Near the top or bottom, the list moves along.
    const r = dialog!.getBoundingClientRect();
    if (e.clientY < r.top + 70) dialog!.scrollBy(0, -14);
    else if (e.clientY > r.bottom - 70) dialog!.scrollBy(0, 14);
  }
  function drop(e: PointerEvent) {
    const [from, to] = [dragging, over];
    dragging = over = null;
    if (e.type === 'pointerup' && from !== null && to !== null && from !== to) onmove?.(from, to);
  }
</script>

<dialog bind:this={dialog} class="overview nb-ui" aria-labelledby="overview-title" oncancel={(e) => { e.preventDefault(); onclose(); }}>
  <header>
    <h2 id="overview-title">{title}</h2>
    {#if onnew}<button type="button" onclick={onnew}>New page</button>{/if}
    {#if canUndo}<button type="button" onclick={onundo}>Undo</button>{/if}
    <button type="button" class="primary" onclick={onclose}>{onnew ? 'Cancel' : 'Done'}</button>
    <input bind:this={box} type="search" bind:value={query} {placeholder} aria-label={placeholder} />
  </header>
  <p class="note" role="status">{query.trim() ? (found.length ? `${found.length} ${found.length === 1 ? 'page' : 'pages'} found` : 'No page with those words.') : message}</p>

  <ol bind:this={list}>
    {#each shown as { e, i, snippet }, n (e.page.id)}
      {#if e.group && e.group !== shown[n - 1]?.e.group}<li class="group"><h3>{e.group}</h3></li>{/if}
      <li class="item" class:dragging={dragging === i} class:before={dragging !== null && over === i && i < dragging} class:after={dragging !== null && over === i && i > dragging} data-page={i}>
        <!-- The button lies over the picture, so the page's own words aren't part of its name. -->
        <div class="thumb" class:here={i === current}>
          <div class="nb" inert aria-hidden="true"><PageCanvas page={e.page} label="" /></div>
          <button type="button" class="go" aria-current={i === current ? 'page' : undefined} aria-label={`Go to ${e.label}`} onclick={() => onopen(i)}></button>
        </div>
        <div class="under">
          {#if canMove}
            <!-- The same as Move earlier and Move later in the menu, by dragging. -->
            <span class="grip" role="presentation" title="Drag to move" onpointerdown={(ev) => grab(ev, i)} onpointermove={drag} onpointerup={drop} onpointercancel={drop}>⠿</span>
          {/if}
          <span class="n">{e.label.replace(/^.*, page/, 'Page').replace(/^page/, 'Page')}</span>
          {#if onmove}
            <button type="button" class="plain" aria-expanded={menu === e.page.id} onclick={() => (menu = menu === e.page.id ? null : e.page.id)}>
              <span aria-hidden="true">⋯</span><span class="visually-hidden">Options for {e.label}</span>
            </button>
          {/if}
        </div>
        {#if snippet}<p class="snippet">{snippet}</p>{/if}
        {#if menu === e.page.id}
          <div class="menu" role="group" aria-label={`Options for ${e.label}`}>
            {#if !query.trim()}
              <button type="button" disabled={i === 0} onclick={() => onmove?.(i, i - 1)}>Move earlier</button>
              <button type="button" disabled={i === entries.length - 1} onclick={() => onmove?.(i, i + 1)}>Move later</button>
            {/if}
            <button type="button" onclick={() => { menu = null; onduplicate?.(i); }}>Duplicate</button>
            <button type="button" class="danger" onclick={() => { menu = null; ondelete?.(i); }}>Delete</button>
          </div>
        {/if}
      </li>
    {/each}
  </ol>
  {#if found.length > limit}<div class="controls"><button type="button" onclick={() => (limit += FEW)}>Show more pages</button></div>{/if}
</dialog>

<style>
  .overview {
    width: min(56rem, calc(100vw - 1rem));
    max-width: none;
    height: calc(100dvh - 1rem);
    max-height: 52rem;
    margin: auto;
    padding: 0 var(--space-4) var(--space-4);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
    color: var(--text);
  }

  .overview::backdrop {
    background: rgb(0 0 0 / 0.55);
  }

  header {
    position: sticky;
    top: 0;
    z-index: 5;
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
    padding: var(--space-3) 0 var(--space-2);
    background: var(--surface);
  }

  h2 {
    flex: 1;
    margin: 0;
    font-size: var(--text-lg);
  }

  input {
    flex: 1 1 100%;
    min-width: 0;
    min-height: var(--target);
    padding: 0 var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-pill);
    background: var(--bg);
    color: var(--text);
    font: inherit;
  }

  .note {
    min-height: 1.4em;
    margin: 0 0 var(--space-2);
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  ol {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(8.5rem, 42%), 1fr));
    gap: var(--space-4) var(--space-3);
    margin: 0 0 var(--space-4);
    padding: 3px;
    list-style: none;
  }

  .group {
    grid-column: 1 / -1;
  }

  h3 {
    margin: var(--space-2) 0 0;
    font-size: var(--text-md);
    overflow-wrap: anywhere;
  }

  .item {
    position: relative;
    min-width: 0;
  }

  .item.dragging {
    opacity: 0.4;
  }

  .item.before::before,
  .item.after::before {
    content: '';
    position: absolute;
    top: 0;
    bottom: 2.75rem;
    width: 4px;
    border-radius: 2px;
    background: var(--accent);
  }

  .item.before::before {
    left: calc(var(--space-3) / -2 - 2px);
  }

  .item.after::before {
    right: calc(var(--space-3) / -2 - 2px);
  }

  .thumb {
    position: relative;
    overflow: hidden;
    border-radius: 4px;
    content-visibility: auto;
    contain-intrinsic-size: auto 9rem auto 12rem;
  }

  .thumb.here {
    box-shadow: 0 0 0 3px var(--accent);
  }

  .item .go {
    position: absolute;
    inset: 0;
    z-index: 1;
    width: 100%;
    height: 100%;
    border: 0;
    border-radius: 4px;
    background: transparent;
  }

  .go:focus-visible {
    outline: 3px solid var(--focus);
    outline-offset: -3px;
  }

  .thumb .nb {
    isolation: isolate;
  }

  .under {
    display: flex;
    align-items: center;
    min-height: var(--target);
  }

  .n {
    flex: 1;
    padding-left: var(--space-1);
    font-size: var(--text-sm);
  }

  .grip {
    display: grid;
    place-items: center;
    width: 2rem;
    height: var(--target);
    color: var(--text-muted);
    cursor: grab;
    touch-action: none;
    user-select: none;
  }

  .snippet {
    margin: 0;
    color: var(--text-muted);
    font-size: var(--text-xs);
    overflow-wrap: anywhere;
  }

  .menu {
    display: grid;
    gap: var(--space-1);
  }
</style>
