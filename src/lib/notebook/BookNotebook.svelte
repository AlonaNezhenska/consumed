<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import { saveNotebook } from '../db';
  import type { Item } from '../model';
  import { ImageError, prepareCover } from '../image';
  import Book from './Book.svelte';
  import PageCanvas from './PageCanvas.svelte';
  import {
    FONTS, FONT_LABELS, FRAMES, FRAME_LABELS, PAGE_LIMITS, PAPERS, PAPER_LABELS, PENS, PEN_LABELS, STICKERS,
    blankPage, firstPage, newImage, newSticker, newText, type Block, type Page, type Pen,
  } from './page';
  import { COVERS, COVER_LABELS, loadCover, saveCover, type CoverColor } from './notebookColor';

  /** One book's notebook, editable. */
  interface Props {
    item: Item;
    start?: number;
    onsaved: () => void;
  }
  let { item, start = 0, onsaved }: Props = $props();

  let pages = $state<Page[]>(untrack(() => (item.notebook?.length ? structuredClone($state.snapshot(item.notebook)) : [firstPage(item)])));
  let index = $state(untrack(() => Math.min(start, pages.length - 1)));
  let tool = $state<'select' | 'pen' | 'eraser'>('select');
  let pen = $state<Pen>('ink');
  let penSize = $state(4);
  let selected = $state<string | null>(null);
  let editing = $state<string | null>(null);
  let status = $state('');
  let color = $state<CoverColor>(loadCover());
  let stickersOpen = $state(false);
  let fileInput = $state<HTMLInputElement>();

  const page = $derived(pages[index]!);
  const block = $derived(page?.blocks.find((b) => b.id === selected) ?? null);
  const topZ = () => Math.max(0, ...page.blocks.map((b) => b.z)) + 1;

  // --- Saving: a moment after the last change, and when leaving. ---
  let timer: ReturnType<typeof setTimeout> | undefined;
  let dirty = false;
  function changed() {
    dirty = true;
    status = 'Saving…';
    clearTimeout(timer);
    timer = setTimeout(save, 600);
  }
  async function save() {
    if (!dirty) return;
    dirty = false;
    try {
      await saveNotebook(item.id, $state.snapshot(pages) as Page[]);
      status = 'Saved';
      onsaved();
    } catch {
      status = "Couldn't save. Your last change may be lost.";
    }
  }
  onDestroy(() => {
    clearTimeout(timer);
    void save();
  });

  // --- Adding things ---
  function addText() {
    if (page.blocks.length >= PAGE_LIMITS.blocks) return full();
    const b = newText({ x: 12, y: 40 + Math.random() * 20, z: topZ() });
    page.blocks.push(b);
    tool = 'select';
    selected = b.id;
    editing = b.id;
    changed();
  }

  function addSticker(s: string) {
    if (page.blocks.length >= PAGE_LIMITS.blocks) return full();
    const b = newSticker(s, { x: 20 + Math.random() * 55, y: 10 + Math.random() * 70, r: Math.round(Math.random() * 30 - 15), z: topZ() });
    page.blocks.push(b);
    stickersOpen = false;
    tool = 'select';
    selected = b.id;
    changed();
  }

  async function addPhoto(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const files = [...(input.files ?? [])].slice(0, 6);
    input.value = '';
    const images = pages.reduce((n, p) => n + p.blocks.filter((b) => b.kind === 'image').length, 0);
    for (const [i, file] of files.entries()) {
      if (images + i >= PAGE_LIMITS.images) {
        status = `A notebook can hold ${PAGE_LIMITS.images} photos.`;
        break;
      }
      try {
        const image = await prepareCover(file, 1000);
        const b = newImage(image, { x: 10 + i * 8 + Math.random() * 30, y: 15 + i * 8 + Math.random() * 35, w: 45, r: Math.round(Math.random() * 10 - 5), z: topZ() });
        page.blocks.push(b);
        selected = b.id;
        tool = 'select';
        changed();
      } catch (err) {
        status = err instanceof ImageError ? err.message : 'That photo couldn’t be added.';
      }
    }
  }

  function full() {
    status = 'This page is full. Add a new page.';
  }

  // --- Changing the selected block ---
  function update(f: (b: Block) => void) {
    if (!block) return;
    f(block);
    changed();
  }
  const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

  function remove() {
    if (!block) return;
    page.blocks = page.blocks.filter((b) => b.id !== selected);
    selected = null;
    editing = null;
    changed();
  }

  // --- Pages ---
  function addPage() {
    if (pages.length >= PAGE_LIMITS.pages) return (status = `A notebook can have ${PAGE_LIMITS.pages} pages.`);
    pages.splice(index + 1, 0, blankPage(page.paper));
    index += 1;
    selected = null;
    changed();
  }

  let confirmDelete = $state(false);
  function deletePage() {
    if (!confirmDelete) {
      confirmDelete = true;
      return;
    }
    confirmDelete = false;
    if (pages.length === 1) pages[0] = blankPage();
    else {
      pages.splice(index, 1);
      index = Math.max(0, index - 1);
    }
    selected = null;
    changed();
  }

  function undoStroke() {
    page.strokes = page.strokes.slice(0, -1);
    changed();
  }

  $effect(() => {
    // Leaving a page clears the selection.
    void index;
    untrack(() => {
      selected = null;
      editing = null;
      confirmDelete = false;
    });
  });
</script>

<div class="editor">
  <div class="toolbar" role="toolbar" aria-label="Notebook tools">
    <fieldset class="tools">
      <legend class="visually-hidden">Tool</legend>
      <label class="tool"><input type="radio" bind:group={tool} value="select" /> <span aria-hidden="true">✋</span> Move</label>
      <label class="tool"><input type="radio" bind:group={tool} value="pen" /> <span aria-hidden="true">✎</span> Draw</label>
      <label class="tool"><input type="radio" bind:group={tool} value="eraser" /> <span aria-hidden="true">⌫</span> Erase</label>
    </fieldset>
    <span class="sep" aria-hidden="true"></span>
    <button type="button" onclick={addText}><span aria-hidden="true">T</span> Text</button>
    <button type="button" onclick={() => fileInput?.click()}><span aria-hidden="true">🖼</span> Photo</button>
    <input bind:this={fileInput} class="visually-hidden" type="file" accept="image/*" multiple tabindex="-1" aria-label="Add photos" onchange={addPhoto} />
    <button type="button" aria-expanded={stickersOpen} onclick={() => (stickersOpen = !stickersOpen)}><span aria-hidden="true">★</span> Sticker</button>
  </div>

  {#if stickersOpen}
    <div class="stickers" role="group" aria-label="Stickers">
      {#each STICKERS as s (s)}
        <button type="button" onclick={() => addSticker(s)}><span aria-hidden="true">{s}</span><span class="visually-hidden">Add sticker {s}</span></button>
      {/each}
    </div>
  {/if}

  {#if tool !== 'select'}
    <div class="toolbar sub" role="group" aria-label="Pen">
      {#if tool === 'pen'}
        {#each PENS as p (p)}
          <button type="button" class={`ink-dot pen-${p}`} aria-pressed={pen === p} onclick={() => (pen = p)}>
            <span class="visually-hidden">{PEN_LABELS[p]}</span>
          </button>
        {/each}
        <label class="size">Size <input type="range" min="2" max="16" bind:value={penSize} /></label>
      {/if}
      <button type="button" onclick={undoStroke} disabled={page.strokes.length === 0}>Undo stroke</button>
    </div>
  {:else if block}
    <div class="toolbar sub" role="group" aria-label="Selected item">
      <button type="button" onclick={() => update((b) => (b.r = clamp(b.r - 5, -45, 45)))}><span aria-hidden="true">↺</span><span class="visually-hidden">Rotate left</span></button>
      <button type="button" onclick={() => update((b) => (b.r = clamp(b.r + 5, -45, 45)))}><span aria-hidden="true">↻</span><span class="visually-hidden">Rotate right</span></button>
      <button type="button" onclick={() => update((b) => (b.w = clamp(b.w - 5, 6, 120)))}><span aria-hidden="true">−</span><span class="visually-hidden">Narrower</span></button>
      <button type="button" onclick={() => update((b) => (b.w = clamp(b.w + 5, 6, 120)))}><span aria-hidden="true">＋</span><span class="visually-hidden">Wider</span></button>
      <button type="button" onclick={() => update((b) => (b.z = topZ()))}>To front</button>
      <button type="button" onclick={() => update((b) => (b.z = Math.max(0, Math.min(...page.blocks.map((x) => x.z)) - 1)))}>To back</button>
      {#if block.kind === 'text'}
        <label class="pick">Font
          <select value={block.font} onchange={(e) => update((b) => b.kind === 'text' && (b.font = (e.currentTarget as HTMLSelectElement).value as never))}>
            {#each FONTS as f (f)}<option value={f}>{FONT_LABELS[f]}</option>{/each}
          </select>
        </label>
        <button type="button" onclick={() => update((b) => b.kind === 'text' && (b.size = clamp(b.size - 1, 1, 5)))}>A<span class="visually-hidden"> smaller</span><span aria-hidden="true">−</span></button>
        <button type="button" onclick={() => update((b) => b.kind === 'text' && (b.size = clamp(b.size + 1, 1, 5)))}>A<span class="visually-hidden"> bigger</span><span aria-hidden="true">+</span></button>
        {#each PENS as p (p)}
          <button type="button" class={`ink-dot pen-${p}`} aria-pressed={block.pen === p} onclick={() => update((b) => b.kind === 'text' && (b.pen = p))}>
            <span class="visually-hidden">Text colour {PEN_LABELS[p]}</span>
          </button>
        {/each}
        <button type="button" onclick={() => (editing = block!.id)}>Write</button>
      {:else if block.kind === 'image'}
        <label class="pick">Frame
          <select value={block.frame} onchange={(e) => update((b) => b.kind === 'image' && (b.frame = (e.currentTarget as HTMLSelectElement).value as never))}>
            {#each FRAMES as f (f)}<option value={f}>{FRAME_LABELS[f]}</option>{/each}
          </select>
        </label>
      {/if}
      <button type="button" class="danger" onclick={remove}>Remove</button>
    </div>
  {:else}
    <p class="hint">Tap anything to move it. Tap a text box twice to write, then select words to highlight them or save them as a quote.</p>
  {/if}

  <Book count={pages.length} bind:index spread={false} {color} coverTitle={item.title} swipe={false}>
    {#snippet page(i)}
      <PageCanvas
        bind:page={pages[i]!}
        editable={i === index}
        label={`${item.title}, page ${i + 1}`}
        {tool}
        {pen}
        {penSize}
        bind:selected
        bind:editing
        onchange={changed}
      />
    {/snippet}
  </Book>

  <div class="toolbar pages-bar" role="group" aria-label="Pages">
    <button type="button" onclick={addPage}><span aria-hidden="true">＋</span> New page</button>
    <label class="pick">Paper
      <select bind:value={page.paper} onchange={changed}>
        {#each PAPERS as p (p)}<option value={p}>{PAPER_LABELS[p]}</option>{/each}
      </select>
    </label>
    <label class="pick">Cover
      <select bind:value={color} onchange={() => saveCover(color)}>
        {#each COVERS as c (c)}<option value={c}>{COVER_LABELS[c]}</option>{/each}
      </select>
    </label>
    <button type="button" class="danger" onclick={deletePage}>{confirmDelete ? 'Tap again to delete this page' : 'Delete page'}</button>
  </div>
  <p class="status" role="status">{status}</p>
</div>

<style>
  .editor {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }

  .toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }

  .toolbar button,
  .tool {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    min-height: var(--target);
    min-width: var(--target);
    justify-content: center;
    padding: 0 var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-pill);
    background: var(--surface);
    color: var(--text);
    font-weight: 600;
    cursor: pointer;
  }

  .toolbar button:disabled {
    opacity: 0.45;
  }

  .tools {
    display: flex;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    border: 0;
  }

  .tool input {
    position: absolute;
    opacity: 0;
    pointer-events: none;
  }

  .tool:has(input:checked) {
    border-color: var(--accent);
    background: var(--surface-2);
    box-shadow: inset 0 0 0 1px var(--accent);
  }

  .tool:has(input:focus-visible) {
    outline: 3px solid var(--focus);
    outline-offset: 2px;
  }

  .sep {
    width: 1px;
    height: 28px;
    background: var(--border);
  }

  .stickers {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
    padding: var(--space-2);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
  }

  .stickers button {
    width: var(--target);
    height: var(--target);
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    font-size: 1.5rem;
    cursor: pointer;
  }

  .stickers button:hover {
    background: var(--surface-2);
  }

  .ink-dot {
    padding: 0 !important;
    width: var(--target);
    background: var(--ink, #000) !important;
    border: 3px solid var(--surface) !important;
    box-shadow: 0 0 0 1px var(--border);
  }

  .ink-dot[aria-pressed='true'] {
    box-shadow: 0 0 0 3px var(--accent);
  }

  .pen-ink { --ink: #2b2620; }
  .pen-red { --ink: #9e2a2b; }
  .pen-olive { --ink: #5f6b2a; }
  .pen-navy { --ink: #2c3e6b; }
  .pen-rose { --ink: #b0466f; }
  .pen-gold { --ink: #8a6a14; }

  .pick {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--text-sm);
    font-weight: 600;
  }

  .pick select {
    min-height: var(--target);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--bg);
    padding: 0 var(--space-2);
  }

  .size {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--text-sm);
  }

  .danger {
    border-color: var(--danger) !important;
    color: var(--danger) !important;
  }

  .hint,
  .status {
    margin: 0;
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .status:empty {
    display: none;
  }
</style>
