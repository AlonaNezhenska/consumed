<script lang="ts">
  import { onMount } from 'svelte';
  import type { Item } from './model';
  import { TYPE_LABELS } from './model';
  import { TYPE_ENERGY_COLORS, computeEnergyMix } from './energy';
  import { computeVisibleWallCards, getWallMetrics } from './wall';
  import { routeHash } from './router.svelte';
  import Energy from './Energy.svelte';
  import Cover from './Cover.svelte';

  interface Props {
    /** All active items (used for the 30-day energy mix). */
    allItems: Item[];
    /** Filtered items shown on the wall / list. */
    items: Item[];
    /** True when active filters narrow the wall. */
    filtered?: boolean;
    onopen: (item: Item) => void;
    onadd: () => void;
    onlibrary: () => void;
    onclearfilters?: () => void;
  }
  let { allItems, items, filtered = false, onopen, onadd, onlibrary, onclearfilters }: Props = $props();

  let stage = $state<HTMLElement>();
  let stageW = $state(390);
  let stageH = $state(620);
  let scrollY = $state(0);
  let scrollX = $state(0);
  let reducedMotion = $state(false);
  let listMode = $state(false);

  const energyMix = $derived(computeEnergyMix(allItems));
  const orbSize = $derived(stageW < 480 ? 176 : 220);
  const metrics = $derived(getWallMetrics(items.length, stageW, stageH));
  const visibleCards = $derived(
    listMode ? [] : computeVisibleWallCards(items, scrollY, scrollX, stageW, stageH, orbSize / 2),
  );

  // Clamp scroll when filter changes shorten the wall.
  $effect(() => {
    if (scrollY > metrics.maxScrollY) scrollY = metrics.maxScrollY;
  });

  onMount(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    reducedMotion = mq.matches;
    if (mq.matches) listMode = true;
    const onMq = (e: MediaQueryListEvent) => {
      reducedMotion = e.matches;
      if (e.matches) listMode = true;
    };
    mq.addEventListener('change', onMq);

    const measure = () => {
      if (!stage) return;
      stageW = stage.clientWidth || window.innerWidth;
      stageH = stage.clientHeight || window.innerHeight - 160;
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (stage) ro.observe(stage);

    return () => {
      ro.disconnect();
      mq.removeEventListener('change', onMq);
    };
  });

  // Smooth drag-to-pan on touch and desktop mouse.
  let dragging = false;
  let moved = false;
  let startX = 0;
  let startY = 0;
  let baseScrollX = 0;
  let baseScrollY = 0;

  function onPointerDown(e: PointerEvent) {
    if (listMode || e.button !== 0) return;
    dragging = true;
    moved = false;
    startX = e.clientX;
    startY = e.clientY;
    baseScrollX = scrollX;
    baseScrollY = scrollY;
  }

  function onPointerMove(e: PointerEvent) {
    if (!dragging) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (Math.hypot(dx, dy) > 6) moved = true;
    scrollX = Math.max(-90, Math.min(90, baseScrollX + dx * 0.45));
    scrollY = Math.max(0, Math.min(metrics.maxScrollY, baseScrollY - dy));
  }

  function onPointerUp() {
    dragging = false;
    // Gently re-center horizontal drift on release.
    if (Math.abs(scrollX) > 2) scrollX = 0;
  }

  function onWheel(e: WheelEvent) {
    if (listMode || items.length === 0) return;
    e.preventDefault();
    scrollY = Math.max(0, Math.min(metrics.maxScrollY, scrollY + e.deltaY));
  }

  function handleCardClick(e: MouseEvent, item: Item) {
    e.preventDefault();
    if (moved) return;
    onopen(item);
  }
</script>

<div class="home-shell">
  <div class="home-bar">
    <button type="button" class="pill-btn" onclick={onlibrary}>
      Library ({allItems.length})
    </button>
    <button
      type="button"
      class="pill-btn"
      aria-pressed={listMode}
      onclick={() => (listMode = !listMode)}
    >
      {listMode ? 'Curved wall' : 'Plain list'}
    </button>
  </div>

  {#if allItems.length === 0}
    <div class="empty-home">
      <Energy mix={energyMix} onadd={onadd} size={orbSize + 24} />
      <p class="empty-note">Nothing logged yet. Add your first book, film or series and watch your energy come alive.</p>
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
                <span class="plain-meta">{TYPE_LABELS[item.type]}{item.genre ? ` · ${item.genre}` : ''}</span>
              </a>
            </li>
          {/each}
        </ul>
      {/if}
    </div>
  {:else}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      class="wall-stage"
      bind:this={stage}
      onpointerdown={onPointerDown}
      onpointermove={onPointerMove}
      onpointerup={onPointerUp}
      onpointercancel={onPointerUp}
      onwheel={onWheel}
    >
      <div class="center-energy" aria-hidden={items.length > 0 ? undefined : false}>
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
        <div class="cards-layer" aria-label="Your consumed wall">
          {#each visibleCards as card (card.item.id)}
            <a
              class="wall-card"
              href={routeHash.item(card.item.id)}
              onclick={(e) => handleCardClick(e, card.item)}
              style:transform={`translate(-50%, -50%) translate3d(${card.x.toFixed(1)}px, ${card.y.toFixed(1)}px, 0) perspective(720px) rotateY(${card.rotateY.toFixed(1)}deg) rotateX(${card.rotateX.toFixed(1)}deg) scale(${card.scale.toFixed(3)})`}
              style:opacity={card.opacity}
              style:--accent-bar={TYPE_ENERGY_COLORS[card.item.type].hex}
            >
              <div class="card-media">
                <Cover cover={card.item.cover} type={card.item.type} />
              </div>
              <div class="card-info">
                <span class="card-title">{card.item.title}</span>
                <span class="card-sub">{card.item.genre ?? TYPE_LABELS[card.item.type]}</span>
              </div>
            </a>
          {/each}
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .home-shell {
    position: relative;
    display: flex;
    flex-direction: column;
    min-height: calc(100dvh - 5rem);
  }

  .home-bar {
    position: relative;
    z-index: 12;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-2) 0;
  }

  .pill-btn {
    display: inline-flex;
    align-items: center;
    min-height: var(--target);
    padding: 0 var(--space-4);
    border: 1px solid var(--border);
    border-radius: var(--radius-pill);
    background: var(--surface);
    color: var(--text);
    font-size: var(--text-sm);
    font-weight: 600;
    cursor: pointer;
  }

  .pill-btn[aria-pressed='true'] {
    border-color: var(--accent);
    color: var(--accent);
  }

  .empty-home {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--space-5);
    padding: var(--space-6) var(--space-4) 9rem;
    text-align: center;
  }

  .empty-note {
    max-width: 24rem;
    margin: 0;
    color: var(--text-muted);
    font-size: var(--text-md);
  }

  /* Curved wall stage */
  .wall-stage {
    position: relative;
    flex: 1;
    min-height: 68dvh;
    overflow: hidden;
    touch-action: none;
    cursor: grab;
  }

  .wall-stage:active {
    cursor: grabbing;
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

  .wall-card {
    position: absolute;
    left: 50%;
    top: 46%;
    width: 7.4rem;
    padding: 0.45rem;
    border: 1px solid var(--border);
    border-top: 3px solid var(--accent-bar);
    border-radius: 0.9rem;
    background: var(--surface);
    color: var(--text);
    text-decoration: none;
    box-shadow: 0 10px 26px rgb(20 14 10 / 0.14);
    will-change: transform;
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }

  .wall-card:focus-visible {
    outline: 3px solid var(--focus);
    outline-offset: 2px;
    z-index: 10;
  }

  .card-media {
    width: 100%;
    aspect-ratio: 3 / 4;
    border-radius: 0.55rem;
    overflow: hidden;
    background: var(--surface-2);
    display: grid;
    place-items: center;
    font-size: 1.75rem;
  }

  .card-info {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .card-title {
    font-size: 0.78rem;
    font-weight: 700;
    line-height: 1.2;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .card-sub {
    font-size: 0.68rem;
    color: var(--text-muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .wall-empty {
    position: absolute;
    left: 50%;
    bottom: 9.5rem;
    transform: translateX(-50%);
    z-index: 6;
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
    padding-bottom: 10rem;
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
