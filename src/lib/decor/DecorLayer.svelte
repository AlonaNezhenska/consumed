<script lang="ts">
  import { decorById } from './catalog';
  import DecorPiece from './DecorPiece.svelte';
  import type { Placed } from './store';

  /**
   * Decorations on one board of a shelf: behind your media or in front of it.
   * While decorating, a piece is selected with a tap and then handled like a
   * picture in a document: drag it to move (onto another board too), pull a
   * corner to resize, pull the round handle to turn it.
   * Otherwise they ignore taps, so your books and films are always easy to open.
   */
  interface Props {
    pieces: Placed[];
    layer: 'front' | 'back';
    shelf: string;
    row: number;
    editing: boolean;
    motion: boolean;
    selected: string | null;
    onselect: (uid: string) => void;
    onmove: (uid: string, patch: Partial<Placed>) => void;
    onremove: (uid: string) => void;
    onduplicate: (uid: string) => void;
    /** Opens the settings of a piece: its colour, words, photo and light. */
    onsettings: (uid: string) => void;
  }
  let { pieces, layer, shelf, row, editing, motion, selected, onselect, onmove, onremove, onduplicate, onsettings }: Props = $props();

  const mine = $derived(pieces.filter((p) => p.layer === layer));

  let box = $state<HTMLElement>();

  type Mode = 'move' | 'resize' | 'rotate';
  let drag: {
    mode: Mode; uid: string; id: number; sx: number; sy: number; p: Placed; moved: boolean;
    /** The piece's anchor on screen, for resizing and turning. */
    ax: number; ay: number; startDist: number; startAngle: number;
  } | null = null;

  const angle = (x: number, y: number, ax: number, ay: number) => (Math.atan2(y - ay, x - ax) * 180) / Math.PI;

  function begin(e: PointerEvent, p: Placed, mode: Mode) {
    if (!editing || e.button !== 0 || !box) return;
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const r = box.getBoundingClientRect();
    const ax = r.left + (p.x / 100) * r.width;
    const ay = r.top + (p.y / 100) * r.height;
    drag = {
      mode, uid: p.uid, id: e.pointerId, sx: e.clientX, sy: e.clientY, p: { ...p }, moved: false, ax, ay,
      startDist: Math.max(8, Math.hypot(e.clientX - ax, e.clientY - ay)),
      startAngle: angle(e.clientX, e.clientY, ax, ay),
    };
    onselect(p.uid);
  }

  function move(e: PointerEvent) {
    if (!drag || drag.id !== e.pointerId || !box) return;
    const dx = e.clientX - drag.sx;
    const dy = e.clientY - drag.sy;
    if (!drag.moved && Math.hypot(dx, dy) < 3) return;
    drag.moved = true;
    if (drag.mode === 'move') {
      const r = box.getBoundingClientRect();
      onmove(drag.uid, { x: drag.p.x + (dx / r.width) * 100, y: drag.p.y + (dy / r.height) * 100 });
    } else if (drag.mode === 'resize') {
      const d = Math.hypot(e.clientX - drag.ax, e.clientY - drag.ay);
      onmove(drag.uid, { scale: drag.p.scale * (d / drag.startDist) });
    } else {
      let rot = drag.p.rot + angle(e.clientX, e.clientY, drag.ax, drag.ay) - drag.startAngle;
      rot = ((rot + 540) % 360) - 180;
      // Snaps to straight when close, like a document editor.
      if (Math.abs(rot) < 4) rot = 0;
      onmove(drag.uid, { rot: Math.round(rot) });
    }
  }

  function end(e: PointerEvent) {
    if (!drag || drag.id !== e.pointerId) return;
    const d = drag;
    drag = null;
    if (d.mode !== 'move' || !d.moved) return;
    // Dropped over another board of this shelf: it moves there.
    const target = document
      .elementsFromPoint(e.clientX, e.clientY)
      .map((el) => (el as HTMLElement).closest<HTMLElement>('.shelf-row'))
      .find((el) => el && el.dataset.shelf === shelf);
    const to = target ? Number(target.dataset.row) : row;
    if (target && to !== row) {
      const r = target.getBoundingClientRect();
      onmove(d.uid, {
        row: to,
        x: ((e.clientX - r.left) / r.width) * 100,
        y: Math.min(98, ((e.clientY - r.top) / r.height) * 100 + 4),
      });
    }
  }

  function key(e: KeyboardEvent, p: Placed) {
    const step = e.shiftKey ? 5 : 1;
    const patch: Partial<Placed> | null =
      e.key === 'ArrowLeft' ? { x: p.x - step }
      : e.key === 'ArrowRight' ? { x: p.x + step }
      : e.key === 'ArrowUp' ? { y: p.y - step }
      : e.key === 'ArrowDown' ? { y: p.y + step }
      : e.key === '+' || e.key === '=' ? { scale: p.scale * 1.12 }
      : e.key === '-' ? { scale: p.scale / 1.12 }
      : e.key === ']' ? { rot: p.rot + 10 }
      : e.key === '[' ? { rot: p.rot - 10 }
      : null;
    if (patch) {
      e.preventDefault();
      onmove(p.uid, patch);
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      onremove(p.uid);
    }
  }

  const chosen = $derived(mine.find((p) => p.uid === selected && decorById(p.kind)));

  const CORNERS = ['nw', 'ne', 'sw', 'se'] as const;
</script>

<div class="decor-layer {layer}" class:editing bind:this={box} aria-hidden={editing ? undefined : 'true'}>
  {#each mine as p (p.uid)}
    {@const def = decorById(p.kind)}
    {#if def}
      {#if editing}
        <button
          type="button"
          class="placed"
          class:wide={def.wide}
          class:hangs={def.hangs}
          class:selected={selected === p.uid}
          aria-label={`${def.name}${p.text ? `: ${p.text}` : ''}. Drag to move; arrows move, + and − resize, [ and ] turn, Delete removes.`}
          aria-pressed={selected === p.uid}
          style:left={`${p.x}%`}
          style:top={`${p.y}%`}
          style:--s={p.scale}
          style:--rot={`${p.rot}deg`}
          onpointerdown={(e) => begin(e, p, 'move')}
          onpointermove={move}
          onpointerup={end}
          onpointercancel={end}
          onclick={() => onselect(p.uid)}
          onkeydown={(e) => key(e, p)}
        >
          <DecorPiece piece={p} {motion} />
          {#if selected === p.uid}
            <!-- Handles like a picture in a document: corners resize, the round one turns. -->
            <span class="frame" aria-hidden="true">
              {#each CORNERS as c (c)}
                <span
                  class="handle {c}"
                  onpointerdown={(e) => begin(e, p, 'resize')}
                  onpointermove={move}
                  onpointerup={end}
                  onpointercancel={end}
                ></span>
              {/each}
              <span class="stem"></span>
              <span
                class="spin"
                onpointerdown={(e) => begin(e, p, 'rotate')}
                onpointermove={move}
                onpointerup={end}
                onpointercancel={end}
              >↻</span>
            </span>
          {/if}
        </button>
      {:else}
        <span
          class="placed"
          class:wide={def.wide}
          class:hangs={def.hangs}
          style:left={`${p.x}%`}
          style:top={`${p.y}%`}
          style:--s={p.scale}
          style:--rot={`${p.rot}deg`}
        >
          <DecorPiece piece={p} {motion} />
        </span>
      {/if}
    {/if}
  {/each}
</div>

{#if editing && chosen}
  {@const p = chosen}
  {@const def = decorById(p.kind)!}
  <!-- Beside the layer, not in it, so the light of the shelf doesn't fall on it. -->
  <div class="mini" class:above={def.hangs} style:left={`${p.x}%`} style:--x={`${p.x}%`} style:top={`${p.y}%`}>
    <button type="button" onclick={() => onmove(p.uid, { layer: p.layer === 'front' ? 'back' : 'front' })}>
      {p.layer === 'front' ? 'Behind' : 'In front'}
    </button>
    {#if def.glow}
      <button type="button" onclick={() => onmove(p.uid, { glowEnabled: p.glowEnabled === false })}>{p.glowEnabled === false ? 'Light on' : 'Light off'}</button>
    {/if}
    {#if def.glow || def.colors || def.photo || def.text !== undefined}
      <button type="button" onclick={() => onsettings(p.uid)}>Settings</button>
    {/if}
    <button type="button" onclick={() => onduplicate(p.uid)}>Copy</button>
    <button type="button" class="danger" onclick={() => onremove(p.uid)}>Remove</button>
  </div>
{/if}

<style>
  .decor-layer {
    position: absolute;
    inset: 0;
    pointer-events: none;
    --u: calc(clamp(32px, 7vw, 56px) * var(--decor-size, 1));
  }

  .decor-layer.back {
    z-index: 0;
  }

  .decor-layer.front {
    z-index: 2;
  }

  .placed {
    position: absolute;
    display: block;
    margin: 0;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    font-size: calc(var(--u) * var(--s, 1));
    line-height: 1;
    transform: translate(-50%, -100%) rotate(var(--rot, 0deg));
    transform-origin: 50% 100%;
  }

  .placed.hangs {
    transform: translate(-50%, 0) rotate(var(--rot, 0deg));
    transform-origin: 50% 0;
  }

  .placed.wide {
    width: calc(46% * var(--s, 1));
  }

  .editing .placed {
    pointer-events: auto;
    cursor: grab;
    touch-action: none;
    border-radius: 2px;
  }

  .editing .placed:active {
    cursor: grabbing;
  }

  .editing .placed.selected {
    z-index: 5;
  }

  .editing .placed:focus-visible {
    outline: 3px solid var(--focus);
    outline-offset: 6px;
  }

  /* ---------- Selection frame and handles ---------- */
  .frame {
    position: absolute;
    inset: -6px;
    border: 1.5px solid #3b82f6;
    pointer-events: none;
  }

  .handle,
  .spin {
    position: absolute;
    pointer-events: auto;
    touch-action: none;
    background: #fff;
    border: 1.5px solid #3b82f6;
    box-shadow: 0 1px 3px rgb(0 0 0 / 0.3);
  }

  .handle {
    width: 12px;
    height: 12px;
    border-radius: 2px;
  }

  /* A bigger invisible area for fingers. */
  .handle::before,
  .spin::before {
    content: '';
    position: absolute;
    inset: -10px;
  }

  .nw { left: -7px; top: -7px; cursor: nwse-resize; }
  .ne { right: -7px; top: -7px; cursor: nesw-resize; }
  .sw { left: -7px; bottom: -7px; cursor: nesw-resize; }
  .se { right: -7px; bottom: -7px; cursor: nwse-resize; }

  .stem {
    position: absolute;
    left: 50%;
    top: -22px;
    width: 1.5px;
    height: 16px;
    background: #3b82f6;
  }

  .spin {
    left: 50%;
    top: -38px;
    display: grid;
    place-items: center;
    width: 18px;
    height: 18px;
    margin-left: -8px;
    border-radius: 50%;
    color: #3b82f6;
    font-size: 12px;
    line-height: 1;
    cursor: grab;
  }

  /* Hanging pieces turn from the bottom handle instead. */
  .hangs .stem {
    top: auto;
    bottom: -22px;
  }

  .hangs .spin {
    top: auto;
    bottom: -38px;
  }

  /* ---------- The little bar under a selected piece ---------- */
  .mini {
    position: absolute;
    z-index: 6;
    display: flex;
    gap: 2px;
    padding: 3px;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: var(--surface);
    box-shadow: 0 4px 14px rgb(0 0 0 / 0.2);
    /* By as much as it is along the shelf, so it never runs off either end. */
    transform: translate(calc(var(--x) * -1), 0.9rem);
    max-width: 100%;
    pointer-events: auto;
    white-space: nowrap;
  }

  .mini.above {
    transform: translate(calc(var(--x) * -1), calc(-100% - 0.6rem));
  }

  .mini button {
    min-height: 2.25rem;
    padding: 0 0.75rem;
    border: 0;
    border-radius: 999px;
    background: none;
    color: var(--text);
    font: inherit;
    font-size: var(--text-sm);
    cursor: pointer;
  }

  @media (max-width: 40rem) {
    .mini button {
      padding: 0 0.55rem;
    }
  }

  .mini button:hover,
  .mini button:focus-visible {
    background: var(--surface-2);
  }

  .mini .danger {
    color: var(--danger, #b3261e);
  }
</style>
