<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import { saveNotebook } from '../db';
  import type { Item } from '../model';
  import { ImageError, prepareCover, type CroppedPhoto } from '../image';
  import Book from './Book.svelte';
  import PageCanvas from './PageCanvas.svelte';
  import PhotoCrop from './PhotoCrop.svelte';
  import ReadPage from './ReadPage.svelte';
  import {
    ALIGNS, FONTS, FONT_LABELS, FRAMES, FRAME_LABELS, NOTE_COLORS, PAGE_LIMITS, PAPERS, PAPER_COLORS, PAPER_LABELS, PENS, PEN_LABELS, STICKERS,
    blankPage, firstPage, isHex, isUnused, newImage, newSticker, newText, photoPage, textPages, type Align, type Block, type Page, type Pen, type ReadPiece,
  } from './page';
  import { COVERS, COVER_HEX, COVER_LABELS, coverHex, loadCover, loadLayout, saveCover, saveLayout, type CoverColor, type Layout } from './notebookColor';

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
  let layout = $state<Layout>(untrack(() => loadLayout(item.id)));

  /** First page of what's on screen: the left page of a spread, or the page itself. */
  const viewBase = $derived(layout === 'two' ? index - (index % 2) : index);
  const onScreen = (i: number) => (layout === 'two' ? i === viewBase || i === viewBase + 1 : i === index);

  function setLayout(l: Layout) {
    layout = l;
    saveLayout(item.id, l);
    // A spread needs a right-hand page to write on.
    if (l === 'two' && viewBase + 1 >= pages.length && pages.length < PAGE_LIMITS.pages) {
      pages.push(blankPage(page.paper, page.bg));
      changed();
    }
  }

  function setPaperColor(hex: string, all = false) {
    for (const p of all ? pages : [page]) p.bg = hex === '#fbf7ee' ? undefined : hex;
    changed();
  }

  function setCover(c: CoverColor) {
    color = c;
    saveCover(c);
  }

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

  // --- Photos of a paper notebook ---
  let pageInput = $state<HTMLInputElement>();
  /** Picked photos still to be cropped, one at a time. */
  let photos = $state.raw<File[]>([]);
  let photoAt = $state(0);
  /**
   * Pages made from this pick, in order. The first takes the page you're on if
   * nothing is on it yet; otherwise they go in after it.
   */
  let photosAdded = 0;
  let photosFrom = 0;

  function pickPhotoPages(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const files = [...(input.files ?? [])].slice(0, 10);
    input.value = '';
    photosAdded = 0;
    photosFrom = isUnused(page, item) ? index : index + 1;
    const limit = photoLimit();
    if (limit) return void (status = limit);
    photoAt = 0;
    photos = files;
  }
  /** Why no more photo pages fit, if they don't. */
  function photoLimit(): string {
    const takesPage = !photosAdded && photosFrom === index;
    if (!takesPage && pages.length >= PAGE_LIMITS.pages) return `A notebook can have ${PAGE_LIMITS.pages} pages.`;
    const images = pages.reduce((n, p) => n + p.blocks.filter((b) => b.kind === 'image').length, 0);
    return images >= PAGE_LIMITS.images ? `A notebook can hold ${PAGE_LIMITS.images} photos.` : '';
  }
  function addPhotoPages(cropped: CroppedPhoto[]) {
    for (const c of cropped) {
      const limit = photoLimit();
      if (limit) return finishPhotos(limit);
      pages.splice(photosFrom + photosAdded, !photosAdded && photosFrom === index ? 1 : 0, photoPage(c.image, c.tall));
      photosAdded += 1;
      changed();
    }
    nextPhoto();
  }
  function nextPhoto() {
    if (photoAt + 1 < photos.length) photoAt += 1;
    else finishPhotos();
  }
  function finishPhotos(limit = '') {
    photos = [];
    if (!photosAdded) return void (status = limit);
    index = photosFrom;
    selected = null;
    const made = photosAdded === 1 ? 'Added a page from your photo.' : `Added ${photosAdded} pages from your photos.`;
    status = `${made} ${limit || 'To turn the writing into text, tap the photo, then Read the text.'}`;
  }

  let reading = $state<Blob | null>(null);
  /** What was read from a photo goes on new pages right after it. */
  function addRead(pieces: ReadPiece[]) {
    reading = null;
    const made = textPages(pieces, 'lines', page.bg).slice(0, PAGE_LIMITS.pages - pages.length);
    if (!made.length) return void (status = `A notebook can have ${PAGE_LIMITS.pages} pages.`);
    pages.splice(index + 1, 0, ...made);
    index += 1;
    selected = null;
    changed();
    status = made.length === 1 ? 'Added the text on the next page.' : `Added the text on the next ${made.length} pages.`;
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
    const n = layout === 'two' ? 2 : 1;
    if (pages.length + n > PAGE_LIMITS.pages) return (status = `A notebook can have ${PAGE_LIMITS.pages} pages.`);
    // In two-page mode a new spread goes after the one on screen.
    const at = layout === 'two' ? Math.min(pages.length, viewBase + 2) : index + 1;
    pages.splice(at, 0, ...Array.from({ length: n }, () => blankPage(page.paper, page.bg)));
    index = at;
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
    // Turning to another page or spread clears the selection.
    void viewBase;
    untrack(() => {
      selected = null;
      editing = null;
      confirmDelete = false;
    });
  });
</script>

<div class="editor">
  <fieldset class="layout">
    <legend>Write on</legend>
    <label><input type="radio" name="nb-layout" checked={layout === 'one'} onchange={() => setLayout('one')} /> <span class="pg one" aria-hidden="true"></span> One page</label>
    <label><input type="radio" name="nb-layout" checked={layout === 'two'} onchange={() => setLayout('two')} /> <span class="pg two" aria-hidden="true"></span> Two pages</label>
  </fieldset>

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
        <label class="custom-color" title="Any colour">
          <input type="color" value={isHex(pen) ? pen : '#2b2620'} oninput={(e) => (pen = (e.currentTarget as HTMLInputElement).value as Pen)} />
          <span class="visually-hidden">Any pen colour</span>
        </label>
        <label class="size">Size <input type="range" min="2" max="24" bind:value={penSize} /></label>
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
        <label class="custom-color" title="Any colour">
          <input type="color" value={isHex(block.pen) ? block.pen : '#2b2620'} oninput={(e) => update((b) => b.kind === 'text' && (b.pen = (e.currentTarget as HTMLInputElement).value as Pen))} />
          <span class="visually-hidden">Any text colour</span>
        </label>
        <span class="seg" role="group" aria-label="Alignment">
          {#each ALIGNS as a (a)}
            <button type="button" aria-pressed={(block.align ?? 'left') === a} onclick={() => update((b) => b.kind === 'text' && (b.align = a === 'left' ? undefined : (a as Align)))}>
              <span aria-hidden="true">{a === 'left' ? '⯇' : a === 'center' ? '≡' : '⯈'}</span><span class="visually-hidden">Align {a}</span>
            </button>
          {/each}
        </span>
        <span class="seg" role="group" aria-label="Note paper">
          <button type="button" aria-pressed={!block.note} onclick={() => update((b) => b.kind === 'text' && delete b.note)}>No note</button>
          {#each NOTE_COLORS as n (n.hex)}
            <button type="button" class="swatch-btn" style:--sw={n.hex} aria-pressed={block.note === n.hex} onclick={() => update((b) => b.kind === 'text' && (b.note = n.hex))}>
              <span class="visually-hidden">{n.label}</span>
            </button>
          {/each}
        </span>
        <button type="button" onclick={() => (editing = block!.id)}>Write</button>
      {:else if block.kind === 'image'}
        <label class="pick">Frame
          <select value={block.frame} onchange={(e) => update((b) => b.kind === 'image' && (b.frame = (e.currentTarget as HTMLSelectElement).value as never))}>
            {#each FRAMES as f (f)}<option value={f}>{FRAME_LABELS[f]}</option>{/each}
          </select>
        </label>
        <button type="button" onclick={() => block?.kind === 'image' && (reading = block.image)}><span aria-hidden="true">Aa</span> Read the text</button>
      {/if}
      <button type="button" class="danger" onclick={remove}>Remove</button>
    </div>
  {:else}
    <p class="hint">Tap anything to move it. Tap a text box twice to write, then select words to highlight them or save them as a quote.</p>
  {/if}

  <Book count={pages.length} bind:index spread={layout} {color} coverTitle={item.title} swipe={false}>
    {#snippet page(i)}
      <!-- In two-page mode, touching a page makes it the one the tools work on. -->
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div class="pg-wrap" class:active={layout === 'two' && i === index} onpointerdowncapture={() => { if (layout === 'two' && onScreen(i)) index = i; }} onfocusin={() => { if (layout === 'two' && onScreen(i)) index = i; }}>
      <PageCanvas
        bind:page={pages[i]!}
        editable={onScreen(i)}
        label={`${item.title}, page ${i + 1}`}
        {tool}
        {pen}
        {penSize}
        bind:selected
        bind:editing
        onchange={changed}
      />
      </div>
    {/snippet}
  </Book>

  <div class="toolbar pages-bar" role="group" aria-label="Pages">
    <button type="button" onclick={addPage}><span aria-hidden="true">＋</span> {layout === 'two' ? 'New spread' : 'New page'}</button>
    <button type="button" onclick={() => pageInput?.click()}><span aria-hidden="true">📷</span> Page from a photo</button>
    <input bind:this={pageInput} class="visually-hidden" type="file" accept="image/*" multiple tabindex="-1" aria-label="Photos of notebook pages" onchange={pickPhotoPages} />
    <button type="button" class="danger" onclick={deletePage}>{confirmDelete ? 'Tap again to delete this page' : 'Delete page'}</button>
  </div>

  <details class="custom" open>
    <summary>Customise</summary>
    <div class="custom-body">
      <div class="row">
        <span class="row-label">Paper</span>
        <span class="seg" role="group" aria-label="Paper pattern">
          {#each PAPERS as p (p)}
            <button type="button" aria-pressed={page.paper === p} onclick={() => { page.paper = p; changed(); }}>{PAPER_LABELS[p]}</button>
          {/each}
        </span>
      </div>
      <div class="row">
        <span class="row-label">Page colour</span>
        <span class="swatches" role="group" aria-label="Page colour">
          {#each PAPER_COLORS as c (c.hex)}
            <button type="button" class="swatch-btn" style:--sw={c.hex} aria-pressed={(page.bg ?? '#fbf7ee') === c.hex} onclick={() => setPaperColor(c.hex)}>
              <span class="visually-hidden">{c.label}</span>
            </button>
          {/each}
          <label class="custom-color" title="Any colour">
            <input type="color" value={page.bg ?? '#fbf7ee'} onchange={(e) => setPaperColor((e.currentTarget as HTMLInputElement).value)} />
            <span class="visually-hidden">Any page colour</span>
          </label>
        </span>
        <button type="button" class="link" onclick={() => setPaperColor(page.bg ?? '#fbf7ee', true)}>Use on every page</button>
      </div>
      <div class="row">
        <span class="row-label">Cover</span>
        <span class="swatches" role="group" aria-label="Cover colour">
          {#each COVERS as c (c)}
            <button type="button" class="swatch-btn" style:--sw={COVER_HEX[c]} aria-pressed={coverHex(color) === COVER_HEX[c]} onclick={() => setCover(c)}>
              <span class="visually-hidden">{COVER_LABELS[c]}</span>
            </button>
          {/each}
          <label class="custom-color" title="Any colour">
            <input type="color" value={coverHex(color)} onchange={(e) => setCover((e.currentTarget as HTMLInputElement).value as CoverColor)} />
            <span class="visually-hidden">Any cover colour</span>
          </label>
        </span>
      </div>
    </div>
  </details>
  <p class="status" role="status">{status}</p>
  {#each photos.slice(photoAt, photoAt + 1) as file (photoAt)}
    <PhotoCrop {file} at={photoAt + 1} of={photos.length} onadd={addPhotoPages} onskip={nextPhoto} />
  {/each}
  {#if reading}<ReadPage image={reading} onadd={addRead} onclose={() => (reading = null)} />{/if}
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

  /* One page / two pages switch */
  .layout {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    margin: 0;
    padding: 0.25rem;
    border: 0;
    border-radius: var(--radius-pill);
    background: var(--surface-2);
    width: max-content;
    max-width: 100%;
  }

  .layout legend {
    float: left;
    padding: 0 var(--space-2) 0 var(--space-3);
    color: var(--text-muted);
    font-size: var(--text-sm);
    font-weight: 600;
  }

  .layout label {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-height: calc(var(--target) - 0.5rem);
    padding: 0 var(--space-3);
    border-radius: var(--radius-pill);
    font-weight: 600;
    white-space: nowrap;
    cursor: pointer;
  }

  .layout input {
    position: absolute;
    opacity: 0;
    pointer-events: none;
  }

  .layout label:has(input:checked) {
    background: var(--surface);
    box-shadow: 0 1px 4px rgb(0 0 0 / 0.12);
  }

  .layout label:has(input:focus-visible) {
    outline: 3px solid var(--focus);
  }

  /* Little page icons: one sheet, or an open spread. */
  .pg {
    display: inline-block;
    height: 1.1rem;
    border: 1.5px solid currentColor;
    border-radius: 2px;
  }

  .pg.one {
    width: 0.85rem;
  }

  .pg.two {
    width: 1.6rem;
    background: linear-gradient(90deg, transparent calc(50% - 0.75px), currentColor calc(50% - 0.75px) calc(50% + 0.75px), transparent calc(50% + 0.75px));
  }

  .pg-wrap.active {
    box-shadow: 0 0 0 3px var(--nb-focus);
    position: relative;
    z-index: 1;
  }

  /* Customise panel */
  .custom {
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
  }

  .custom summary {
    min-height: var(--target);
    display: flex;
    align-items: center;
    padding: 0 var(--space-4);
    font-weight: 700;
    cursor: pointer;
  }

  .custom-body {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    padding: 0 var(--space-4) var(--space-4);
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }

  .row-label {
    min-width: 6.5rem;
    color: var(--text-muted);
    font-size: var(--text-sm);
    font-weight: 600;
  }

  .seg {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 0.25rem;
  }

  .seg button,
  .pages-bar button,
  .row .link {
    min-height: 2.5rem;
    padding: 0 var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-pill);
    background: var(--surface);
    color: var(--text);
    font-weight: 600;
    cursor: pointer;
  }

  .seg button[aria-pressed='true'] {
    border-color: var(--accent);
    box-shadow: inset 0 0 0 1px var(--accent);
    background: var(--surface-2);
  }

  .row .link {
    border-style: dashed;
    color: var(--text-muted);
  }

  .swatches {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem;
  }

  .swatch-btn {
    width: 2.25rem;
    min-width: 2.25rem !important;
    height: 2.25rem;
    min-height: 2.25rem !important;
    padding: 0 !important;
    border: 2px solid var(--surface) !important;
    border-radius: 50% !important;
    background: var(--sw) !important;
    box-shadow: 0 0 0 1px var(--border);
    cursor: pointer;
  }

  .swatch-btn[aria-pressed='true'] {
    box-shadow: 0 0 0 3px var(--accent);
  }

  /* Any colour: the native picker, drawn as a rainbow dot. */
  .custom-color {
    position: relative;
    display: inline-grid;
    place-items: center;
    width: 2.25rem;
    height: 2.25rem;
    border-radius: 50%;
    background: conic-gradient(#f44, #fd4, #4d6, #4cf, #64f, #f4c, #f44);
    box-shadow: 0 0 0 1px var(--border);
    cursor: pointer;
  }

  .custom-color input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    opacity: 0;
    cursor: pointer;
  }

  .custom-color:has(input:focus-visible) {
    outline: 3px solid var(--focus);
    outline-offset: 2px;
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
