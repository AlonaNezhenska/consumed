<script lang="ts">
  import { onMount } from 'svelte';
  import type { Item } from './model';
  import { TYPE_ENERGY_COLORS } from './energy';
  import {
    LETTER_DROP_ORDER,
    decideOpeningMode,
    getOpeningTimings,
    hasSeenOpening,
    markOpeningSeen,
    type OpeningMode,
  } from './opening';

  interface Props {
    items: Item[];
    ondone: () => void;
  }
  let { items, ondone }: Props = $props();

  let mode = $state<OpeningMode>('full');
  let phase = $state<'covers' | 'pink' | 'fade'>('covers');
  let visibleLetters = $state<Set<string>>(new Set());
  let coverUrls = $state<string[]>([]);

  // Horizontal editorial filmstrip burst across the center of the white page (materials/16.56.01.mp4):
  // small tiles at outer edges, larger overlapping covers through the center.
  const SLOTS = [
    { x: -38, y: 2, w: 28, h: 40, color: '#1b1d22' },
    { x: -29, y: -4, w: 46, h: 64, color: '#7c3aed' },
    { x: -18, y: 5, w: 66, h: 90, color: '#dc2626' },
    { x: -7, y: -6, w: 82, h: 112, color: '#2563eb' },
    { x: 5, y: 4, w: 86, h: 118, color: '#141418' },
    { x: 17, y: -5, w: 68, h: 94, color: '#65c828' },
    { x: 28, y: 6, w: 48, h: 68, color: '#f5c842' },
    { x: 37, y: -2, w: 26, h: 38, color: '#c026d3' },
  ] as const;

  // Massive, cropped, nearly-touching poster grid (inspired by materials/16.56.09.jpeg CREATE cover).
  const LETTER_POS: Record<(typeof LETTER_DROP_ORDER)[number], { area: string; tx: string; ty: string; rot: string }> = {
    C: { area: 'c', tx: '-10%', ty: '-6%', rot: '-1.5deg' },
    N: { area: 'n', tx: '8%', ty: '-4%', rot: '1.5deg' },
    S: { area: 's', tx: '-8%', ty: '0%', rot: '1deg' },
    M: { area: 'm', tx: '8%', ty: '2%', rot: '-1deg' },
    D: { area: 'd', tx: '0%', ty: '6%', rot: '0deg' },
  };

  let finished = false;
  function finish() {
    if (finished) return;
    finished = true;
    markOpeningSeen();
    ondone();
  }

  onMount(() => {
    const withCovers = items.filter((i) => i.cover && i.deletedAt === undefined).slice(0, SLOTS.length);
    const urls = withCovers.map((i) => URL.createObjectURL(i.cover!));
    coverUrls = urls;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const chosen = decideOpeningMode(reduced, hasSeenOpening());
    mode = chosen;
    const t = getOpeningTimings(chosen);
    const timers: ReturnType<typeof setTimeout>[] = [];

    if (chosen === 'reduced') {
      phase = 'pink';
      visibleLetters = new Set(LETTER_DROP_ORDER);
      timers.push(setTimeout(() => (phase = 'fade'), t.fadeOutAtMs));
      timers.push(setTimeout(finish, t.totalMs));
    } else {
      if (chosen === 'short') {
        phase = 'pink';
      } else {
        timers.push(setTimeout(() => (phase = 'pink'), t.pinkAtMs));
      }

      LETTER_DROP_ORDER.forEach((letter, idx) => {
        timers.push(
          setTimeout(() => {
            visibleLetters = new Set([...visibleLetters, letter]);
          }, t.lettersStartMs + idx * t.letterStepMs),
        );
      });

      timers.push(setTimeout(() => (phase = 'fade'), t.fadeOutAtMs));
      timers.push(setTimeout(finish, t.totalMs));
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        finish();
      }
    };
    window.addEventListener('keydown', onKey);

    return () => {
      timers.forEach(clearTimeout);
      window.removeEventListener('keydown', onKey);
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  });

  const placeholderColors = $derived(
    items.length > 0
      ? items.slice(0, SLOTS.length).map((i) => TYPE_ENERGY_COLORS[i.type].hex)
      : SLOTS.map((s) => s.color),
  );
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<div
  class="opening"
  class:pink={phase === 'pink' || phase === 'fade'}
  class:fade={phase === 'fade'}
  class:reduced={mode === 'reduced'}
  onclick={finish}
  role="region"
  aria-label="consumed"
>
  <span class="visually-hidden">consumed</span>

  {#if mode === 'full' && phase === 'covers'}
    <div class="covers-stage" aria-hidden="true">
      {#each SLOTS as slot, i (i)}
        <div
          class="cover-tile"
          style:--x={`${slot.x}vw`}
          style:--y={`${slot.y}vh`}
          style:--w={`${slot.w}px`}
          style:--h={`${slot.h}px`}
          style:--delay={`${i * 55}ms`}
          style:background={placeholderColors[i] ?? slot.color}
        >
          {#if coverUrls[i]}
            <img src={coverUrls[i]} alt="" />
          {/if}
        </div>
      {/each}
    </div>
  {/if}

  {#if phase === 'pink' || phase === 'fade'}
    <div class="poster" aria-hidden="true">
      {#each ['C', 'N', 'S', 'M', 'D'] as const as letter (letter)}
        {@const pos = LETTER_POS[letter]}
        <span
          class="glyph"
          class:dropped={visibleLetters.has(letter)}
          style:grid-area={pos.area}
          style:--tx={pos.tx}
          style:--ty={pos.ty}
          style:--rot={pos.rot}
        >
          {letter}
        </span>
      {/each}
    </div>
  {/if}

  <button type="button" class="skip" onclick={(e) => { e.stopPropagation(); finish(); }}>
    Skip
  </button>
</div>

<style>
  .opening {
    position: fixed;
    inset: 0;
    z-index: 100;
    display: grid;
    place-items: center;
    overflow: hidden;
    background: #ffffff;
    transition: background-color 320ms ease, opacity 360ms ease;
    cursor: pointer;
  }

  .opening.pink {
    background: #fdf0f4;
  }

  .opening.fade {
    opacity: 0;
    pointer-events: none;
  }

  .covers-stage {
    position: relative;
    width: 100%;
    height: 100%;
    display: grid;
    place-items: center;
  }

  .cover-tile {
    position: absolute;
    width: var(--w);
    height: var(--h);
    border-radius: 2px;
    overflow: hidden;
    box-shadow: 0 8px 20px rgb(0 0 0 / 0.14);
    animation: filmstrip 1150ms cubic-bezier(0.25, 0.9, 0.3, 1) var(--delay) both;
  }

  .cover-tile img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  @keyframes filmstrip {
    0% {
      opacity: 0;
      transform: translate(calc(var(--x) - 28vw), var(--y)) scale(0.35);
    }
    30% {
      opacity: 1;
      transform: translate(calc(var(--x) * 0.65), var(--y)) scale(1.06);
    }
    68% {
      opacity: 1;
      transform: translate(calc(var(--x) * 1.05), var(--y)) scale(1);
    }
    100% {
      opacity: 0;
      transform: translate(calc(var(--x) + 34vw), var(--y)) scale(0.3);
    }
  }

  /* Huge, edge-bleeding, ultra-heavy CNSMD poster grid */
  .poster {
    position: absolute;
    inset: -8vh -8vw;
    display: grid;
    grid-template-columns: 1fr 1fr;
    grid-template-rows: 1fr 1fr 1fr;
    grid-template-areas:
      'c n'
      's m'
      'd d';
    align-items: center;
    justify-items: center;
    pointer-events: none;
  }

  .glyph {
    font-family: 'Arial Black', Impact, system-ui, -apple-system, sans-serif;
    font-weight: 900;
    font-size: clamp(11.5rem, 42vmin, 26rem);
    line-height: 0.72;
    letter-spacing: -0.08em;
    color: #0e0c0f;
    opacity: 0;
    transform: translate(var(--tx), -60vh) rotate(var(--rot)) scale(1.05);
    transition: transform 280ms cubic-bezier(0.2, 0.95, 0.3, 1), opacity 100ms ease;
  }

  .glyph.dropped {
    opacity: 1;
    transform: translate(var(--tx), var(--ty)) rotate(var(--rot)) scale(1);
  }

  .opening.reduced .glyph {
    transition: opacity 200ms ease;
    transform: translate(var(--tx), var(--ty)) rotate(var(--rot)) scale(1);
  }

  .skip {
    position: fixed;
    right: var(--space-4);
    bottom: calc(var(--space-4) + env(safe-area-inset-bottom));
    min-height: var(--target);
    padding: 0 var(--space-4);
    border: 1px solid rgb(14 12 15 / 0.18);
    border-radius: var(--radius-pill);
    background: rgb(255 255 255 / 0.88);
    color: #0e0c0f;
    font-size: var(--text-sm);
    font-weight: 700;
    cursor: pointer;
    backdrop-filter: blur(8px);
  }
</style>
