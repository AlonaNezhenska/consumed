<script lang="ts">
  import { decorById } from './catalog';
  import DecorPiece from './DecorPiece.svelte';
  import type { Placed } from './store';

  /**
   * One layer of decorations on a shelf: behind your media or in front of it.
   * While decorating, pieces can be dragged, tapped to select, and moved with the keyboard.
   * Otherwise they ignore taps, so your books and films are always easy to open.
   */
  interface Props {
    pieces: Placed[];
    layer: 'front' | 'back';
    editing: boolean;
    motion: boolean;
    selected: string | null;
    onselect: (uid: string) => void;
    onmove: (uid: string, patch: Partial<Placed>) => void;
    onremove: (uid: string) => void;
  }
  let { pieces, layer, editing, motion, selected, onselect, onmove, onremove }: Props = $props();

  const mine = $derived(pieces.filter((p) => p.layer === layer));

  let box = $state<HTMLElement>();
  let drag: { uid: string; id: number; sx: number; sy: number; px: number; py: number; moved: boolean } | null = null;

  function down(e: PointerEvent, p: Placed) {
    if (!editing || e.button !== 0) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag = { uid: p.uid, id: e.pointerId, sx: e.clientX, sy: e.clientY, px: p.x, py: p.y, moved: false };
    onselect(p.uid);
  }

  function move(e: PointerEvent) {
    if (!drag || drag.id !== e.pointerId || !box) return;
    const r = box.getBoundingClientRect();
    const dx = e.clientX - drag.sx;
    const dy = e.clientY - drag.sy;
    if (!drag.moved && Math.hypot(dx, dy) < 3) return;
    drag.moved = true;
    onmove(drag.uid, { x: drag.px + (dx / r.width) * 100, y: drag.py + (dy / r.height) * 100 });
  }

  function up(e: PointerEvent) {
    if (drag?.id === e.pointerId) drag = null;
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
          onpointerdown={(e) => down(e, p)}
          onpointermove={move}
          onpointerup={up}
          onpointercancel={up}
          onclick={() => onselect(p.uid)}
          onkeydown={(e) => key(e, p)}
        >
          <DecorPiece piece={p} {motion} />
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

<style>
  .decor-layer {
    position: absolute;
    inset: 0;
    pointer-events: none;
    --u: clamp(26px, 5.5vw, 42px);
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
    border-radius: 6px;
  }

  .editing .placed:active {
    cursor: grabbing;
  }

  .editing .placed.selected {
    outline: 2px dashed var(--accent, #8a4b26);
    outline-offset: 4px;
  }

  .editing .placed:focus-visible {
    outline: 3px solid var(--focus);
    outline-offset: 4px;
  }
</style>
