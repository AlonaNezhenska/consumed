<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { ImageError, cropPhoto, turnPhoto, type CroppedPhoto } from '../image';
  import { WHOLE, keepFold, moveCorner, moveRect, splitAt, turnRect, type Corner, type Rect } from './photoCrop';

  /**
   * Before a photo of a paper notebook goes in: cut away what isn't the page,
   * and say whether it shows one page or two. Two are divided at the fold.
   * Also crops a photo that's already on a page (`placed`), or spreads it over two.
   */
  interface Props {
    file: Blob;
    placed?: boolean;
    /** Start with two pages. */
    pair?: boolean;
    /** Which photo this is, when several were picked. */
    at?: number;
    of?: number;
    /** `quarters`: how many quarter turns clockwise it was given; `part` is of the turned photo. */
    onadd: (pages: CroppedPhoto[], part: Rect, quarters: number) => void;
    onskip: () => void;
  }
  let { file, placed = false, pair = false, at = 1, of = 1, onadd, onskip }: Props = $props();

  let dialog = $state<HTMLDialogElement>();
  let stage = $state<HTMLDivElement>();
  let url = $state('');
  let ready = $state(false);
  let saving = $state(false);
  let error = $state('');
  let two = $state(untrack(() => pair));
  /** Said by you, so turning the photo doesn't change it. */
  let chosen = untrack(() => placed);
  let shown = untrack(() => file);
  let quarters = 0;
  let turning = $state(false);
  let rect = $state<Rect>({ ...WHOLE });
  let foldAt = $state(0.5);
  const fold = $derived(keepFold(rect, foldAt));

  onMount(() => {
    url = URL.createObjectURL(untrack(() => file));
    dialog?.showModal();
    return () => URL.revokeObjectURL(url);
  });

  function loaded(e: Event) {
    const img = e.currentTarget as HTMLImageElement;
    // A wide photo is most likely an open notebook.
    if (!chosen) two = img.naturalWidth > img.naturalHeight * 1.1;
    ready = true;
  }

  /** A quarter turn to the right, keeping the part chosen so far. */
  async function turn() {
    if (turning || saving) return;
    turning = true;
    error = '';
    try {
      const q = (quarters + 1) % 4;
      shown = q ? (await turnPhoto(file, q, 4096)).image : file;
      quarters = q;
      rect = turnRect(rect);
      foldAt = rect.x + rect.w / 2;
      URL.revokeObjectURL(url);
      url = URL.createObjectURL(shown);
    } catch (e) {
      error = e instanceof ImageError ? e.message : 'That photo couldn’t be turned.';
    } finally {
      turning = false;
    }
  }

  type Part = Corner | 'fold' | 'box';
  const CORNERS: [Corner, string][] = [['tl', 'Top left'], ['tr', 'Top right'], ['bl', 'Bottom left'], ['br', 'Bottom right']];

  let drag: { id: number; part: Part; x: number; y: number; rect: Rect; fold: number } | null = null;

  function shift(part: Part, from: Rect, fromFold: number, dx: number, dy: number) {
    if (part === 'fold') foldAt = keepFold(from, fromFold + dx);
    else if (part === 'box') {
      rect = moveRect(from, dx, dy);
      foldAt = fromFold + rect.x - from.x;
    } else rect = moveCorner(from, part, dx, dy);
  }
  function down(e: PointerEvent, part: Part) {
    if (drag || saving) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, part, x: e.clientX, y: e.clientY, rect: { ...rect }, fold };
  }
  function move(e: PointerEvent) {
    const box = stage?.getBoundingClientRect();
    if (!drag || drag.id !== e.pointerId || !box?.width || !box.height) return;
    shift(drag.part, drag.rect, drag.fold, (e.clientX - drag.x) / box.width, (e.clientY - drag.y) / box.height);
  }
  function up(e: PointerEvent) {
    if (drag?.id === e.pointerId) drag = null;
  }
  function key(e: KeyboardEvent, part: Part) {
    const s = e.shiftKey ? 0.05 : 0.01;
    const by = ({ ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] } as Record<string, [number, number]>)[e.key];
    if (!by || saving) return;
    e.preventDefault();
    shift(part, { ...rect }, fold, ...by);
  }

  async function add() {
    saving = true;
    error = '';
    try {
      onadd(await cropPhoto(shown, two ? splitAt(rect, fold) : [rect], 1600), { ...rect }, quarters);
    } catch (e) {
      error = e instanceof ImageError ? e.message : 'That photo couldn’t be added.';
      saving = false;
    }
  }

  const pct = (n: number) => `${n * 100}%`;
</script>

<dialog bind:this={dialog} class="photo-crop" aria-labelledby="photo-crop-title" oncancel={(e) => { e.preventDefault(); if (!saving) onskip(); }}>
  <h2 id="photo-crop-title">{placed ? 'Crop photo' : 'Page from photo'}{#if of > 1}{' '}<span class="count">· {at} of {of}</span>{/if}</h2>
  <p class="hint">{placed && !two ? 'Drag the corners to what you want to keep.' : `Drag the corners to the edges of the ${two ? 'pages, and the middle line to the fold' : 'page'}.`}</p>

  <div class="how">
  <fieldset>
    <legend class="visually-hidden">{placed ? 'Where it goes' : 'What the photo shows'}</legend>
    <label><input type="radio" name="photo-pages" checked={!two} onchange={() => { two = false; chosen = true; }} /> One page</label>
    <label><input type="radio" name="photo-pages" checked={two} onchange={() => { two = true; chosen = true; }} /> Two pages</label>
  </fieldset>
  <button type="button" class="turn" disabled={!ready || turning || saving} onclick={turn}><span aria-hidden="true">↻</span> Turn</button>
  </div>

  <div class="room">
    <div class="stage" bind:this={stage}>
      {#if url}<img src={url} alt="" draggable="false" onload={loaded} onerror={() => (error = 'That image couldn’t be opened. Try a JPEG or PNG.')} />{/if}
      {#if ready}
        <div class="shade"><div style:left={pct(rect.x)} style:top={pct(rect.y)} style:width={pct(rect.w)} style:height={pct(rect.h)}></div></div>
        <!-- Dragging inside moves the whole crop; the corners do the same job by keyboard. -->
        <div
          class="box"
          role="presentation"
          style:left={pct(rect.x)}
          style:top={pct(rect.y)}
          style:width={pct(rect.w)}
          style:height={pct(rect.h)}
          onpointerdown={(e) => down(e, 'box')}
          onpointermove={move}
          onpointerup={up}
          onpointercancel={up}
        ></div>
        {#if two}
          <div
            class="fold"
            role="slider"
            tabindex="0"
            aria-label="Fold between the pages"
            aria-orientation="horizontal"
            aria-valuemin="0"
            aria-valuemax="100"
            aria-valuenow={Math.round(((fold - rect.x) / rect.w) * 100)}
            style:left={pct(fold)}
            style:top={pct(rect.y)}
            style:height={pct(rect.h)}
            onpointerdown={(e) => down(e, 'fold')}
            onpointermove={move}
            onpointerup={up}
            onpointercancel={up}
            onkeydown={(e) => key(e, 'fold')}
          ></div>
        {/if}
        {#each CORNERS as [c, label] (c)}
          <button
            type="button"
            class="corner"
            aria-label={`${label} corner. Arrow keys move it.`}
            style:left={pct(c === 'tl' || c === 'bl' ? rect.x : rect.x + rect.w)}
            style:top={pct(c === 'tl' || c === 'tr' ? rect.y : rect.y + rect.h)}
            onpointerdown={(e) => down(e, c)}
            onpointermove={move}
            onpointerup={up}
            onpointercancel={up}
            onkeydown={(e) => key(e, c)}
          ></button>
        {/each}
      {/if}
    </div>
  </div>

  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <div class="row">
    <button type="button" class="ghost" disabled={saving} onclick={onskip}>{of > 1 ? 'Skip this photo' : 'Cancel'}</button>
    <button type="button" class="primary" disabled={!ready || turning || saving} onclick={add}>{saving ? (placed ? 'Cropping…' : 'Adding…') : placed ? (two ? 'Put on two pages' : 'Crop') : two ? 'Add two pages' : 'Add page'}</button>
  </div>
</dialog>

<style>
  .photo-crop {
    width: min(40rem, calc(100vw - 1rem));
    max-height: calc(100dvh - 1rem);
    padding: var(--space-4);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
    color: var(--text);
  }

  .photo-crop::backdrop {
    background: rgba(0, 0, 0, 0.55);
  }

  h2 {
    margin: 0 0 var(--space-1);
    font-size: var(--text-lg);
  }

  .count,
  .hint {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .hint {
    margin: 0 0 var(--space-2);
  }

  .how {
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--space-4);
    align-items: center;
    justify-content: space-between;
  }

  fieldset {
    display: flex;
    gap: var(--space-4);
    margin: 0;
    padding: 0;
    border: 0;
  }

  .how label {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    min-height: var(--target);
    cursor: pointer;
  }

  .how input {
    accent-color: var(--accent);
  }

  /* Space around the photo, so corners at its very edge can still be grabbed. */
  .room {
    padding: 14px;
    text-align: center;
  }

  .stage {
    position: relative;
    display: inline-block;
    max-width: 100%;
    vertical-align: top;
    user-select: none;
  }

  img {
    display: block;
    max-width: 100%;
    max-height: 55dvh;
    pointer-events: none;
  }

  .shade {
    position: absolute;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
  }

  .shade div {
    position: absolute;
    box-shadow: 0 0 0 200vmax rgb(0 0 0 / 0.6);
  }

  .box {
    position: absolute;
    box-sizing: border-box;
    outline: 2px solid #fff;
    box-shadow: 0 0 0 3px rgb(0 0 0 / 0.5);
    cursor: move;
    touch-action: none;
  }

  .corner {
    position: absolute;
    width: 44px;
    height: 44px;
    padding: 0;
    border: 0;
    background: none;
    transform: translate(-50%, -50%);
    cursor: grab;
    touch-action: none;
  }

  .corner::before {
    content: '';
    position: absolute;
    inset: 11px;
    border: 3px solid #fff;
    border-radius: 50%;
    background: var(--accent);
    box-shadow: 0 1px 4px rgb(0 0 0 / 0.6);
  }

  .fold {
    position: absolute;
    width: 44px;
    transform: translateX(-50%);
    cursor: ew-resize;
    touch-action: none;
  }

  .fold::before {
    content: '';
    position: absolute;
    top: 0;
    bottom: 0;
    left: 50%;
    border-left: 3px dashed #fff;
    transform: translateX(-50%);
    filter: drop-shadow(0 0 2px #000);
  }

  .fold::after {
    content: '↔';
    position: absolute;
    top: 50%;
    left: 50%;
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    border: 3px solid #fff;
    border-radius: 50%;
    background: var(--accent);
    color: var(--accent-text);
    transform: translate(-50%, -50%);
  }

  .error {
    margin: var(--space-2) 0;
    color: var(--danger, #b42318);
  }

  .row {
    display: flex;
    justify-content: flex-end;
    gap: var(--space-2);
    margin-top: var(--space-2);
  }

  .row button,
  .turn {
    min-height: var(--target);
    padding: 0 var(--space-4);
    border: 1px solid var(--border);
    border-radius: var(--radius-pill);
    background: var(--surface);
    color: var(--text);
    font-weight: 700;
    cursor: pointer;
  }

  .row .primary {
    border-color: transparent;
    background: var(--accent);
    color: var(--accent-text);
  }

  .row button:disabled,
  .turn:disabled {
    opacity: 0.6;
    cursor: default;
  }
</style>
