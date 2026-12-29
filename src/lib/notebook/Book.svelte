<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import ZoomButtons from '../ZoomButtons.svelte';
  import { notebookZoom, wheelZoom } from '../zoom.svelte';
  import { coverHex, type CoverColor } from './notebookColor';

  /**
   * A notebook you can open and leaf through. It shows one page, or two
   * side by side when there's room and `spread` is allowed. Pages turn
   * with a 3D flip (skipped when the device asks for reduced motion).
   */
  interface Props {
    count: number;
    index: number;
    /**
     * Two pages side by side: 'auto' when there's room, 'two' always (pages
     * shrink to fit on a phone), 'one' never.
     */
    spread?: 'auto' | 'two' | 'one';
    color?: CoverColor;
    coverTitle: string;
    /** Turning by swipe is off while editing, where dragging moves things. */
    swipe?: boolean;
    page: Snippet<[number]>;
    /** Makes "1 of 3" a button that shows all the pages. */
    onoverview?: () => void;
  }
  let { count, index = $bindable(), spread = 'auto', color = 'red', coverTitle, swipe = true, page, onoverview }: Props = $props();

  let bookEl = $state<HTMLElement>();
  let width = $state(0);
  const twoUp = $derived(spread === 'two' || (spread === 'auto' && width >= 560));
  const step = $derived(twoUp ? 2 : 1);
  // In a spread, the left page is always an even index.
  const base = $derived(twoUp ? index - (index % 2) : index);
  const where = $derived(twoUp && base + 1 < count ? `${base + 1}–${base + 2}` : `${base + 1}`);
  let turning = $state<'next' | 'prev' | null>(null);
  let opening = $state(true);
  let announce = $state('');

  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  onMount(() => {
    if (reduced()) opening = false;
  });

  const canPrev = $derived(base > 0);
  const canNext = $derived(base + step < count);

  function turn(dir: 'next' | 'prev') {
    if (turning || (dir === 'next' ? !canNext : !canPrev)) return;
    if (reduced()) return finish(dir);
    turning = dir;
  }

  function finish(dir: 'next' | 'prev') {
    index = Math.max(0, Math.min(count - 1, base + (dir === 'next' ? step : -step)));
    turning = null;
    const shown = twoUp && index + 1 < count ? `Pages ${index + 1} and ${index + 2}` : `Page ${index + 1}`;
    announce = `${shown} of ${count}`;
  }

  /** Doing anything while a page turns finishes the turn first, so it lands on the page you're going to. */
  function settle() {
    if (turning) finish(turning);
  }

  function onKey(e: KeyboardEvent) {
    const el = e.target as HTMLElement | null;
    if (el?.closest('input, textarea, select, [contenteditable="true"], [role="group"][tabindex]')) return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown') turn('next');
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') turn('prev');
    else return;
    e.preventDefault();
  }

  let sx = 0;
  let sy = 0;
  function down(e: PointerEvent) {
    sx = e.clientX;
    sy = e.clientY;
  }
  function up(e: PointerEvent) {
    // Zoomed in, a swipe looks around the page.
    if (!swipe || notebookZoom.value > 1) return;
    const dx = e.clientX - sx;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(e.clientY - sy) * 1.5) turn(dx < 0 ? 'next' : 'prev');
  }
</script>

<svelte:window onpointerdowncapture={settle} onkeydowncapture={settle} onkeydown={onKey} />

<div class="wrap" bind:clientWidth={width}>
  <div class="view" class:zoomed={notebookZoom.value > 1} data-zoom-scroll use:wheelZoom={{ zoom: notebookZoom, anchorOf: () => bookEl! }}>
  <div
    bind:this={bookEl}
    class="book nb"
    class:two={twoUp}
    style:--leather={coverHex(color)}
    style:--zoom={notebookZoom.value}
    role="region"
    aria-roledescription="notebook"
    aria-label={coverTitle}
    onpointerdown={down}
    onpointerup={up}
  >
    <div class="pages">
      {#if twoUp}
        <div class="side left">
          {#if turning === 'prev' && base - 2 >= 0}{@render page(base - 2)}{:else if base < count}{@render page(base)}{/if}
        </div>
        <div class="side right">
          {#if turning === 'next' && base + 3 < count}{@render page(base + 3)}{:else if turning === 'next'}<div class="blank"></div>{:else if base + 1 < count}{@render page(base + 1)}{:else}<div class="blank"></div>{/if}
        </div>
        {#if turning}
          <div class={`leaf ${turning}`} onanimationend={() => finish(turning!)}>
            <div class="face front">
              {#if turning === 'next'}{#if base + 1 < count}{@render page(base + 1)}{:else}<div class="blank"></div>{/if}{:else}{@render page(base - 1)}{/if}
            </div>
            <div class="face back">
              {#if turning === 'next'}{@render page(base + 2)}{:else}{@render page(base)}{/if}
            </div>
          </div>
        {/if}
        <div class="spine" aria-hidden="true"></div>
      {:else}
        <div class="side single">
          {#if turning === 'next'}{@render page(base + 1)}{:else}{@render page(base)}{/if}
        </div>
        {#if turning}
          <div class={`leaf solo ${turning}`} onanimationend={() => finish(turning!)}>
            <div class="face front">
              {#if turning === 'next'}{@render page(base)}{:else}{@render page(base - 1)}{/if}
            </div>
          </div>
        {/if}
      {/if}

      {#if opening}
        <div class="cover" class:solo={!twoUp} aria-hidden="true" onanimationend={() => (opening = false)}>
          <span class="cover-title">{coverTitle}</span>
        </div>
      {/if}
    </div>
    <span class="clip clip-l" aria-hidden="true"></span>
    <span class="clip clip-r" aria-hidden="true"></span>
  </div>
  </div>

  <div class="nav">
    <button type="button" onclick={() => turn('prev')} disabled={!canPrev}>
      <span aria-hidden="true">‹</span> Previous<span class="visually-hidden"> page</span>
    </button>
    {#if onoverview}
      <button type="button" class="where all" title="See all pages" aria-label={`Page ${where} of ${count}. See all pages`} onclick={onoverview}>{where} of {count}</button>
    {:else}
      <span class="where">{where} of {count}</span>
    {/if}
    <button type="button" onclick={() => turn('next')} disabled={!canNext}>
      Next<span class="visually-hidden"> page</span> <span aria-hidden="true">›</span>
    </button>
    <ZoomButtons zoom={notebookZoom} what="notebook" />
  </div>
  <p class="visually-hidden" role="status">{announce}</p>
</div>

<style>
  /* Room for the binder clips, which stick out past the cover. */
  .wrap {
    width: 100%;
  }

  .view {
    padding: 0 24px;
    overflow-x: clip;
  }

  .view.zoomed {
    padding-block: 4px 16px;
    overflow: auto hidden;
  }

  .zoomed .book {
    touch-action: pan-x pan-y;
  }

  .book {
    --leather: #7d1f24;
    position: relative;
    margin: 0 auto;
    padding: calc(2.5% * var(--zoom));
    width: calc(min(100%, var(--book-one, 34rem)) * var(--zoom));
    border-radius: 14px;
    background: var(--leather);
    box-shadow: 0 18px 40px rgb(0 0 0 / 0.28), inset 0 0 0 2px rgb(255 255 255 / 0.08);
    perspective: 2400px;
    touch-action: pan-y;
  }

  .book.two {
    width: calc(min(100%, var(--book-two, 68rem)) * var(--zoom));
    padding: calc(2% * var(--zoom));
  }


  .pages {
    position: relative;
    display: flex;
    transform-style: preserve-3d;
  }

  .side {
    flex: 1;
    min-width: 0;
    box-shadow: inset 0 0 0 1px var(--paper-edge);
  }

  .two .left {
    border-radius: 6px 0 0 6px;
    overflow: hidden;
    box-shadow: inset -18px 0 24px -18px rgb(0 0 0 / 0.25);
  }

  .two .right {
    border-radius: 0 6px 6px 0;
    overflow: hidden;
    box-shadow: inset 18px 0 24px -18px rgb(0 0 0 / 0.25);
  }

  .single {
    border-radius: 6px;
    overflow: hidden;
  }

  .blank {
    aspect-ratio: 3 / 4;
    background: var(--paper);
  }

  .spine {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 50%;
    width: 2px;
    background: rgb(0 0 0 / 0.12);
    pointer-events: none;
  }

  /* The turning page: two faces, hinged on the spine. */
  .leaf {
    position: absolute;
    top: 0;
    left: 50%;
    width: 50%;
    height: 100%;
    transform-origin: left center;
    transform-style: preserve-3d;
    z-index: 20;
    pointer-events: none;
  }

  .leaf.next {
    animation: turn-next 0.7s cubic-bezier(0.45, 0.05, 0.35, 1) forwards;
  }

  .leaf.prev {
    animation: turn-prev 0.7s cubic-bezier(0.45, 0.05, 0.35, 1) forwards;
  }

  .leaf.solo {
    left: 0;
    width: 100%;
  }

  .leaf.solo.next {
    animation: leave 0.6s cubic-bezier(0.45, 0.05, 0.35, 1) forwards;
  }

  .leaf.solo.prev {
    animation: arrive 0.6s cubic-bezier(0.45, 0.05, 0.35, 1) forwards;
  }

  .face {
    position: absolute;
    inset: 0;
    backface-visibility: hidden;
    -webkit-backface-visibility: hidden;
    overflow: hidden;
    background: var(--paper);
  }

  .face.back {
    transform: rotateY(180deg);
  }

  .face::after {
    content: '';
    position: absolute;
    inset: 0;
    pointer-events: none;
    background: linear-gradient(90deg, rgb(0 0 0 / 0.15), transparent 30%);
  }

  @keyframes turn-next {
    from { transform: rotateY(0); }
    to { transform: rotateY(-180deg); }
  }

  @keyframes turn-prev {
    from { transform: rotateY(-180deg); }
    to { transform: rotateY(0); }
  }

  @keyframes leave {
    from { transform: rotateY(0); opacity: 1; }
    to { transform: rotateY(-95deg); opacity: 0.6; }
  }

  @keyframes arrive {
    from { transform: rotateY(-95deg); opacity: 0.6; }
    to { transform: rotateY(0); opacity: 1; }
  }

  /* Opening: the cover swings open from the right half. */
  .cover {
    position: absolute;
    top: -2%;
    bottom: -2%;
    left: 50%;
    width: 51%;
    z-index: 30;
    display: grid;
    place-items: center;
    border-radius: 4px 12px 12px 4px;
    background:
      radial-gradient(circle at 30% 20%, rgb(255 255 255 / 0.12), transparent 60%),
      var(--leather);
    box-shadow: 0 0 0 2px rgb(0 0 0 / 0.15);
    transform-origin: left center;
    backface-visibility: hidden;
    animation: open 1s 0.15s cubic-bezier(0.5, 0, 0.3, 1) forwards;
  }

  .cover.solo {
    left: -1%;
    width: 102%;
  }

  .cover-title {
    padding: 0 10%;
    color: #f3e6c8;
    font-family: 'Segoe Script', 'Snell Roundhand', 'Brush Script MT', cursive;
    font-size: clamp(1.4rem, 4vw, 2.4rem);
    text-align: center;
  }

  @keyframes open {
    from { transform: rotateY(0); }
    to { transform: rotateY(-180deg); visibility: hidden; }
  }

  .cover.solo {
    animation-name: open-solo;
  }

  @keyframes open-solo {
    from { transform: rotateY(0); opacity: 1; }
    to { transform: rotateY(-100deg); opacity: 0; }
  }

  /* Brass binder clips, drawn rather than photographed. */
  .clip {
    position: absolute;
    z-index: 40;
    width: 22px;
    height: 46px;
    border-radius: 4px;
    background: linear-gradient(90deg, #8c6b26, #e0c06a 45%, #a7822f);
    box-shadow: 0 2px 4px rgb(0 0 0 / 0.3);
    pointer-events: none;
  }

  .clip::after {
    content: '';
    position: absolute;
    top: 8px;
    width: 26px;
    height: 26px;
    border: 3px solid #c9a650;
    border-radius: 50%;
  }

  .clip-l {
    left: -10px;
    bottom: 18%;
  }

  .clip-l::after {
    right: 14px;
  }

  .clip-r {
    right: -10px;
    top: 14%;
  }

  .clip-r::after {
    left: 14px;
  }

  .nav {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    justify-content: center;
    gap: var(--space-2) var(--space-4);
    margin-top: var(--space-4);
  }

  .nav button {
    min-height: var(--target);
    padding: 0 var(--space-4);
    border: 1px solid var(--border);
    border-radius: var(--radius-pill);
    background: var(--surface);
    color: var(--text);
    font-weight: 600;
    cursor: pointer;
  }

  .nav button:disabled {
    opacity: 0.45;
    cursor: default;
  }

  .where {
    color: var(--text-muted);
    font-size: var(--text-sm);
    min-width: 5rem;
    text-align: center;
  }

  /* A little grid of pages before the number. */
  .where.all {
    display: inline-flex;
    gap: var(--space-2);
    align-items: center;
    justify-content: center;
    white-space: nowrap;
  }

  .where.all::before {
    content: '';
    width: 0.95rem;
    height: 0.95rem;
    background: linear-gradient(currentColor 0 0) 0 0, linear-gradient(currentColor 0 0) 100% 0, linear-gradient(currentColor 0 0) 0 100%, linear-gradient(currentColor 0 0) 100% 100%;
    background-size: 42% 42%;
    background-repeat: no-repeat;
  }
</style>
