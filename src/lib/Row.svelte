<script lang="ts">
  import { tick } from 'svelte';
  import { STATUS_LABELS, TYPE_LABELS, type Item } from './model';
  import { fold, highlight, snippet } from './library';
  import { routeHash } from './router.svelte';
  import Cover from './Cover.svelte';

  interface Props {
    item: Item;
    query: string;
    /** Plays a small one-off animation (only without reduce motion). */
    celebrate?: boolean;
    onopen: (item: Item) => void;
    onedit: (item: Item) => void;
    ondelete: (item: Item) => void;
  }
  let { item, query, celebrate = false, onopen, onedit, ondelete }: Props = $props();

  const SWIPE = 80; // px past which a swipe acts
  const MAX = 120;
  const LONG_PRESS = 500; // ms

  let menuOpen = $state(false);
  let menuButton: HTMLButtonElement;
  let menu = $state<HTMLUListElement>();
  let dx = $state(0);
  let dragging = $state(false);

  // Gesture bookkeeping (not rendered, so plain variables).
  let startX = 0;
  let startY = 0;
  let pointerId: number | null = null;
  let decided: 'swipe' | 'scroll' | null = null;
  let pressTimer: ReturnType<typeof setTimeout> | undefined;
  let suppressClick = false;

  const noteHit = $derived(
    query.trim() && item.note && !fold(item.title + ' ' + (item.creator ?? '')).includes(fold(query.trim()))
      ? snippet(item.note, query)
      : null,
  );
  const tagHits = $derived(query.trim() ? item.tags.filter((t) => fold(t).includes(fold(query.trim()))) : []);

  function onpointerdown(e: PointerEvent) {
    if (e.pointerType === 'mouse' || menuOpen) return;
    pointerId = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
    decided = null;
    pressTimer = setTimeout(() => {
      if (decided === null) {
        suppressClick = true;
        reset();
        void openMenu();
      }
    }, LONG_PRESS);
  }

  function onpointermove(e: PointerEvent) {
    if (e.pointerId !== pointerId) return;
    const mx = e.clientX - startX;
    const my = e.clientY - startY;
    if (decided === null && Math.hypot(mx, my) > 8) {
      clearTimeout(pressTimer);
      decided = Math.abs(mx) > Math.abs(my) ? 'swipe' : 'scroll';
      if (decided === 'swipe') {
        dragging = true;
        try {
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        } catch {
          /* the pointer already ended; the swipe still works without capture */
        }
      }
    }
    if (decided === 'swipe') dx = Math.max(-MAX, Math.min(MAX, mx));
  }

  function onpointerup(e: PointerEvent) {
    if (e.pointerId !== pointerId) return;
    clearTimeout(pressTimer);
    if (decided === 'swipe') {
      suppressClick = true;
      if (dx <= -SWIPE) ondelete(item);
      else if (dx >= SWIPE) onedit(item);
    }
    reset();
  }

  function reset() {
    clearTimeout(pressTimer);
    pointerId = null;
    decided = null;
    dragging = false;
    dx = 0;
  }

  function onclick(e: MouseEvent) {
    // Keep the real link for new tabs, but open in place normally.
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    onopen(item);
  }

  function oncontextmenu(e: MouseEvent) {
    e.preventDefault();
    reset();
    void openMenu();
  }

  async function openMenu() {
    menuOpen = true;
    await tick();
    menu?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  }

  function closeMenu(focusButton = true) {
    menuOpen = false;
    if (focusButton) menuButton.focus();
  }

  function choose(action: (item: Item) => void) {
    closeMenu(false);
    action(item);
  }

  function onMenuKeydown(e: KeyboardEvent) {
    const items = [...(menu?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown') items[(i + 1) % items.length]?.focus();
    else if (e.key === 'ArrowUp') items[(i - 1 + items.length) % items.length]?.focus();
    else if (e.key === 'Home') items[0]?.focus();
    else if (e.key === 'End') items[items.length - 1]?.focus();
    else if (e.key === 'Escape') closeMenu();
    else if (e.key === 'Tab') return closeMenu(false);
    else return;
    e.preventDefault();
    e.stopPropagation();
  }

  // Close the menu when tapping anywhere else.
  $effect(() => {
    if (!menuOpen) return;
    const away = (e: PointerEvent) => {
      if (!menu?.contains(e.target as Node) && e.target !== menuButton) closeMenu(false);
    };
    window.addEventListener('pointerdown', away, true);
    return () => window.removeEventListener('pointerdown', away, true);
  });
</script>

{#snippet marked(text: string)}
  {#each highlight(text, query) as seg, i (i)}{#if seg.match}<mark>{seg.text}</mark>{:else}{seg.text}{/if}{/each}
{/snippet}

<li class="row" class:menu-open={menuOpen} class:celebrate>
  {#if dx !== 0}
    <!-- Only exists mid-swipe, so it can't show through at the edges. -->
    <div class="behind" class:left={dx < 0} aria-hidden="true">
      <span class="edit" class:armed={dx >= SWIPE}>Edit</span>
      <span class="delete" class:armed={dx <= -SWIPE}>Delete</span>
    </div>
  {/if}

  <div
    class="front"
    class:dragging
    style:transform={dx ? `translateX(${dx}px)` : undefined}
    onpointerdown={onpointerdown}
    onpointermove={onpointermove}
    onpointerup={onpointerup}
    onpointercancel={reset}
    oncontextmenu={oncontextmenu}
    role="presentation"
  >
    <a class="open" href={routeHash.item(item.id)} {onclick} data-item={item.id}>
      <span class="icon" style:--c={`var(--type-${item.type})`} aria-hidden="true"><Cover cover={item.cover} type={item.type} /></span>
      <span class="text">
        <span class="title">{@render marked(item.title)}</span>
        <span class="meta">
          <span class="visually-hidden">{TYPE_LABELS[item.type]}.</span>
          {#if item.creator}<span>{@render marked(item.creator)}</span>{/if}
          {#if item.status !== 'finished'}<span class="status">{STATUS_LABELS[item.status]}</span>{/if}
          {#if item.rating}
            <!-- aria-label is ignored on a plain span, so the words are real (hidden) text. -->
            <span class="rating"><span aria-hidden="true">{'★'.repeat(item.rating)}<span class="off">{'★'.repeat(5 - item.rating)}</span></span><span class="visually-hidden">{item.rating} of 5 stars</span></span>
          {/if}
        </span>
        {#if noteHit}<span class="hit">{@render marked(noteHit)}</span>{/if}
        {#if tagHits.length}<span class="hit">{#each tagHits as t (t)}<span class="tag">#{@render marked(t)}</span> {/each}</span>{/if}
      </span>
    </a>

    <button
      type="button"
      class="more"
      bind:this={menuButton}
      aria-label={`Actions for ${item.title}`}
      aria-haspopup="menu"
      aria-expanded={menuOpen}
      onclick={() => (menuOpen ? closeMenu() : openMenu())}
    >
      <span aria-hidden="true">⋯</span>
    </button>
  </div>

  {#if menuOpen}
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <ul class="menu" role="menu" aria-label={`Actions for ${item.title}`} bind:this={menu} onkeydown={onMenuKeydown}>
      <li role="none"><button type="button" role="menuitem" tabindex="-1" onclick={() => choose(onopen)}>Open</button></li>
      <li role="none"><button type="button" role="menuitem" tabindex="-1" onclick={() => choose(onedit)}>Edit</button></li>
      <li role="none"><button type="button" role="menuitem" tabindex="-1" class="danger" onclick={() => choose(ondelete)}>Delete</button></li>
    </ul>
  {/if}
</li>

<style>
  .row {
    position: relative;
    border-bottom: 1px solid var(--border);
  }

  .row.menu-open {
    z-index: 5;
  }

  .behind {
    position: absolute;
    inset: 0;
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 0 var(--space-4);
    font-weight: 700;
    color: var(--accent-text);
    background: var(--accent);
  }

  /* Swiping left reveals the right side: Delete. */
  .behind.left {
    background: var(--danger);
    color: var(--bg);
  }

  .behind span {
    opacity: 0.75;
    transition: opacity var(--duration);
  }

  .behind .armed {
    opacity: 1;
    text-decoration: underline;
  }

  .front {
    position: relative;
    display: flex;
    align-items: center;
    background: var(--bg);
    touch-action: pan-y;
    transition: transform var(--duration) var(--ease);
  }

  .front.dragging {
    transition: none;
  }

  .open {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: flex-start;
    gap: var(--space-3);
    padding: var(--space-3) 0;
    color: inherit;
    text-decoration: none;
    -webkit-touch-callout: none;
    user-select: none;
  }

  .icon {
    flex: none;
    display: grid;
    place-items: center;
    width: 2.5rem;
    height: 2.5rem;
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    border-left: 4px solid var(--c);
    font-size: 1.25rem;
    overflow: hidden;
  }

  .text {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .title {
    font-weight: 600;
    overflow-wrap: anywhere;
  }

  .meta {
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--space-2);
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .status {
    font-style: italic;
  }

  .rating {
    color: var(--type-album);
    letter-spacing: 0.05em;
  }

  .rating .off {
    color: var(--border);
  }

  .hit {
    color: var(--text-muted);
    font-size: var(--text-sm);
    overflow-wrap: anywhere;
  }

  .tag {
    margin-right: var(--space-1);
  }

  mark {
    background: color-mix(in srgb, var(--type-album) 25%, transparent);
    color: inherit;
    border-radius: 2px;
    font-weight: 700;
  }

  .more {
    flex: none;
    width: var(--target);
    height: var(--target);
    border: 0;
    border-radius: var(--radius-pill);
    background: transparent;
    color: var(--text-muted);
    font-size: 1.5rem;
    line-height: 1;
    cursor: pointer;
  }

  .more:hover,
  .more[aria-expanded='true'] {
    background: var(--surface-2);
  }

  .menu {
    position: absolute;
    right: 0;
    top: calc(100% - var(--space-2));
    min-width: 10rem;
    margin: 0;
    padding: var(--space-1);
    list-style: none;
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
    box-shadow: var(--shadow);
  }

  .menu button {
    display: block;
    width: 100%;
    min-height: var(--target);
    padding: 0 var(--space-3);
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    text-align: left;
    font-weight: 500;
    cursor: pointer;
  }

  .menu button:hover,
  .menu button:focus-visible {
    background: var(--surface-2);
  }

  .menu .danger {
    color: var(--danger);
  }

  @media (prefers-reduced-motion: reduce) {
    .front {
      transition: none;
    }
  }

  /* A small "done!" moment. Never runs with reduce motion, and nothing is
     lost if you miss it: no streaks, no badges. */
  @media (prefers-reduced-motion: no-preference) {
    .celebrate .front {
      animation: glow 1.4s var(--ease);
    }

    .celebrate .icon {
      animation: pop 0.6s var(--ease);
    }

    .celebrate .front::after {
      content: '✨';
      position: absolute;
      left: 2.2rem;
      top: 0.2rem;
      pointer-events: none;
      animation: sparkle 1.2s var(--ease) forwards;
    }
  }

  @keyframes glow {
    0% { background: color-mix(in srgb, var(--accent) 18%, var(--bg)); }
    100% { background: var(--bg); }
  }

  @keyframes pop {
    0% { transform: scale(0.6); }
    60% { transform: scale(1.15); }
    100% { transform: scale(1); }
  }

  @keyframes sparkle {
    0% { opacity: 0; transform: translateY(0.5rem) scale(0.5); }
    30% { opacity: 1; transform: translateY(-0.2rem) scale(1.1); }
    100% { opacity: 0; transform: translateY(-1rem) scale(1); }
  }
</style>
