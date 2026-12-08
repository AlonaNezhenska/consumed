<script lang="ts">
  import { onMount } from 'svelte';
  import type { Item } from './model';
  import { TYPE_ENERGY_COLORS } from './energy';
  import {
    LETTER_DROP_ORDER,
    decideOpeningMode,
    getOpeningTimings,
    hasSeenOpening,
    layoutPoster,
    markOpeningSeen,
    type OpeningMode,
    type PosterLetter,
  } from './opening';

  interface Props {
    items: Item[];
    ondone: () => void;
  }
  let { items, ondone }: Props = $props();

  const FONT = "'Arial Black', 'Helvetica Neue', Helvetica, Arial, system-ui, sans-serif";
  const TILE_COUNT = 12;
  const FALLBACK = ['#e85d3f', '#2b59c3', '#f2c14e', '#1d1d24', '#7fb069', '#c03fa1', '#ef8a62', '#4ecdc4', '#6b4e9b', '#ff6b9a', '#3a86ff', '#ffbe0b'];

  let mode = $state<OpeningMode>('full');
  let phase = $state<'covers' | 'pink' | 'fade'>('covers');
  let dropped = $state<Set<string>>(new Set());
  let coverUrls = $state<string[]>([]);
  let poster = $state<PosterLetter[]>([]);
  let dropMs = $state(560);

  /** Deterministic scatter, so the pile looks hand-thrown but the same every time. */
  const rand = (i: number, salt: number) => {
    const v = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
    return v - Math.floor(v);
  };
  const tiles = Array.from({ length: TILE_COUNT }, (_, i) => {
    const angle = i * 2.39996; // golden angle: arrivals from all around the page
    return {
      sx: Math.cos(angle) * 75,
      sy: Math.sin(angle) * 75,
      sr: (rand(i, 1) - 0.5) * 80,
      ex: (rand(i, 2) - 0.5) * 34,
      ey: (rand(i, 3) - 0.5) * 30,
      er: (rand(i, 4) - 0.5) * 26,
      delay: i * 55,
    };
  });

  const tileColors = $derived.by(() => {
    const live = items.filter((i) => i.deletedAt === undefined);
    return tiles.map((_, i) => (live[i] ? TYPE_ENERGY_COLORS[live[i]!.type].hex : FALLBACK[i % FALLBACK.length]!));
  });

  /** Glyph bounds measured in this browser's own font, so each letter can be stretched to fill its cell. */
  function measure(letter: string) {
    const ctx = document.createElement('canvas').getContext('2d');
    if (!ctx) return { left: 0, top: -72, width: 72, height: 72 };
    ctx.font = `900 100px ${FONT}`;
    const m = ctx.measureText(letter);
    const left = m.actualBoundingBoxLeft ?? 0;
    const right = m.actualBoundingBoxRight ?? m.width;
    const asc = m.actualBoundingBoxAscent ?? 72;
    const desc = m.actualBoundingBoxDescent ?? 0;
    return { left: -left, top: -asc, width: left + right, height: asc + desc };
  }
  const boxes: Record<string, ReturnType<typeof measure>> = {};

  function relayout() {
    poster = layoutPoster(window.innerWidth, window.innerHeight);
  }

  let finished = false;
  function finish() {
    if (finished) return;
    finished = true;
    markOpeningSeen();
    ondone();
  }

  onMount(() => {
    for (const l of LETTER_DROP_ORDER) boxes[l] = measure(l);
    relayout();

    const withCovers = items.filter((i) => i.cover && i.deletedAt === undefined).slice(0, TILE_COUNT);
    const urls = withCovers.map((i) => URL.createObjectURL(i.cover!));
    coverUrls = urls;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const chosen = decideOpeningMode(reduced, hasSeenOpening());
    mode = chosen;
    const t = getOpeningTimings(chosen);
    dropMs = t.dropMs;
    const timers: ReturnType<typeof setTimeout>[] = [];

    if (chosen === 'reduced') {
      phase = 'pink';
      dropped = new Set(LETTER_DROP_ORDER);
    } else {
      if (chosen === 'short') phase = 'pink';
      else timers.push(setTimeout(() => (phase = 'pink'), t.pinkAtMs));
      LETTER_DROP_ORDER.forEach((letter, idx) => {
        timers.push(setTimeout(() => (dropped = new Set([...dropped, letter])), t.lettersStartMs + idx * t.letterStepMs));
      });
    }
    timers.push(setTimeout(() => (phase = 'fade'), t.fadeOutAtMs));
    timers.push(setTimeout(finish, t.totalMs));

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        finish();
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', relayout);

    return () => {
      timers.forEach(clearTimeout);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', relayout);
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  });
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<div
  class="opening"
  class:pink={phase !== 'covers'}
  class:fade={phase === 'fade'}
  class:reduced={mode === 'reduced'}
  onclick={finish}
  role="region"
  aria-label="consumed"
  style:--drop-ms={`${dropMs}ms`}
>
  <span class="visually-hidden">consumed</span>

  {#if mode === 'full'}
    <!-- Your covers gather on a white page (materials/16.56.01.mp4). -->
    <div class="pile" aria-hidden="true">
      {#each tiles as tile, i (i)}
        <div
          class="tile"
          style:--sx={`${tile.sx}vmax`}
          style:--sy={`${tile.sy}vmax`}
          style:--sr={`${tile.sr}deg`}
          style:--ex={`${tile.ex}vmin`}
          style:--ey={`${tile.ey}vmin`}
          style:--er={`${tile.er}deg`}
          style:--delay={`${tile.delay}ms`}
          style:background={tileColors[i]}
        >
          {#if coverUrls[i]}<img src={coverUrls[i]} alt="" />{:else}<span class="tile-lines"></span>{/if}
        </div>
      {/each}
    </div>
  {/if}

  <!-- Then huge letters drop in, one after another: D, M, S, N, C (materials/16.56.09.jpeg). -->
  <div class="poster" aria-hidden="true">
    {#each poster as cell (cell.letter)}
      {#if dropped.has(cell.letter) && boxes[cell.letter]}
        {@const b = boxes[cell.letter]!}
        <div
          class="cell"
          style:left={`${cell.x}px`}
          style:top={`${cell.y}px`}
          style:width={`${cell.w}px`}
          style:height={`${cell.h}px`}
          style:--rot={`${cell.rot}deg`}
        >
          <svg class="glyph" viewBox={`${b.left} ${b.top} ${b.width} ${b.height}`} preserveAspectRatio="none">
            <text x="0" y="0" font-family={FONT} font-weight="900" font-size="100">{cell.letter}</text>
          </svg>
        </div>
      {/if}
    {/each}
  </div>

  <button type="button" class="skip" onclick={(e) => { e.stopPropagation(); finish(); }}>Skip</button>
</div>

<style>
  .opening {
    position: fixed;
    inset: 0;
    z-index: 100;
    overflow: hidden;
    background: #ffffff;
    transition: background-color 420ms ease, opacity 380ms ease;
    cursor: pointer;
  }

  .opening.pink {
    background: #fdeef2;
  }

  .opening.fade {
    opacity: 0;
    pointer-events: none;
  }

  /* ---------- Covers gather ---------- */
  .pile {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    transition:
      transform 420ms cubic-bezier(0.5, 0, 0.75, 0),
      opacity 380ms ease;
  }

  .opening.pink .pile {
    transform: scale(0.7);
    opacity: 0;
  }

  .tile {
    position: absolute;
    width: clamp(84px, 24vmin, 200px);
    aspect-ratio: 3 / 4;
    border-radius: 4px;
    overflow: hidden;
    box-shadow:
      0 18px 40px rgb(20 10 20 / 0.18),
      0 2px 6px rgb(20 10 20 / 0.1);
    animation: gather 900ms cubic-bezier(0.18, 0.85, 0.25, 1) var(--delay) both;
  }

  .tile img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  /* Placeholder covers: a hint of a title block, like a real jacket. */
  .tile-lines {
    position: absolute;
    left: 12%;
    right: 22%;
    bottom: 12%;
    height: 14%;
    border-top: 3px solid rgb(255 255 255 / 0.75);
    border-bottom: 3px solid rgb(255 255 255 / 0.45);
  }

  @keyframes gather {
    from {
      opacity: 0;
      transform: translate(var(--sx), var(--sy)) rotate(var(--sr)) scale(1.25);
    }
    20% {
      opacity: 1;
    }
    to {
      opacity: 1;
      transform: translate(var(--ex), var(--ey)) rotate(var(--er)) scale(1);
    }
  }

  /* ---------- CNSMD poster ---------- */
  .poster {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }

  .cell {
    position: absolute;
    transform: rotate(var(--rot));
  }

  .glyph {
    display: block;
    width: 100%;
    height: 100%;
    overflow: visible;
    fill: #121014;
    transform-origin: 50% 100%;
    animation: drop var(--drop-ms, 560ms) both;
  }

  /* Falls fast, lands with a little squash, settles. */
  @keyframes drop {
    0% {
      transform: translateY(-120vh);
      animation-timing-function: cubic-bezier(0.55, 0, 0.9, 0.4);
    }
    62% {
      transform: translateY(0) scale(1.03, 0.9);
      animation-timing-function: cubic-bezier(0.2, 0.7, 0.3, 1);
    }
    82% {
      transform: translateY(-1.5%) scale(0.99, 1.02);
    }
    100% {
      transform: translateY(0) scale(1, 1);
    }
  }

  .opening.reduced .glyph {
    animation: appear 200ms ease both;
  }

  @keyframes appear {
    from {
      opacity: 0;
    }
  }

  .skip {
    position: fixed;
    right: var(--space-4);
    bottom: calc(var(--space-4) + env(safe-area-inset-bottom));
    min-height: var(--target);
    padding: 0 var(--space-4);
    border: 1px solid rgb(18 16 20 / 0.18);
    border-radius: var(--radius-pill);
    background: rgb(255 255 255 / 0.9);
    color: #121014;
    font-size: var(--text-sm);
    font-weight: 700;
    cursor: pointer;
    backdrop-filter: blur(8px);
  }
</style>
