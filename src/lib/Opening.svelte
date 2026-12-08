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

  // Nine cover slots clustering horizontally across the center of the white page.
  const SLOTS = [
    { x: -34, y: -4, w: 46, h: 66, r: -4, fromX: -120, color: '#7c3aed' },
    { x: -22, y: 6, w: 58, h: 80, r: 2, fromX: -95, color: '#dc2626' },
    { x: -11, y: -8, w: 68, h: 94, r: -2, fromX: -75, color: '#1b1d22' },
    { x: 0, y: 2, w: 76, h: 104, r: 1, fromX: 0, color: '#65c828' },
    { x: 12, y: -6, w: 64, h: 88, r: 3, fromX: 75, color: '#2563eb' },
    { x: 23, y: 8, w: 54, h: 76, r: -3, fromX: 95, color: '#f5c842' },
    { x: 33, y: -3, w: 44, h: 62, r: 4, fromX: 120, color: '#c026d3' },
  ] as const;

  // Poster layout for CNSMD: huge cropped letters nearly touching (like the CREATE reference).
  const LETTER_POS: Record<(typeof LETTER_DROP_ORDER)[number], { area: string; tx: string; ty: string; rot: string }> = {
    C: { area: 'c', tx: '-6%', ty: '-4%', rot: '-2deg' },
    N: { area: 'n', tx: '5%', ty: '-2%', rot: '1.5deg' },
    S: { area: 's', tx: '-4%', ty: '0%', rot: '1deg' },
    M: { area: 'm', tx: '4%', ty: '2%', rot: '-1.5deg' },
    D: { area: 'd', tx: '0%', ty: '4%', rot: '0.5deg' },
  };

  let finished = false;
  function finish() {
    if (finished) return;
    finished = true;
    markOpeningSeen();
    ondone();
  }

  onMount(() => {
    // Build object URLs for up to 7 item covers (or use colored placeholder shapes).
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
          style:--from-x={`${slot.fromX}vw`}
          style:--w={`${slot.w}px`}
          style:--h={`${slot.h}px`}
          style:--r={`${slot.r}deg`}
          style:--delay={`${i * 65}ms`}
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
    transition: background-color 360ms ease, opacity 380ms ease;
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
    border-radius: 6px;
    overflow: hidden;
    box-shadow: 0 10px 24px rgb(20 14 10 / 0.18);
    animation: cluster 1250ms cubic-bezier(0.22, 1, 0.36, 1) var(--delay) both;
  }

  .cover-tile img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  @keyframes cluster {
    0% {
      opacity: 0;
      transform: translate(var(--from-x), 18vh) scale(0.55) rotate(0deg);
    }
    48% {
      opacity: 1;
      transform: translate(calc(var(--x) * 0.45), var(--y)) scale(1.04) rotate(var(--r));
    }
    76% {
      opacity: 1;
      transform: translate(calc(var(--x) * 0.8), calc(var(--y) * 1.15)) scale(1) rotate(var(--r));
    }
    100% {
      opacity: 0;
      transform: translate(calc(var(--x) * 1.45), calc(var(--y) * 2)) scale(0.85) rotate(calc(var(--r) * 2));
    }
  }

  /* Huge, bold, cropped CNSMD poster grid */
  .poster {
    position: absolute;
    inset: -4vh -4vw;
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
    font-family: system-ui, -apple-system, 'Segoe UI', sans-serif;
    font-weight: 900;
    font-size: clamp(9.5rem, 35vmin, 22rem);
    line-height: 0.78;
    letter-spacing: -0.06em;
    color: #141114;
    opacity: 0;
    transform: translate(var(--tx), -55vh) rotate(var(--rot)) scale(1.08);
    transition: transform 320ms cubic-bezier(0.22, 1, 0.36, 1), opacity 140ms ease;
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
    border: 1px solid rgb(20 17 20 / 0.2);
    border-radius: var(--radius-pill);
    background: rgb(255 255 255 / 0.85);
    color: #141114;
    font-size: var(--text-sm);
    font-weight: 700;
    cursor: pointer;
    backdrop-filter: blur(8px);
  }
</style>
