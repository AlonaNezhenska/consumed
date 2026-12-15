<script lang="ts">
  import { onMount } from 'svelte';
  import type { Item } from './model';
  import { KIND_LABELS, kindOf } from './model';
  import { TYPE_ENERGY_COLORS, computeEnergyMix } from './energy';
  import { computeVisibleWallCards, getWallMetrics } from './wall';
  import { genreLabel } from './genres';
  import { routeHash } from './router.svelte';
  import Energy from './Energy.svelte';
  import MediaObject from './MediaObject.svelte';

  interface Props {
    /** All active items (used for the 30-day energy mix). */
    allItems: Item[];
    /** Filtered items shown on the wall / list. */
    items: Item[];
    /** True when active filters narrow the wall. */
    filtered?: boolean;
    onopen: (item: Item) => void;
    onadd: () => void;
    onclearfilters?: () => void;
    /** Test server only: fills the library with the owner's own books. */
    ontestbooks?: () => void;
    /** Plain list instead of the curved wall; the switch lives in the top panel. */
    listMode?: boolean;
  }
  let { allItems, items, filtered = false, onopen, onadd, onclearfilters, ontestbooks, listMode = $bindable(false) }: Props = $props();

  let stage = $state<HTMLElement>();
  let track = $state<HTMLElement>();
  let stageW = $state(390);
  let stageH = $state(620);
  /** How far the page has scrolled through the wall (native scrolling drives it). */
  let scrollY = $state(0);

  const energyMix = $derived(computeEnergyMix(allItems));
  // The ball is kept small next to the wall, like the reference picture (about a fifth of the height).
  const orbSize = $derived(Math.round(Math.max(96, Math.min(160, Math.min(stageW, stageH) * 0.19))));
  const metrics = $derived(getWallMetrics(items.length, stageW, stageH));
  const visibleCards = $derived(
    listMode ? [] : computeVisibleWallCards(items, scrollY, 0, stageW, stageH, orbSize / 2 + 8, !filtered),
  );

  /** The stage is sticky inside the tall track: the gap between their tops is how far we've scrolled. */
  function readScroll() {
    if (!stage || !track) return;
    const y = stage.getBoundingClientRect().top - track.getBoundingClientRect().top;
    scrollY = Math.max(0, Math.min(metrics.maxScrollY, y));
  }

  let frame = 0;
  function onScroll() {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      readScroll();
    });
  }

  // Re-read after layout changes (resize, filters, new items).
  $effect(() => {
    void metrics.totalHeight;
    void stageW;
    readScroll();
  });

  onMount(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (mq.matches) listMode = true;
    const onMq = (e: MediaQueryListEvent) => {
      if (e.matches) listMode = true;
    };
    mq.addEventListener('change', onMq);
    return () => {
      cancelAnimationFrame(frame);
      mq.removeEventListener('change', onMq);
    };
  });
</script>

<svelte:window onscroll={onScroll} />

<div class="home-shell">
  {#if allItems.length === 0}
    <div class="empty-home">
      <Energy mix={energyMix} onadd={onadd} size={200} />
      <p class="empty-note">Nothing logged yet. Add your first book, film or series and watch your energy come alive.</p>
      {#if ontestbooks}
        <button type="button" class="test-books" onclick={ontestbooks}>Test: load my books</button>
      {/if}
    </div>
  {:else if listMode}
    <div class="plain-home">
      <div class="plain-energy">
        <Energy mix={energyMix} size={132} />
        <p class="plain-summary">{energyMix.description}</p>
      </div>

      {#if items.length === 0 && filtered}
        <div class="no-match">
          <p>Nothing matches these filters.</p>
          {#if onclearfilters}
            <button type="button" class="pill-btn" onclick={onclearfilters}>Show everything</button>
          {/if}
        </div>
      {:else}
        <ul class="plain-list" aria-label="Your consumed items">
          {#each items as item (item.id)}
            <li>
              <a
                class="plain-row"
                href={routeHash.item(item.id)}
                onclick={(e) => { e.preventDefault(); onopen(item); }}
              >
                <span class="dot" style:background={TYPE_ENERGY_COLORS[item.type].hex} aria-hidden="true"></span>
                <span class="plain-title">{item.title}</span>
                <span class="plain-meta">{KIND_LABELS[kindOf(item)]}{item.genre ? ` · ${genreLabel(item.genre)}` : ''}</span>
              </a>
            </li>
          {/each}
        </ul>
      {/if}
    </div>
  {:else}
    <div class="wall-track" bind:this={track} style:height={`${metrics.totalHeight}px`}>
      <div class="wall-stage" bind:this={stage} bind:clientWidth={stageW} bind:clientHeight={stageH} style:--card-w={`${metrics.cardW}px`}>
        <div class="center-energy">
          <Energy mix={energyMix} size={orbSize} />
        </div>

        {#if items.length === 0 && filtered}
          <div class="wall-empty">
            <p>Nothing matches these filters.</p>
            {#if onclearfilters}
              <button type="button" class="pill-btn" onclick={onclearfilters}>Show everything</button>
            {/if}
          </div>
        {:else}
          <div class="cards-layer" role="group" aria-label="Your consumed wall">
            {#each visibleCards as card (card.slot)}
              <a
                class="wall-card"
                aria-hidden={card.copy ? 'true' : undefined}
                tabindex={card.copy ? -1 : undefined}
                href={routeHash.item(card.item.id)}
                onclick={(e) => { e.preventDefault(); onopen(card.item); }}
                style:transform={`translate(-50%, -50%) translate3d(${card.x.toFixed(1)}px, ${card.y.toFixed(1)}px, 0) perspective(900px) rotate(${card.rotate.toFixed(1)}deg) rotateY(${card.rotateY.toFixed(1)}deg) rotateX(${card.rotateX.toFixed(1)}deg) scale(${card.scale.toFixed(3)})`}
                style:opacity={card.opacity}
                style:z-index={Math.round(card.scale * 100)}
              >
                <span class="visually-hidden">{card.item.title}, {card.item.genre ?? KIND_LABELS[kindOf(card.item)]}</span>
                <div class="card-media" aria-hidden="true">
                  <MediaObject of={card.item} type={card.item.type} title={card.item.title} cover={card.item.cover} audiobook={card.item.audiobook} flat />
                </div>
              </a>
            {/each}
          </div>
        {/if}
      </div>
    </div>
  {/if}
</div>

<style>
  .home-shell {
    position: relative;
    display: flex;
    flex-direction: column;
    min-height: calc(100dvh - 4.5rem - var(--bar-h));
  }


  .pill-btn {
    display: inline-flex;
    align-items: center;
    min-height: var(--target);
    padding: 0 var(--space-4);
    border: 1px solid var(--border);
    border-radius: var(--radius-pill);
    background: color-mix(in srgb, var(--surface) 88%, transparent);
    color: var(--text);
    font-size: var(--text-sm);
    font-weight: 600;
    cursor: pointer;
    backdrop-filter: blur(10px);
  }


  .empty-home {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--space-5);
    padding: var(--space-6) var(--space-4) 11rem;
    text-align: center;
  }

  .test-books {
    min-height: var(--target);
    padding: 0 var(--space-4);
    border: 1px dashed var(--border-strong, currentColor);
    border-radius: var(--radius-pill);
    background: transparent;
    color: var(--text);
    font-size: var(--text-sm);
    font-weight: 700;
    cursor: pointer;
  }

  .empty-note {
    max-width: 24rem;
    margin: 0;
    color: var(--text-muted);
    font-size: var(--text-md);
  }

  /* Curved gallery wall (materials/16.56.04.jpeg). The page itself scrolls:
     the tall track gives the scroll length, the stage stays pinned under the header. */
  /* Full-bleed: the wall runs edge to edge (the home page has no content column). */
  .wall-track {
    position: relative;
    margin: calc(-1 * var(--space-4)) calc(-1 * var(--space-4)) 0;
  }

  .wall-stage {
    position: sticky;
    top: var(--header-h, 0px);
    height: calc(100dvh - var(--header-h, 0px) - var(--bar-h));
    overflow: hidden;
  }

  .center-energy {
    position: absolute;
    left: 50%;
    top: 46%;
    transform: translate(-50%, -50%);
    z-index: 4;
    pointer-events: none;
  }

  .cards-layer {
    position: absolute;
    inset: 0;
    z-index: 2;
  }

  /* Square tiles with the cover sitting inside, like prints on a pale mount. */
  .wall-card {
    position: absolute;
    left: 50%;
    top: 46%;
    width: var(--card-w, 7rem);
    aspect-ratio: 1;
    display: grid;
    place-items: center;
    border-radius: 0.6rem;
    background: var(--surface);
    color: var(--text);
    text-decoration: none;
    will-change: transform;
  }

  .wall-card:focus-visible {
    outline: 3px solid var(--focus);
    outline-offset: 2px;
    z-index: 200 !important;
  }

  .card-media {
    height: 80%;
    aspect-ratio: 3 / 4;
    overflow: hidden;
    border-radius: 2px;
    background: var(--surface-2);
    display: grid;
    place-items: center;
    box-shadow: 0 2px 8px rgb(16 12 10 / 0.14);
  }

  /* The same object as on the shelf. Each fits the same box by its height and sits in the middle,
     so tall zines, wide DVDs and box sets line up in rows. */
  .card-media {
    container-type: size;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: visible;
    border-radius: 0;
    background: none;
    box-shadow: none;
  }

  .card-media :global(.obj) {
    flex: none;
    width: min(100cqw, 100cqh * var(--ar, 0.75));
    margin: 0;
  }

  /* Sits at the top of the wall, away from the filter ball, and under its blur. */
  .wall-empty {
    position: absolute;
    left: 50%;
    top: var(--space-4);
    transform: translateX(-50%);
    z-index: 1;
    width: max-content;
    max-width: calc(100% - 2 * var(--space-4));
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-3) var(--space-4);
    border-radius: var(--radius-md);
    background: var(--surface);
    border: 1px solid var(--border);
    text-align: center;
  }

  .wall-empty p {
    margin: 0;
    font-size: var(--text-sm);
    color: var(--text-muted);
  }

  /* Plain list alternative (#67) */
  .plain-home {
    padding-bottom: 16rem;
  }

  .plain-energy {
    display: flex;
    align-items: center;
    gap: var(--space-4);
    margin: var(--space-3) 0 var(--space-4);
    padding: var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
  }

  .plain-summary {
    margin: 0;
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .plain-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .plain-row {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    min-height: var(--target);
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
    color: var(--text);
    text-decoration: none;
  }

  .dot {
    flex: none;
    width: 0.75rem;
    height: 0.75rem;
    border-radius: 50%;
  }

  .plain-title {
    flex: 1;
    font-weight: 600;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .plain-meta {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .no-match {
    text-align: center;
    padding: var(--space-5) 0;
    color: var(--text-muted);
  }
</style>
