<script lang="ts">
  /**
   * Crop a picture to a cover: drag to move it, zoom with the slider, the
   * mouse wheel or two fingers. Saves what's inside the frame.
   */
  import { onMount, untrack } from 'svelte';
  import MediaObject from './MediaObject.svelte';
  import type { ItemType } from './model';

  let {
    image,
    ratio = 0.72,
    title = 'Crop the cover',
    preview,
    onsave,
    oncancel,
  }: {
    image: Blob;
    ratio?: number;
    title?: string;
    /** Shows the crop as it will look at the top of the item's page. */
    preview?: { title: string; creator?: string; kind: string; type: ItemType; of?: { type: ItemType; genre?: string; tags?: string[] } };
    onsave: (cropped: Blob) => void | Promise<void>;
    oncancel: () => void;
  } = $props();

  const OUT_H = 900;
  let dialog = $state<HTMLDialogElement>();
  let frame = $state<HTMLDivElement>();
  let url = $state('');
  let natural = $state({ w: 0, h: 0 });
  let frameSize = $state({ w: 0, h: 0 });
  /** Zoom 1 = the picture just covers the frame. */
  let zoom = $state(1);
  /** Where the picture's centre sits, relative to the frame's centre, in frame pixels. */
  let off = $state({ x: 0, y: 0 });
  let saving = $state(false);

  onMount(() => {
    url = URL.createObjectURL(image);
    dialog?.showModal();
    return () => URL.revokeObjectURL(url);
  });

  const baseScale = $derived(natural.w && frameSize.w ? Math.max(frameSize.w / natural.w, frameSize.h / natural.h) : 1);
  const shown = $derived({ w: natural.w * baseScale * zoom, h: natural.h * baseScale * zoom });

  /** Keeps the picture covering the whole frame. */
  function clamp(o: { x: number; y: number }) {
    const mx = Math.max(0, (shown.w - frameSize.w) / 2);
    const my = Math.max(0, (shown.h - frameSize.h) / 2);
    return { x: Math.max(-mx, Math.min(mx, o.x)), y: Math.max(-my, Math.min(my, o.y)) };
  }
  // When the zoom shrinks the picture, pull it back so it still covers the frame.
  $effect(() => {
    void shown.w;
    untrack(() => {
      const c = clamp(off);
      if (c.x !== off.x || c.y !== off.y) off = c;
    });
  });

  // --- Pointers: one drags, two pinch ---
  const pointers = new Map<number, { x: number; y: number }>();
  let pinch: { d: number; zoom: number } | null = null;
  const dist = () => {
    const [a, b] = [...pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  function down(e: PointerEvent) {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) pinch = { d: dist(), zoom };
  }
  function move(e: PointerEvent) {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    if (pointers.size === 1) off = clamp({ x: off.x + e.clientX - p.x, y: off.y + e.clientY - p.y });
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pointers.size === 2 && pinch.d > 0) zoom = Math.max(1, Math.min(5, (pinch.zoom * dist()) / pinch.d));
  }
  function up(e: PointerEvent) {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
  }
  function wheel(e: WheelEvent) {
    e.preventDefault();
    zoom = Math.max(1, Math.min(5, zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08)));
  }
  function key(e: KeyboardEvent) {
    const step = e.shiftKey ? 30 : 8;
    const moves: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    const m = moves[e.key];
    if (m) {
      e.preventDefault();
      off = clamp({ x: off.x + m[0], y: off.y + m[1] });
    } else if (e.key === '+' || e.key === '=') zoom = Math.min(5, zoom * 1.1);
    else if (e.key === '-') zoom = Math.max(1, zoom / 1.1);
  }

  /** Draws what's inside the frame onto a canvas at most `maxH` tall. */
  function draw(source: CanvasImageSource, maxH: number): HTMLCanvasElement | null {
    if (!natural.w || !frameSize.w) return null;
    const k = 1 / (baseScale * zoom); // frame pixels → picture pixels
    const sw = frameSize.w * k;
    const sh = frameSize.h * k;
    const sx = natural.w / 2 - (frameSize.w / 2 + off.x) * k;
    const sy = natural.h / 2 - (frameSize.h / 2 + off.y) * k;
    const outH = Math.max(1, Math.min(maxH, Math.round(sh)));
    const outW = Math.max(1, Math.round(outH * ratio));
    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, sx, sy, sw, sh, 0, 0, outW, outH);
    return canvas;
  }

  // The preview is the real crop, redrawn small as you move and zoom.
  let imgEl = $state<HTMLImageElement>();
  let previewUrl = $state<string | undefined>();
  let frameReq = 0;
  $effect(() => {
    if (!preview || !imgEl || !natural.w) return;
    void [off.x, off.y, zoom, frameSize.w, frameSize.h];
    cancelAnimationFrame(frameReq);
    frameReq = requestAnimationFrame(() => {
      const c = draw(imgEl!, 320);
      if (c) previewUrl = c.toDataURL('image/jpeg', 0.85);
    });
  });

  async function save() {
    if (!natural.w || !frameSize.w) return;
    saving = true;
    try {
      const bitmap = await createImageBitmap(image);
      const canvas = draw(bitmap, OUT_H);
      bitmap.close();
      if (!canvas) throw new Error('no canvas');
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.9));
      if (blob) await onsave(blob);
    } finally {
      saving = false;
    }
  }
</script>

<dialog bind:this={dialog} class="crop" aria-labelledby="crop-title" oncancel={(e) => { e.preventDefault(); oncancel(); }}>
  <h2 id="crop-title">{title}</h2>
  <p class="hint">Drag to move the picture. Zoom with the slider, the mouse wheel or two fingers.</p>
  <!-- A custom control: drag, pinch and wheel, plus arrow keys and +/- for keyboards. -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
  <div
    class="frame"
    style:aspect-ratio={ratio}
    bind:this={frame}
    bind:clientWidth={frameSize.w}
    bind:clientHeight={frameSize.h}
    role="application"
    aria-label="Picture to crop. Arrow keys move it, plus and minus zoom."
    tabindex="0"
    onpointerdown={down}
    onpointermove={move}
    onpointerup={up}
    onpointercancel={up}
    onwheel={wheel}
    onkeydown={key}
  >
    {#if url}
      <img
        src={url}
        alt=""
        draggable="false"
        bind:this={imgEl}
        onload={(e) => (natural = { w: (e.currentTarget as HTMLImageElement).naturalWidth, h: (e.currentTarget as HTMLImageElement).naturalHeight })}
        style:width={`${shown.w}px`}
        style:height={`${shown.h}px`}
        style:transform={`translate(calc(-50% + ${off.x}px), calc(-50% + ${off.y}px))`}
      />
    {/if}
  </div>
  {#if preview && url}
    <div class="pv" role="img" aria-label="Preview on the item page">
      <figure class="pv-shelf">
        <MediaObject of={preview.of ?? preview} type={preview.type} title={preview.title} src={previewUrl} seed={preview.title} />
        <figcaption>Shelf</figcaption>
      </figure>
      <div class="pv-head">
        <figure class="pv-icon">
          <MediaObject of={preview.of ?? preview} type={preview.type} title={preview.title} src={previewUrl} flat />
          <figcaption>Its page</figcaption>
        </figure>
        <div class="pv-text">
          <p class="pv-kind">{preview.kind}</p>
          <p class="pv-title">{preview.title || 'Untitled'}</p>
          {#if preview.creator}<p class="pv-creator">{preview.creator}</p>{/if}
        </div>
      </div>
    </div>
  {/if}
  <label class="zoom">
    <span>Zoom</span>
    <input type="range" min="1" max="5" step="0.01" bind:value={zoom} />
  </label>
  <div class="row">
    <button type="button" class="ghost" onclick={() => { zoom = 1; off = { x: 0, y: 0 }; }}>Reset</button>
    <span class="grow"></span>
    <button type="button" class="ghost" onclick={oncancel}>Cancel</button>
    <button type="button" class="primary" disabled={saving || !natural.w} onclick={save}>{saving ? 'Saving…' : 'Save'}</button>
  </div>
</dialog>

<style>
  .crop {
    width: min(26rem, calc(100vw - 2rem));
    padding: var(--space-4);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
    color: var(--text);
  }

  .crop::backdrop {
    background: rgba(0, 0, 0, 0.55);
  }

  h2 {
    margin: 0 0 var(--space-1);
    font-size: var(--text-lg);
  }

  .hint {
    margin: 0 0 var(--space-3);
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .frame {
    position: relative;
    width: min(16rem, 100%);
    margin: 0 auto;
    overflow: hidden;
    border-radius: 4px;
    background: #111;
    cursor: grab;
    touch-action: none;
    user-select: none;
    box-shadow: 0 0 0 2px var(--accent);
  }

  .frame:active {
    cursor: grabbing;
  }

  .frame:focus-visible {
    outline: 3px solid var(--accent);
    outline-offset: 3px;
  }

  img {
    position: absolute;
    top: 50%;
    left: 50%;
    max-width: none;
    pointer-events: none;
  }

  .pv {
    display: flex;
    gap: var(--space-4);
    align-items: flex-end;
    margin-top: var(--space-3);
    padding: var(--space-3);
    border-radius: var(--radius-sm);
    background: var(--bg, var(--surface-2));
  }

  /* On the shelf, and at the top of the item's page: the same object, same sizes. */
  .pv-shelf,
  .pv-icon {
    display: flex;
    flex: none;
    flex-direction: column;
    justify-content: flex-end;
    gap: 0.3rem;
    margin: 0;
  }

  .pv-shelf {
    width: 6rem;
  }

  figcaption {
    color: var(--text-muted);
    font-size: var(--text-xs);
    text-align: center;
  }

  .pv-head {
    display: flex;
    flex: 1;
    gap: var(--space-3);
    align-items: flex-start;
    min-width: 0;
  }

  .pv-icon {
    width: 6rem;
  }

  .pv-text {
    min-width: 0;
  }

  .pv-text p {
    margin: 0;
  }

  .pv-kind {
    color: var(--text-muted);
    font-size: var(--text-xs);
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .pv-title {
    margin: var(--space-1) 0 !important;
    font-family: var(--font-display);
    font-size: var(--text-lg);
    font-weight: 700;
    line-height: 1.15;
    overflow-wrap: break-word;
    hyphens: auto;
  }

  .pv-creator {
    color: var(--text-muted);
  }

  .zoom {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    margin: var(--space-3) 0;
    font-size: var(--text-sm);
  }

  .zoom input {
    flex: 1;
    accent-color: var(--accent);
    min-height: var(--target);
  }

  .row {
    display: flex;
    gap: var(--space-2);
  }

  .grow {
    flex: 1;
  }

  button {
    min-height: var(--target);
    padding: 0 var(--space-4);
    border-radius: var(--radius-pill);
    font-weight: 700;
    cursor: pointer;
  }

  .primary {
    border: 0;
    background: var(--accent);
    color: var(--accent-text);
  }

  .ghost {
    border: 1px solid var(--border);
    background: var(--surface);
    color: var(--text);
  }
</style>
