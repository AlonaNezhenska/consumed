<script lang="ts">
  import { PAGE_H, PAGE_LIMITS, PAGE_W, isDarkPaper, penColor, type Block, type Page, type Pen, type Run } from './page';
  import { NONE, copyPicked, howMany, shift, type Clip, type Picked } from './picked';
  import TextBox, { type Marks } from './TextBox.svelte';
  import ImageView from './ImageView.svelte';

  /**
   * One notebook page. Read-only, or editable: tap an empty spot to write,
   * drag things to move them, resize them, and draw on top of everything.
   * Dragging a box over an empty spot picks everything it touches.
   */
  interface Props {
    page: Page;
    editable?: boolean;
    /** What the page is about, for screen readers ("Dune, page 2"). */
    label: string;
    tool?: 'select' | 'pick' | 'pen' | 'eraser';
    pen?: Pen;
    penSize?: number;
    selected?: string | null;
    editing?: string | null;
    /** Shown on a page with nothing of your own on it yet. */
    hint?: boolean;
    /** Goes up when the pages were put back (undo), so text being written is redrawn. */
    version?: number;
    /** `key` joins quick changes of one kind into one undo step. */
    onchange?: (key?: string) => void;
    /** An empty spot was tapped, in % of the page. */
    onwrite?: (x: number, y: number) => void;
    onmarks?: (m: Marks | null) => void;
    /** Several things at once. */
    picked?: Picked;
    onpick?: (p: Picked) => void;
  }
  let {
    page = $bindable(), editable = false, label, tool = 'select', pen = 'ink', penSize = 4,
    selected = $bindable(null), editing = $bindable(null), hint = false, version = 0,
    onchange = () => {}, onwrite = () => {}, onmarks = () => {},
    picked = NONE, onpick = () => {},
  }: Props = $props();

  let el: HTMLDivElement;
  let width = $state(0);
  let height = $state(0);
  const blocks = $derived([...page.blocks].sort((a, b) => a.z - b.z));

  const KIND_LABEL = { text: 'Text box', image: 'Photo', sticker: 'Sticker' } as const;

  // --- Moving and resizing ---
  let drag: { id: string; mode: 'move' | 'size'; sx: number; sy: number; x: number; y: number; w: number; moved: boolean; before: string | null } | null = null;

  function startDrag(e: PointerEvent, b: Block, mode: 'move' | 'size') {
    if (!editable || tool !== 'select' || e.button > 0) return;
    if (mode === 'move' && editing === b.id) return; // selecting text, not moving
    e.stopPropagation();
    const before = selected;
    if (selected !== b.id && editing) editing = null;
    selected = b.id;
    drag = { id: b.id, mode, sx: e.clientX, sy: e.clientY, x: b.x, y: b.y, w: b.w, moved: false, before };
    // Follow the pointer on the window rather than capturing it, so the
    // next tap anywhere else always reaches its own target.
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      if (ev.type === 'pointercancel') cancelDrag();
      else endDrag(b);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }

  function onMove(e: PointerEvent) {
    if (!drag) return;
    const dx = ((e.clientX - drag.sx) / width) * 100;
    const dy = ((e.clientY - drag.sy) / height) * 100;
    if (Math.abs(dx) + Math.abs(dy) > 0.6) drag.moved = true;
    const b = page.blocks.find((x) => x.id === drag!.id);
    if (!b) return;
    if (drag.mode === 'move') {
      b.x = clamp(drag.x + dx, -20, 110);
      b.y = clamp(drag.y + dy, -10, 110);
    } else {
      b.w = clamp(drag.w + dx, 6, 120);
    }
  }

  /** The browser took over to scroll: put everything back as it was. */
  function cancelDrag() {
    const d = drag;
    drag = null;
    const b = page.blocks.find((x) => x.id === d?.id);
    if (!d || !b) return;
    [b.x, b.y, b.w] = [d.x, d.y, d.w];
    if (d.before !== b.id) selected = null;
  }

  function endDrag(b: Block) {
    if (!drag) return;
    const wasMoved = drag.moved;
    drag = null;
    if (wasMoved) onchange();
    // A tap on a text box that didn't move starts writing.
    else if (b.kind === 'text' && selected === b.id) editing = b.id;
  }

  const clamp = (v: number, a: number, b: number) => Math.round(Math.min(b, Math.max(a, v)) * 10) / 10;

  function onBlockKey(e: KeyboardEvent, b: Block) {
    if (!editable || editing === b.id) return;
    const step = e.shiftKey ? 5 : 1;
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (moves[e.key]) {
      e.preventDefault();
      b.x = clamp(b.x + moves[e.key]![0], -20, 110);
      b.y = clamp(b.y + moves[e.key]![1], -10, 110);
      onchange(`nudge:${b.id}`);
    } else if (e.key === 'Enter' && b.kind === 'text') {
      e.preventDefault();
      editing = b.id;
    } else if (e.key === 'Escape') {
      selected = null;
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      page.blocks = page.blocks.filter((x) => x.id !== b.id);
      selected = null;
      onchange();
    }
  }

  // Tapping an empty spot lets go of what's selected; if nothing was, it starts writing there.
  let wasBusy = false;
  function onPageDown(e: PointerEvent) {
    if (editable && tool === 'pick') return pickDown(e);
    if (!editable || tool !== 'select' || e.target !== e.currentTarget) return;
    // A finger scrolls here, so on touch screens the box is for the Select button only.
    if (e.pointerType !== 'touch' && e.button === 0) pickDown(e);
    wasBusy = !!(selected || editing);
    selected = null;
    editing = null;
  }
  function onPageClick(e: MouseEvent) {
    if (!editable || tool !== 'select' || e.target !== e.currentTarget || wasBusy) return;
    const r = el.getBoundingClientRect();
    onwrite(((e.clientX - r.left) / r.width) * 100, ((e.clientY - r.top) / r.height) * 100);
  }

  // --- Picking several things: drag a box over them, or tap them one by one ---
  let frame = $state<{ x: number; y: number; w: number; h: number } | null>(null);
  const isPicked = (id: string) => editable && picked.blocks.includes(id);

  function pickDown(e: PointerEvent) {
    if (e.button > 0) return;
    const id = (e.target as HTMLElement).closest<HTMLElement>('.block')?.dataset.id;
    const [sx, sy] = [e.clientX, e.clientY];
    const was: Clip | null = tool === 'pick' && id && picked.blocks.includes(id) ? copyPicked(page, picked) : null;
    let moved = false;

    const move = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return;
      moved = true;
      wasBusy = true; // the click that follows is not a tap to write
      if (was) return shift(page, picked, was, ((ev.clientX - sx) / width) * 100, ((ev.clientY - sy) / height) * 100);
      const r = el.getBoundingClientRect();
      const x = [sx, ev.clientX].map((v) => Math.min(r.right, Math.max(r.left, v)) - r.left).sort((a, b) => a - b);
      const y = [sy, ev.clientY].map((v) => Math.min(r.bottom, Math.max(r.top, v)) - r.top).sort((a, b) => a - b);
      frame = { x: x[0]!, y: y[0]!, w: x[1]! - x[0]!, h: y[1]! - y[0]! };
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      const box = frame;
      frame = null;
      if (ev.type === 'pointercancel') {
        if (was) shift(page, picked, was, 0, 0);
      } else if (was && moved) onchange();
      else if (box) {
        const inside = touching(box);
        if (howMany(inside) || tool === 'pick') onpick(inside);
      } else if (tool === 'pick') {
        if (!id) onpick(NONE);
        else onpick({ ...picked, blocks: picked.blocks.includes(id) ? picked.blocks.filter((b) => b !== id) : [...picked.blocks, id] });
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }

  function touching(box: { x: number; y: number; w: number; h: number }): Picked {
    const r = el.getBoundingClientRect();
    const ids = [...el.querySelectorAll<HTMLElement>('.block')].filter((b) => {
      const q = b.getBoundingClientRect();
      return q.left - r.left < box.x + box.w && q.right - r.left > box.x && q.top - r.top < box.y + box.h && q.bottom - r.top > box.y;
    });
    const [kx, ky] = [r.width / PAGE_W, r.height / PAGE_H];
    const ink = page.strokes.flatMap((s, i) => {
      for (let n = 0; n < s.p.length; n += 2) {
        const [x, y] = [s.p[n]! * kx, s.p[n + 1]! * ky];
        if (x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h) return [i];
      }
      return [];
    });
    return { blocks: ids.map((b) => b.dataset.id!), ink };
  }

  // --- Drawing ---
  let current = $state<number[] | null>(null);
  /** One sweep of the eraser is one undo step. */
  let gesture = 0;

  function toPage(e: PointerEvent): [number, number] {
    const r = el.getBoundingClientRect();
    return [Math.round(((e.clientX - r.left) / r.width) * PAGE_W), Math.round(((e.clientY - r.top) / r.height) * PAGE_H)];
  }

  function inkDown(e: PointerEvent) {
    if (!editable || tool === 'select' || tool === 'pick') return;
    e.preventDefault();
    gesture += 1;
    if (tool === 'pen') current = toPage(e);
    else erase(e);
    const up = () => {
      window.removeEventListener('pointermove', inkMove);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      inkUp();
    };
    window.addEventListener('pointermove', inkMove);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }

  function inkMove(e: PointerEvent) {
    if (!(e.buttons & 1)) return;
    if (tool === 'eraser') return erase(e);
    if (!current) return;
    const [x, y] = toPage(e);
    const lx = current[current.length - 2]!;
    const ly = current[current.length - 1]!;
    if (Math.hypot(x - lx, y - ly) >= 3 && current.length < PAGE_LIMITS.points * 2) current = [...current, x, y];
  }

  function inkUp() {
    if (current && current.length >= 2) {
      if (page.strokes.length >= PAGE_LIMITS.strokes) page.strokes.shift();
      const p = current.length === 2 ? [...current, current[0]! + 1, current[1]!] : current;
      page.strokes = [...page.strokes, { pen, size: penSize, p }];
      onchange();
    }
    current = null;
  }

  function erase(e: PointerEvent) {
    const [x, y] = toPage(e);
    const before = page.strokes.length;
    page.strokes = page.strokes.filter((s) => {
      for (let i = 0; i < s.p.length; i += 2) if (Math.hypot(s.p[i]! - x, s.p[i + 1]! - y) < 18 + s.size) return false;
      return true;
    });
    if (page.strokes.length !== before) onchange(`erase:${gesture}`);
  }

  const path = (p: number[]) => {
    let d = `M${p[0]} ${p[1]}`;
    for (let i = 2; i < p.length; i += 2) d += ` L${p[i]} ${p[i + 1]}`;
    return d;
  };

  function changeText(b: Block, runs: Run[]) {
    if (b.kind !== 'text') return;
    b.runs = runs;
    onchange(`text:${b.id}`);
  }
</script>

<!-- Tapping to write is a shortcut: the Write button does the same by keyboard. -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<div
  bind:this={el}
  bind:clientWidth={width}
  bind:clientHeight={height}
  class={`page paper-${page.paper}`}
  class:dark-paper={isDarkPaper(page.bg)}
  style:--paper={page.bg}
  class:editable
  class:hint={hint && editable && tool === 'select' && !editing}
  class:drawing={editable && (tool === 'pen' || tool === 'eraser')}
  class:picking={editable && tool === 'pick'}
  role="group"
  aria-label={label}
  onpointerdown={onPageDown}
  onclick={onPageClick}
>
  {#each blocks as b (b.id)}
    <!-- Blocks are focusable so they can be moved with the arrow keys. -->
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <div
      class={`block ${b.kind}`}
      class:selected={editable && selected === b.id}
      class:picked={isPicked(b.id)}
      data-id={b.id}
      class:frame-tape={b.kind === 'image' && b.frame === 'tape'}
      class:frame-polaroid={b.kind === 'image' && b.frame === 'polaroid'}
      class:frame-clip={b.kind === 'image' && b.frame === 'clip'}
      style:left={`${b.x}%`}
      style:top={`${b.y}%`}
      style:width={`${b.w}%`}
      style:z-index={b.z}
      style:--r={`${b.r}deg`}
      style:transform={`rotate(${b.r}deg)`}
      role={editable ? 'group' : undefined}
      aria-label={editable ? KIND_LABEL[b.kind] : undefined}
      tabindex={editable && tool === 'select' ? 0 : undefined}
      onpointerdown={(e) => startDrag(e, b, 'move')}
      onfocus={() => { if (editable && editing !== b.id) selected = b.id; }}
      onkeydown={(e) => onBlockKey(e, b)}
    >
      {#if b.kind === 'text'}
        <TextBox
          block={b}
          editing={editable && editing === b.id}
          label={`Text on ${label}`}
          onchange={(runs) => changeText(b, runs)}
          ondone={() => (editing = null)}
          {version}
          {onmarks}
        />
      {:else if b.kind === 'image'}
        <ImageView image={b.image} alt="" />
      {:else}
        <span class="sticker-face" aria-hidden="true">{b.s}</span>
        <span class="visually-hidden">Sticker {b.s}</span>
      {/if}
      {#if editable && selected === b.id && tool === 'select'}
        <span
          class="resize"
          role="presentation"
          onpointerdown={(e) => startDrag(e, b, 'size')}
        ></span>
      {/if}
    </div>
  {/each}

  <svg
    class="ink"
    viewBox={`0 0 ${PAGE_W} ${PAGE_H}`}
    preserveAspectRatio="none"
    aria-hidden="true"
    onpointerdown={inkDown}
  >
    {#each page.strokes as s, i (i)}
      {#if editable && picked.ink.includes(i)}<path class="glow" d={path(s.p)} stroke-width={s.size + 14} />{/if}
      <path d={path(s.p)} stroke={penColor(s.pen)} stroke-width={s.size} />
    {/each}
    {#if current && current.length >= 2}
      <path d={path(current)} stroke={penColor(pen)} stroke-width={penSize} />
    {/if}
  </svg>
  {#if frame}<div class="frame" style:left={`${frame.x}px`} style:top={`${frame.y}px`} style:width={`${frame.w}px`} style:height={`${frame.h}px`}></div>{/if}
</div>

<style>
  .page {
    position: relative;
    aspect-ratio: 3 / 4;
    width: 100%;
    overflow: hidden;
    container-type: inline-size;
    background-color: var(--paper);
    touch-action: pan-y;
  }

  /* Dark paper: light ink and pale rules by default. */
  .page.dark-paper {
    --rule: rgb(255 255 255 / 0.14);
    --ink: #f3ece0;
    --ink-faint: rgb(243 236 224 / 0.55);
    --pen-ink: #f3ece0;
  }

  /* Scrolling by touch works until something is selected; then dragging moves it. */
  .page.editable .block.selected {
    touch-action: none;
  }

  .page.editable {
    cursor: text;
  }

  /* Picking: a finger draws the box instead of scrolling. */
  .page.picking,
  .page.picking .block {
    cursor: crosshair;
    touch-action: none;
  }

  .page.picking .block.picked {
    cursor: grab;
  }

  .frame {
    position: absolute;
    z-index: 9500;
    border: 2px dashed var(--nb-focus);
    background: color-mix(in srgb, var(--nb-focus) 14%, transparent);
    pointer-events: none;
  }

  .glow {
    stroke: var(--nb-focus);
    opacity: 0.35;
  }

  .page.hint::after {
    content: 'Tap anywhere to write';
    position: absolute;
    top: 62%;
    left: 0;
    right: 0;
    text-align: center;
    color: var(--ink-faint);
    font: italic 3.6cqw/1.4 var(--font-display);
    pointer-events: none;
  }

  .block {
    position: absolute;
    transform-origin: center;
    user-select: none;
  }

  .editable .block {
    cursor: grab;
  }

  .block.selected,
  .block.picked {
    outline: 2px dashed var(--nb-focus);
    outline-offset: 4px;
  }

  .block:focus-visible {
    outline: 3px solid var(--nb-focus);
    outline-offset: 4px;
  }

  .block.text :global(.text.editing) {
    user-select: text;
  }

  /* Photo frames */
  .image {
    box-shadow: 0 2px 6px rgb(0 0 0 / 0.18);
  }

  .frame-polaroid {
    padding: 3% 3% 12%;
    background: #fffdf8;
  }

  .frame-tape::before,
  .frame-tape::after {
    content: '';
    position: absolute;
    z-index: 1;
    width: 34%;
    height: 9%;
    min-height: 10px;
    background: repeating-linear-gradient(45deg, rgb(244 200 214 / 0.75) 0 6px, rgb(250 220 230 / 0.75) 6px 12px);
  }

  .frame-tape::before {
    top: -4%;
    left: -8%;
    transform: rotate(-28deg);
  }

  .frame-tape::after {
    right: -8%;
    bottom: -3%;
    transform: rotate(-28deg);
  }

  .frame-clip::before {
    content: '';
    position: absolute;
    z-index: 1;
    top: -7%;
    left: 12%;
    width: 9%;
    height: 22%;
    border: 3px solid #b89a4a;
    border-radius: 999px;
  }

  .sticker {
    container-type: inline-size;
    text-align: center;
  }

  .sticker-face {
    display: block;
    font-size: 80cqw;
    line-height: 1;
  }

  .resize {
    position: absolute;
    right: -14px;
    bottom: -14px;
    z-index: 5; /* above tape and clips */
    width: 28px;
    height: 28px;
    border: 3px solid #fff;
    border-radius: 50%;
    background: var(--nb-focus);
    cursor: nwse-resize;
    touch-action: none;
  }

  /* Room for a finger around the dot. */
  .resize::after {
    content: '';
    position: absolute;
    inset: -11px;
  }

  .ink {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    z-index: 9000;
    pointer-events: none;
    fill: none;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .drawing .ink {
    pointer-events: auto;
    cursor: crosshair;
    touch-action: none;
  }
</style>
