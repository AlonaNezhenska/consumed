<script lang="ts">
  import { PAGE_H, PAGE_LIMITS, PAGE_W, isDarkPaper, penColor, type Block, type Page, type Pen, type Run } from './page';
  import TextBox from './TextBox.svelte';
  import ImageView from './ImageView.svelte';

  /**
   * One notebook page. Read-only, or editable: drag blocks, resize them,
   * write in text boxes and draw with a pen on top of everything.
   */
  interface Props {
    page: Page;
    editable?: boolean;
    /** What the page is about, for screen readers ("Dune, page 2"). */
    label: string;
    tool?: 'select' | 'pen' | 'eraser';
    pen?: Pen;
    penSize?: number;
    selected?: string | null;
    editing?: string | null;
    onchange?: () => void;
  }
  let {
    page = $bindable(), editable = false, label, tool = 'select', pen = 'ink', penSize = 4,
    selected = $bindable(null), editing = $bindable(null), onchange = () => {},
  }: Props = $props();

  let el: HTMLDivElement;
  let width = $state(0);
  let height = $state(0);
  const blocks = $derived([...page.blocks].sort((a, b) => a.z - b.z));

  const KIND_LABEL = { text: 'Text box', image: 'Photo', sticker: 'Sticker' } as const;

  // --- Moving and resizing ---
  let drag: { id: string; mode: 'move' | 'size'; sx: number; sy: number; x: number; y: number; w: number; moved: boolean } | null = null;

  function startDrag(e: PointerEvent, b: Block, mode: 'move' | 'size') {
    if (!editable || tool !== 'select' || e.button > 0) return;
    if (mode === 'move' && editing === b.id) return; // selecting text, not moving
    e.stopPropagation();
    if (selected !== b.id && editing) editing = null;
    selected = b.id;
    drag = { id: b.id, mode, sx: e.clientX, sy: e.clientY, x: b.x, y: b.y, w: b.w, moved: false };
    // Follow the pointer on the window rather than capturing it, so the
    // next tap anywhere else always reaches its own target.
    const up = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      endDrag(b);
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

  function endDrag(b: Block) {
    if (!drag) return;
    const wasMoved = drag.moved;
    drag = null;
    if (wasMoved) onchange();
    // A second tap on a text box that didn't move starts writing.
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
      onchange();
    } else if (e.key === 'Enter' && b.kind === 'text') {
      e.preventDefault();
      editing = b.id;
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      page.blocks = page.blocks.filter((x) => x.id !== b.id);
      selected = null;
      onchange();
    }
  }

  function onPageDown(e: PointerEvent) {
    if (!editable) return;
    if (tool === 'select' && e.target === e.currentTarget) {
      selected = null;
      editing = null;
    }
  }

  // --- Drawing ---
  let current = $state<number[] | null>(null);

  function toPage(e: PointerEvent): [number, number] {
    const r = el.getBoundingClientRect();
    return [Math.round(((e.clientX - r.left) / r.width) * PAGE_W), Math.round(((e.clientY - r.top) / r.height) * PAGE_H)];
  }

  function inkDown(e: PointerEvent) {
    if (!editable || tool === 'select') return;
    e.preventDefault();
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
    if (page.strokes.length !== before) onchange();
  }

  const path = (p: number[]) => {
    let d = `M${p[0]} ${p[1]}`;
    for (let i = 2; i < p.length; i += 2) d += ` L${p[i]} ${p[i + 1]}`;
    return d;
  };

  function changeText(b: Block, runs: Run[]) {
    if (b.kind !== 'text') return;
    b.runs = runs;
    onchange();
  }
</script>

<div
  bind:this={el}
  bind:clientWidth={width}
  bind:clientHeight={height}
  class={`page paper-${page.paper}`}
  class:dark-paper={isDarkPaper(page.bg)}
  style:--paper={page.bg}
  class:editable
  class:drawing={editable && tool !== 'select'}
  role="group"
  aria-label={label}
  onpointerdown={onPageDown}
>
  {#each blocks as b (b.id)}
    <!-- Blocks are focusable so they can be moved with the arrow keys. -->
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <div
      class={`block ${b.kind}`}
      class:selected={editable && selected === b.id}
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
      <path d={path(s.p)} stroke={penColor(s.pen)} stroke-width={s.size} />
    {/each}
    {#if current && current.length >= 2}
      <path d={path(current)} stroke={penColor(pen)} stroke-width={penSize} />
    {/if}
  </svg>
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

  .page.editable {
    touch-action: none;
  }

  .block {
    position: absolute;
    transform-origin: center;
    user-select: none;
  }

  .editable .block {
    cursor: grab;
  }

  .block.selected {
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
    width: 28px;
    height: 28px;
    border: 3px solid #fff;
    border-radius: 50%;
    background: var(--nb-focus);
    cursor: nwse-resize;
    touch-action: none;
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
