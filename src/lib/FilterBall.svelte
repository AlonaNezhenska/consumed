<script lang="ts">
  import type { Item, ItemType } from './model';
  import { genreColor, loadCustomGenreList } from './genres';
  import {
    FILTER_BUBBLES,
    describeBallFace,
    genresForSelection,
    tagsForSelection,
    toggleTypeFilter,
    type BubbleDef,
  } from './filterBall';

  interface Props {
    items: Item[];
    selectedTypes: ItemType[];
    selectedGenre: string | null;
    selectedTag?: string | null;
    /** `tag` left out keeps the current tag. */
    onchange: (types: ItemType[], genre: string | null, tag?: string | null) => void;
    /** Open shows the big ball and its ring; closed, only a small ball sits in the corner. */
    open?: boolean;
  }
  let { items, selectedTypes, selectedGenre, selectedTag = null, onchange, open = $bindable(false) }: Props = $props();

  /**
   * Each bubble is a round "face", like a smart-clock theme: a rich background
   * and a puffy word on top. `ink` is the word color, `rim` its outline.
   */
  const FACES: Record<string, { bg: string; ink: string; rim: string }> = {
    all: { bg: 'radial-gradient(circle at 32% 28%, #3a3b44, #0c0d11 78%)', ink: '#f6f1e7', rim: '#5b5d6a' },
    book: { bg: 'radial-gradient(circle at 30% 26%, #9b6bff, #4c1d95 62%, #1e0b4b)', ink: '#efe6ff', rim: '#2e1065' },
    movie: { bg: 'linear-gradient(150deg, #f08a4b 0%, #c2410c 38%, #7f1d1d 72%, #2a0d0d)', ink: '#fff4ec', rim: '#5c1010' },
    series: { bg: 'radial-gradient(circle at 34% 30%, #b6f36a, #4caf1f 55%, #134e12)', ink: '#f4ffe6', rim: '#1b5e20' },
    fanfiction: { bg: 'radial-gradient(circle at 34% 30%, #ffd1ea, #f29ac4 55%, #e0569b)', ink: '#ef4f5f', rim: '#8f1d3f' },
    podcast: { bg: 'radial-gradient(circle at 32% 28%, #fff3a8, #f5c842 58%, #b7860b)', ink: '#5a3d00', rim: '#7a5200' },
    game: { bg: 'radial-gradient(circle at 34% 30%, #6aa8ff, #1d4ed8 60%, #0b1f66)', ink: '#bfe0ff', rim: '#0b2a8a' },
    album: { bg: 'radial-gradient(circle at 34% 30%, #7af0dc, #14b8a6 58%, #0f4f4a)', ink: '#effffb', rim: '#0f4f4a' },
    article: { bg: 'radial-gradient(circle at 34% 30%, #ffe1c4, #f4a261 60%, #c4612a)', ink: '#fff8f1', rim: '#9a3d0b' },
    course: { bg: 'radial-gradient(circle at 34% 30%, #ffc2cc, #fb7185 58%, #9f1239)', ink: '#fff1f2', rim: '#7a0f2c' },
    other: { bg: 'radial-gradient(circle at 34% 30%, #fffaf0, #e9dcc2 60%, #b89f78)', ink: '#6b4f2c', rim: '#8c7355' },
  };
  const face = (id: string) => FACES[id] ?? FACES.all!;

  // While the ball is open, the page behind it (top panel and wall) is blurred.
  // A plain filter on those parts is more reliable than a backdrop blur, which
  // some browsers skip for content inside other layers.
  $effect(() => {
    const root = document.documentElement;
    root.classList.toggle('ball-open', open);
    return () => root.classList.remove('ball-open');
  });

  /**
   * Only the types you've actually logged get a face (plus "All content", and any
   * type that's still selected), so the ring grows with your library.
   */
  const bubbles = $derived(
    FILTER_BUBBLES.filter(
      (b) =>
        b.id === 'all' ||
        selectedTypes.includes(b.id) ||
        items.some((i) => i.deletedAt === undefined && i.type === b.id),
    ),
  );
  const len = $derived(bubbles.length);
  /** Angle between neighbours on screen: five faces show at a time, the outer two at the sides. */
  const STEP = Math.PI / 4;

  /** Which bubble the ball's screen shows (and which sits at the back of the ring). */
  let focus = $state(1); // Literature
  /** Ring rotation in "bubble steps"; follows `focus`, and the finger while dragging. */
  let rot = $state(1);
  let dragging = $state(false);
  let genreOpen = $state(false);
  let sparkleId = $state<string | null>(null);
  let sparkleKey = $state(0);
  /** The chosen face swells to fill the whole top of the ball, then settles back. */
  let bloom = $state<{ id: string; key: number } | null>(null);

  const focused = $derived(bubbles[Math.min(focus, len - 1)]!);
  const prev = $derived(bubbles[(focus - 1 + len) % len]!);
  const next = $derived(bubbles[(focus + 1) % len]!);
  const availableGenres = $derived(genresForSelection(items, selectedTypes));
  const availableTags = $derived(tagsForSelection(items, selectedTypes, selectedGenre));
  const faceText = $derived(describeBallFace(selectedTypes, selectedGenre, selectedTag));
  const hasFilters = $derived(selectedTypes.length > 0 || selectedGenre !== null || !!selectedTag);

  function countFor(b: BubbleDef): number {
    return items.filter((i) => i.deletedAt === undefined && (b.id === 'all' || i.type === b.id)).length;
  }
  const focusedCount = $derived(countFor(focused));

  function isSelected(b: BubbleDef): boolean {
    if (b.id === 'all') return selectedTypes.length === 0 && selectedGenre !== null;
    return selectedTypes.includes(b.id);
  }

  /**
   * Places a bubble on a tilted ring around the ball. Angle 0 is the back of
   * the ring (top of the screen, small and soft); ±90° are the sides (big,
   * leaning outward); the front of the ring passes behind the screen edge and
   * is hidden.
   */
  function place(i: number) {
    let k = (((i - rot) % len) + len) % len;
    if (k > len / 2) k -= len;
    const a = k * STEP;
    const s = Math.sin(a);
    const c = Math.cos(a);
    const visible = Math.abs(a) <= 1.75; // about ±100°
    const near = (1 - c) / 2; // 0 at the back, 1 at the front
    return {
      visible,
      x: s, // × ring radius
      y: -c * 0.9 + 0.1, // × ring height; the sides sit level with the screen
      scale: 0.62 + 0.38 * near,
      sx: 1 - 0.3 * Math.abs(s),
      sy: 0.5 + 0.5 * Math.min(1, Math.abs(s) * 1.1),
      tilt: s * 22,
      blur: Math.max(0, c) * 2.6,
      z: Math.round(near * 10) + 1,
    };
  }

  function sparkle(id: string) {
    sparkleId = id;
    sparkleKey += 1;
    const key = sparkleKey;
    bloom = { id, key };
    setTimeout(() => {
      if (bloom?.key === key) bloom = null;
    }, 750);
    setTimeout(() => {
      if (sparkleKey === key) sparkleId = null;
    }, 900);
  }

  function goTo(i: number) {
    focus = ((i % len) + len) % len;
    // Turn the shortest way round.
    let d = focus - (((rot % len) + len) % len);
    if (d > len / 2) d -= len;
    if (d < -len / 2) d += len;
    rot = rot + d;
  }

  function choose(b: BubbleDef, i: number) {
    goTo(i);
    if (b.id === 'all') {
      genreOpen = true;
      sparkle('all');
      if (selectedTypes.length > 0) onchange([], selectedGenre);
      return;
    }
    const types = toggleTypeFilter(selectedTypes, b.id);
    if (types.includes(b.id)) {
      sparkle(b.id);
      if (genresForSelection(items, types).length > 0) genreOpen = true;
    }
    const genres = genresForSelection(items, types);
    const keep =
      selectedGenre && genres.some((g) => g.toLowerCase() === selectedGenre.toLowerCase()) ? selectedGenre : null;
    onchange(types, keep);
  }

  function pickGenre(g: string) {
    onchange(selectedTypes, selectedGenre?.toLowerCase() === g.toLowerCase() ? null : g);
  }

  /** One bubble on the genre screen: a genre, or one of your tags. */
  type GenreBubble = { kind: 'genre' | 'tag'; value: string; color: string; ink: string };

  function inkFor(hex: string): string {
    const n = parseInt(hex.slice(1, 7), 16);
    const l = 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
    return l > 150 ? '#141414' : '#ffffff';
  }

  const genreBubbles = $derived.by((): GenreBubble[] => {
    const custom = loadCustomGenreList();
    const out: GenreBubble[] = availableGenres.map((g) => {
      const color = genreColor(g, custom);
      return { kind: 'genre', value: g, color, ink: inkFor(color) };
    });
    for (const t of availableTags) out.push({ kind: 'tag', value: t, color: '#26272d', ink: '#e6d6ff' });
    return out;
  });

  /** Honeycomb rows, 3 then 2, like the watch's app grid. */
  const honeycomb = $derived.by(() => {
    const rows: GenreBubble[][] = [];
    let i = 0;
    let three = true;
    while (i < genreBubbles.length) {
      const n = three ? 3 : 2;
      rows.push(genreBubbles.slice(i, i + n));
      i += n;
      three = !three;
    }
    return rows;
  });

  /** Bubbles swell in the middle of the round screen and shrink towards its rim. */
  function fisheye(node: HTMLElement, _deps?: unknown) {
    let raf = 0;
    const update = () => {
      raf = 0;
      const box = node.getBoundingClientRect();
      const cx = box.left + box.width / 2;
      const cy = box.top + box.height / 2;
      const r = box.width / 2;
      for (const el of node.querySelectorAll<HTMLElement>('.gbub')) {
        const b = el.getBoundingClientRect();
        const d = Math.hypot(b.left + b.width / 2 - cx, b.top + b.height / 2 - cy) / r;
        const k = Math.max(0.3, Math.min(1.12, 1.18 - d * 0.85));
        el.style.setProperty('--k', k.toFixed(3));
        el.style.setProperty('--o', Math.max(0.25, Math.min(1, 1.35 - d)).toFixed(3));
      }
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    node.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    // Start with the selected bubble (or the first) in the middle.
    requestAnimationFrame(() => {
      const on = node.querySelector<HTMLElement>('.gbub[aria-pressed="true"]') ?? node.querySelector<HTMLElement>('.gbub');
      if (on) node.scrollTop = on.offsetTop + on.offsetHeight / 2 - node.clientHeight / 2;
      update();
    });
    return {
      update: schedule,
      destroy() {
        cancelAnimationFrame(raf);
        node.removeEventListener('scroll', schedule);
        window.removeEventListener('resize', schedule);
      },
    };
  }

  function pickTag(t: string) {
    onchange(selectedTypes, selectedGenre, selectedTag?.toLowerCase() === t.toLowerCase() ? null : t);
  }

  // Drag sideways anywhere on the ball or ring to turn the ring.
  let startX = 0;
  let startRot = 0;
  let moved = false;
  let pointer: number | null = null;
  function down(e: PointerEvent) {
    if (e.button !== 0) return;
    pointer = e.pointerId;
    startX = e.clientX;
    startRot = rot;
    moved = false;
  }
  function move(e: PointerEvent) {
    if (pointer !== e.pointerId) return;
    const dx = e.clientX - startX;
    if (!moved && Math.abs(dx) < 8) return;
    moved = true;
    dragging = true;
    rot = startRot - dx / 70;
  }
  function up(e: PointerEvent) {
    if (pointer !== e.pointerId) return;
    pointer = null;
    if (moved) {
      dragging = false;
      goTo(Math.round(rot));
    }
  }
  function clickCapture(e: MouseEvent) {
    // A drag should never also count as a tap on a bubble.
    if (moved) {
      e.stopPropagation();
      e.preventDefault();
      moved = false;
    }
  }
  function key(e: KeyboardEvent) {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      goTo(focus - 1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      goTo(focus + 1);
    }
  }
</script>

<svelte:window
  onpointermove={move}
  onpointerup={up}
  onpointercancel={up}
  onkeydown={(e) => {
    if (e.key === 'Escape' && open) open = false;
  }}
/>

<button
  type="button"
  class="mini"
  class:active={hasFilters}
  aria-expanded={open}
  aria-label={hasFilters ? `Filters: ${faceText}` : 'Filters'}
  style:--bg={hasFilters ? face(selectedTypes.length === 1 ? selectedTypes[0]! : 'all').bg : 'radial-gradient(circle at 50% 35%, #15161a, #050506 70%)'}
  onclick={() => (open = !open)}
>
  <span class="mini-screen" aria-hidden="true">{#if open}<svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7 7 17" /></svg>{:else if hasFilters}✦{/if}</span>
</button>

{#if open}
<!-- Everything behind the open ball is blurred; tapping it closes the ball (the corner ball and Esc do too). -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="veil" aria-hidden="true" onclick={() => (open = false)}></div>

<nav class="dock" aria-label="Filter home wall">
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="stage" class:dragging onpointerdown={down} onclickcapture={clickCapture} onkeydown={key}>
    <div class="ring" role="group" aria-label="Content type bubbles">
      {#each bubbles as b, i (b.id)}
        {@const p = place(i)}
        {@const f = face(b.id)}
        {@const on = isSelected(b)}
        <button
          type="button"
          class="disc"
          class:on
          aria-pressed={on}
          aria-hidden={p.visible ? undefined : 'true'}
          tabindex={p.visible ? 0 : -1}
          style:--x={p.x}
          style:--y={p.y}
          style:--s={p.scale}
          style:--sx={p.sx}
          style:--sy={p.sy}
          style:--tilt={`${p.tilt}deg`}
          style:--blur={`${p.blur}px`}
          style:--bg={f.bg}
          style:--ink={f.ink}
          style:--rim={f.rim}
          style:z-index={p.z}
          style:opacity={p.visible ? 1 : 0}
          style:pointer-events={p.visible ? 'auto' : 'none'}
          onclick={() => choose(b, i)}
        >
          <span class="disc-face">
            <span class="puffy" class:long={b.label.length > 7}>{b.label}</span>
          </span>
          {#if on}<span class="twinkle" aria-hidden="true">✦</span>{/if}
          {#if sparkleId === b.id}
            {#key sparkleKey}
              <span class="burst" aria-hidden="true">
                {#each [0, 1, 2, 3, 4, 5, 6] as n (n)}<i style:--n={n}>✦</i>{/each}
              </span>
            {/key}
          {/if}
        </button>
      {/each}
    </div>

    <div class="ball" aria-hidden="true"></div>

    <div class="bezel">
      <div class="screen">
        {#if genreOpen && genreBubbles.length > 0}
          <!-- The genre screen: scroll the honeycomb and tap a genre (or tag), like a watch. -->
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <div class="gscreen" use:fisheye={genreBubbles} onpointerdown={(e) => e.stopPropagation()}>
            <div class="gcomb">
              {#each honeycomb as row, ri (ri)}
                <div class="grow">
                  {#each row as g (g.kind + g.value)}
                    {@const on = g.kind === 'genre'
                      ? selectedGenre?.toLowerCase() === g.value.toLowerCase()
                      : selectedTag?.toLowerCase() === g.value.toLowerCase()}
                    <button
                      type="button"
                      class="gbub"
                      class:tag={g.kind === 'tag'}
                      class:on
                      aria-pressed={on}
                      style:--bg={g.color}
                      style:--ink={g.ink}
                      onclick={() => (g.kind === 'genre' ? pickGenre(g.value) : pickTag(g.value))}
                    >
                      <span class="glabel" lang="en" style:--len={Math.max(5, ...(g.kind === 'tag' ? `#${g.value}` : g.value).split(' ').map((w) => w.length))}>{g.kind === 'tag' ? `#${g.value}` : g.value}</span>
                    </button>
                  {/each}
                </div>
              {/each}
            </div>
          </div>
          <p class="screen-label genre-label" aria-live="polite">{selectedGenre || selectedTag ? faceText : 'Genres'}</p>
          <button type="button" class="pill" aria-label="Back to types" onclick={() => (genreOpen = false)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
          </button>
        {:else}
        <p class="screen-label" aria-live="polite">{hasFilters ? faceText : focused.label}</p>

        <button
          type="button"
          class="peek left"
          aria-label={`Previous: ${prev.label}`}
          style:--bg={face(prev.id).bg}
          onclick={() => goTo(focus - 1)}
        ></button>

        <button
          type="button"
          class="dial"
          class:on={isSelected(focused)}
          aria-label={`${focusedCount} ${focused.label}: ${isSelected(focused) ? 'turn off' : 'show only these'}`}
          style:--bg={face(focused.id).bg}
          style:--ink={face(focused.id).ink}
          style:--rim={face(focused.id).rim}
          onclick={() => choose(focused, focus)}
        >
          <span class="dial-count puffy">{focusedCount}</span>
          {#if sparkleId === focused.id}
            {#key sparkleKey}
              <span class="burst" aria-hidden="true">
                {#each [0, 1, 2, 3, 4, 5, 6] as n (n)}<i style:--n={n}>✦</i>{/each}
              </span>
            {/key}
          {/if}
        </button>

        <button
          type="button"
          class="peek right"
          aria-label={`Next: ${next.label}`}
          style:--bg={face(next.id).bg}
          onclick={() => goTo(focus + 1)}
        ></button>

        {#if hasFilters}
          <button
            type="button"
            class="pill"
            aria-label="Clear filters"
            onclick={() => {
              genreOpen = false;
              onchange([], null, null);
            }}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        {:else}
          <button
            type="button"
            class="pill"
            aria-label="Filter by genre"
            aria-pressed={genreOpen}
            disabled={availableGenres.length === 0 && availableTags.length === 0}
            onclick={() => (genreOpen = !genreOpen)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4" /></svg>
          </button>
        {/if}
        {/if}
      </div>
      {#if bloom}
        {#key bloom.key}
          <div
            class="bloom"
            aria-hidden="true"
            style:--bg={face(bloom.id).bg}
            style:--ink={face(bloom.id).ink}
            style:--rim={face(bloom.id).rim}
          >
            <span class="puffy">{countFor(bubbles.find((b) => b.id === bloom?.id) ?? focused)}</span>
          </div>
        {/key}
      {/if}
    </div>
  </div>
</nav>
{/if}

<style>
  .veil {
    position: fixed;
    inset: 0;
    z-index: 24;
    background: color-mix(in srgb, var(--bg, #f6f1e9) 30%, transparent);
    animation: veil-in 260ms ease-out;
  }

  :global(html.ball-open .top),
  :global(html.ball-open .home-shell) {
    filter: blur(12px);
    transition: filter 260ms ease-out;
  }

  @keyframes veil-in {
    from {
      opacity: 0;
    }
  }

  /* The small ball in the bottom-right corner that opens the big one. */
  .mini {
    position: fixed;
    right: var(--space-4, 1rem);
    bottom: calc(var(--space-5, 1.25rem) + env(safe-area-inset-bottom));
    z-index: 27;
    width: 3.5rem;
    height: 3.5rem;
    padding: 0;
    border: 0;
    border-radius: 50%;
    display: grid;
    place-items: center;
    cursor: pointer;
    background:
      radial-gradient(circle at 50% 30%, transparent 40%, rgb(60 60 66 / 0.25) 75%, rgb(40 40 46 / 0.5) 100%),
      radial-gradient(circle, rgb(70 70 76 / 0.3) 0.7px, transparent 1.1px) 0 0 / 3.5px 3.5px,
      radial-gradient(circle at 40% 22%, #ffffff, #ececee 45%, #d4d4d8 78%, #b9b9be);
    box-shadow: 0 8px 20px rgb(30 25 20 / 0.28);
  }

  .mini-screen {
    width: 58%;
    height: 58%;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: var(--bg);
    color: #fff;
    font-size: 0.85rem;
    box-shadow:
      0 0 0 3px #f3f3f5,
      inset 0 -3px 6px rgb(0 0 0 / 0.35);
  }

  .mini.active .mini-screen {
    box-shadow:
      0 0 0 3px #fff,
      0 0 12px 2px rgb(255 255 255 / 0.8),
      inset 0 -3px 6px rgb(0 0 0 / 0.35);
  }

  .mini svg {
    width: 14px;
    height: 14px;
    fill: none;
    stroke: #e8e9ec;
    stroke-width: 2.4;
    stroke-linecap: round;
  }

  .mini:focus-visible {
    outline: 3px solid var(--accent, #1d4ed8);
    outline-offset: 3px;
  }

  .dock {
    /* Size of the fabric ball; everything else is measured from it. */
    --d: clamp(230px, min(64vw, 40vh), 330px);
    --ring-r: min(calc(var(--d) * 0.68), calc(50vw - var(--d) * 0.15));
    --ring-h: calc(var(--d) * 0.42);
    --disc: calc(var(--d) * 0.4);
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 25;
    display: flex;
    flex-direction: column;
    align-items: center;
    pointer-events: none;
  }

  .disc,
  .bezel {
    pointer-events: auto;
  }

  /* ---------- Genre screen (inside the ball) ---------- */
  .gscreen {
    position: absolute;
    inset: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: none;
    border-radius: 50%;
    touch-action: pan-y;
    animation: gscreen-in 320ms cubic-bezier(0.2, 0.9, 0.3, 1.2);
  }

  .gscreen::-webkit-scrollbar {
    display: none;
  }

  @keyframes gscreen-in {
    from {
      opacity: 0;
      transform: scale(0.6);
    }
  }

  /* Room above and below, so the first and last rows can reach the middle. */
  .gcomb {
    padding: 40% 0;
  }

  .grow {
    display: flex;
    justify-content: center;
    gap: 2%;
    margin-top: -5%;
  }

  .gbub {
    flex: none;
    width: 31%;
    aspect-ratio: 1;
    padding: 0 4%;
    border: 0;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: radial-gradient(circle at 35% 30%, color-mix(in srgb, var(--bg) 70%, #fff), var(--bg) 60%);
    color: var(--ink);
    transform: scale(var(--k, 1));
    opacity: var(--o, 1);
    transition: transform 90ms linear;
    cursor: pointer;
    box-shadow: inset 0 -4px 8px rgb(0 0 0 / 0.25);
  }

  .gbub.tag {
    background: #26272d;
    box-shadow:
      inset 0 0 0 1.5px #6b4fa8,
      inset 0 -4px 8px rgb(0 0 0 / 0.35);
  }

  .gbub.on {
    box-shadow:
      0 0 0 3px #fff,
      0 0 14px 3px rgb(255 255 255 / 0.5);
  }

  .gbub:focus-visible {
    outline: 3px solid #fff;
    outline-offset: 2px;
  }

  .glabel {
    max-width: 100%;
    overflow: hidden;
    /* Sized to its longest word, so a word is never split or clipped. */
    font-size: min(clamp(0.5rem, calc(var(--d) * 0.03), 0.66rem), calc(var(--d) * 0.22 / var(--len, 6)));
    font-weight: 800;
    line-height: 1.2;
    text-align: center;
    overflow-wrap: normal;
    hyphens: auto;
    display: -webkit-box;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    -webkit-box-orient: vertical;
  }


  .genre-label {
    z-index: 2;
    pointer-events: none;
    padding: 0.1rem 0.5rem;
    border-radius: 999px;
    background: rgb(5 5 6 / 0.75);
  }

  /* ---------- Stage: ring + ball ---------- */
  .stage {
    position: relative;
    width: 100%;
    /* Ring above + the part of the ball that shows. */
    height: calc(var(--d) * 1.25);
    touch-action: pan-y;
    user-select: none;
    -webkit-user-select: none;
  }

  /* The ring is centred on the screen of the ball. */
  .ring {
    position: absolute;
    left: 50%;
    bottom: calc(var(--d) * 0.62);
    width: 0;
    height: 0;
    z-index: 3;
  }

  .disc {
    position: absolute;
    left: 0;
    top: 0;
    width: var(--disc);
    height: var(--disc);
    margin: calc(var(--disc) / -2) 0 0 calc(var(--disc) / -2);
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: none;
    cursor: pointer;
    transform: translate(calc(var(--x) * var(--ring-r)), calc(var(--y) * var(--ring-h))) rotate(var(--tilt))
      scale(var(--s)) scale(var(--sx), var(--sy));
    filter: blur(var(--blur));
    transition:
      transform 520ms cubic-bezier(0.22, 1, 0.36, 1),
      filter 520ms ease,
      opacity 300ms ease;
  }

  .dragging .disc {
    transition: none;
  }

  .disc-face {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    overflow: hidden;
    border-radius: 50%;
    background: var(--bg);
    box-shadow:
      inset 0 2px 6px rgb(255 255 255 / 0.35),
      inset 0 -6px 14px rgb(0 0 0 / 0.28),
      0 14px 22px rgb(40 30 20 / 0.22);
  }

  /* Glassy highlight, like a lens. */
  .disc-face::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: 50%;
    background: radial-gradient(ellipse 60% 40% at 34% 18%, rgb(255 255 255 / 0.45), transparent 70%);
    pointer-events: none;
  }

  .disc.on .disc-face {
    box-shadow:
      0 0 0 3px #fff,
      0 0 22px 4px color-mix(in srgb, var(--ink) 60%, white),
      inset 0 -6px 14px rgb(0 0 0 / 0.28),
      0 14px 22px rgb(40 30 20 / 0.22);
  }

  .disc:focus-visible {
    outline: none;
  }

  .disc:focus-visible .disc-face {
    box-shadow:
      0 0 0 3px #fff,
      0 0 0 6px #1d4ed8;
  }

  /* Puffy, inflated lettering (like the bubble-number clock faces). */
  .puffy {
    position: relative;
    z-index: 1;
    display: block;
    max-width: 88%;
    font-family: 'Arial Rounded MT Bold', 'SF Pro Rounded', ui-rounded, 'Nunito', 'Segoe UI', system-ui, sans-serif;
    font-weight: 900;
    font-size: calc(var(--disc) * 0.2);
    line-height: 0.92;
    letter-spacing: -0.02em;
    text-align: center;
    color: var(--ink);
    -webkit-text-stroke: 1.5px var(--rim);
    paint-order: stroke fill;
    text-shadow:
      0 1px 0 var(--rim),
      0 2px 0 var(--rim),
      0 3px 0 color-mix(in srgb, var(--rim) 70%, black),
      0 6px 10px rgb(0 0 0 / 0.35);
    transform: rotate(-7deg);
    overflow-wrap: anywhere;
  }

  .puffy.long {
    font-size: calc(var(--disc) * 0.165);
  }

  .twinkle {
    position: absolute;
    top: 2%;
    right: 6%;
    z-index: 2;
    color: #fff;
    font-size: calc(var(--disc) * 0.16);
    text-shadow: 0 0 8px #fff;
    animation: twinkle 1.8s ease-in-out infinite;
  }

  @keyframes twinkle {
    0%,
    100% {
      opacity: 0.5;
      transform: scale(0.8) rotate(0deg);
    }
    50% {
      opacity: 1;
      transform: scale(1.15) rotate(20deg);
    }
  }

  /* A light sparkle burst when a bubble is chosen. */
  .burst {
    position: absolute;
    inset: 0;
    z-index: 3;
    pointer-events: none;
  }

  .burst i {
    --a: calc(var(--n) * 51.4deg);
    position: absolute;
    left: 50%;
    top: 50%;
    color: #fff;
    font-style: normal;
    font-size: 14px;
    text-shadow:
      0 0 6px #fff,
      0 0 12px #ffe9a8;
    animation: burst 820ms cubic-bezier(0.2, 0.8, 0.3, 1) forwards;
  }

  @keyframes burst {
    0% {
      opacity: 0;
      transform: translate(-50%, -50%) rotate(var(--a)) translateY(0) scale(0.3);
    }
    30% {
      opacity: 1;
    }
    100% {
      opacity: 0;
      transform: translate(-50%, -50%) rotate(var(--a)) translateY(calc(var(--disc) * -0.75)) scale(1);
    }
  }

  /* ---------- The fabric ball ---------- */
  .ball {
    position: absolute;
    left: 50%;
    bottom: calc(var(--d) * -0.24);
    width: var(--d);
    height: var(--d);
    margin-left: calc(var(--d) / -2);
    border-radius: 50%;
    z-index: 2;
    background:
      radial-gradient(circle at 50% 30%, transparent 38%, rgb(60 60 66 / 0.22) 72%, rgb(40 40 46 / 0.5) 100%),
      radial-gradient(circle, rgb(70 70 76 / 0.26) 0.8px, transparent 1.25px) 0 0 / 4.5px 4.5px,
      radial-gradient(circle, rgb(70 70 76 / 0.16) 0.8px, transparent 1.25px) 2.25px 2.25px / 4.5px 4.5px,
      radial-gradient(circle at 40% 22%, #ffffff, #ececee 45%, #d4d4d8 78%, #b9b9be);
    box-shadow:
      0 -2px 0 rgb(255 255 255 / 0.7),
      0 30px 60px rgb(30 25 20 / 0.25);
  }

  /* The glossy top: a white rim around the black screen. */
  .bezel {
    position: absolute;
    left: 50%;
    bottom: calc(var(--d) * 0.03);
    width: calc(var(--d) * 0.7);
    height: calc(var(--d) * 0.7);
    margin-left: calc(var(--d) * -0.35);
    border-radius: 50%;
    z-index: 4;
    padding: calc(var(--d) * 0.045);
    background: radial-gradient(circle at 50% 18%, #ffffff, #f1f1f3 55%, #dadadd 100%);
    box-shadow:
      inset 0 2px 3px #fff,
      inset 0 -3px 8px rgb(0 0 0 / 0.12),
      0 6px 16px rgb(0 0 0 / 0.14);
  }

  .screen {
    position: relative;
    width: 100%;
    height: 100%;
    border-radius: 50%;
    overflow: hidden;
    background: radial-gradient(circle at 50% 35%, #15161a, #050506 70%);
    box-shadow: inset 0 0 16px rgb(0 0 0 / 0.9);
  }

  .screen-label {
    position: absolute;
    top: 6%;
    left: 50%;
    max-width: 62%;
    margin: 0;
    transform: translateX(-50%);
    overflow: hidden;
    color: #b4b6bc;
    font-size: clamp(0.66rem, calc(var(--d) * 0.038), 0.82rem);
    font-weight: 600;
    text-align: center;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .dial {
    position: absolute;
    left: 50%;
    top: 50%;
    width: 64%;
    height: 64%;
    padding: 0;
    border: 0;
    border-radius: 50%;
    transform: translate(-50%, -50%);
    display: grid;
    place-items: center;
    background: var(--bg);
    cursor: pointer;
    box-shadow:
      inset 0 3px 8px rgb(255 255 255 / 0.25),
      inset 0 -8px 18px rgb(0 0 0 / 0.35);
  }

  .dial.on {
    box-shadow:
      0 0 0 2px #fff,
      0 0 18px 2px color-mix(in srgb, var(--ink) 55%, white),
      inset 0 -8px 18px rgb(0 0 0 / 0.35);
  }

  .dial .dial-count {
    font-size: calc(var(--d) * 0.17);
    max-width: none;
  }

  .dial:active {
    transform: translate(-50%, -50%) scale(0.96);
  }

  .dial:focus-visible,
  .peek:focus-visible,
  .pill:focus-visible {
    outline: 3px solid #fff;
    outline-offset: 2px;
  }

  /* Neighbouring faces peeking in at the screen's edges. */
  .peek {
    position: absolute;
    top: 50%;
    width: 15%;
    height: 44%;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: var(--bg);
    cursor: pointer;
    opacity: 0.9;
  }

  .peek.left {
    left: -4%;
    transform: translateY(-50%) rotate(-8deg);
  }

  .peek.right {
    right: -4%;
    transform: translateY(-50%) rotate(8deg);
  }

  .pill {
    position: absolute;
    bottom: 4%;
    left: 50%;
    width: 24%;
    min-width: 44px;
    height: 13%;
    min-height: 26px;
    padding: 0;
    border: 1px solid #2c2e35;
    border-radius: 999px;
    transform: translateX(-50%);
    display: grid;
    place-items: center;
    background: #1b1c21;
    cursor: pointer;
  }

  .pill:disabled {
    opacity: 0.45;
    cursor: default;
  }

  .pill svg {
    width: 12px;
    height: 12px;
    fill: none;
    stroke: #c7cad1;
    stroke-width: 2.2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  /* ---------- Dark theme: a midnight fabric ball ---------- */
  @media (prefers-color-scheme: dark) {
    :global(:root:not([data-theme='light'])) .ball {
      background:
        radial-gradient(circle at 50% 30%, transparent 38%, rgb(0 0 0 / 0.35) 72%, rgb(0 0 0 / 0.6) 100%),
        radial-gradient(circle, rgb(0 0 0 / 0.5) 1.05px, transparent 1.6px) 0 0 / 6px 6px,
        radial-gradient(circle, rgb(0 0 0 / 0.35) 1.05px, transparent 1.6px) 3px 3px / 6px 6px,
        radial-gradient(circle at 40% 22%, #5a5b62, #3a3b41 45%, #26272c 78%, #18181c);
    }
    :global(:root:not([data-theme='light'])) .bezel {
      background: radial-gradient(circle at 50% 18%, #6a6b72, #3b3c42 60%, #2a2b30);
    }
  }

  :global(:root[data-theme='dark']) .ball {
    background:
      radial-gradient(circle at 50% 30%, transparent 38%, rgb(0 0 0 / 0.35) 72%, rgb(0 0 0 / 0.6) 100%),
      radial-gradient(circle, rgb(0 0 0 / 0.5) 1.05px, transparent 1.6px) 0 0 / 6px 6px,
      radial-gradient(circle, rgb(0 0 0 / 0.35) 1.05px, transparent 1.6px) 3px 3px / 6px 6px,
      radial-gradient(circle at 40% 22%, #5a5b62, #3a3b41 45%, #26272c 78%, #18181c);
  }

  :global(:root[data-theme='dark']) .bezel {
    background: radial-gradient(circle at 50% 18%, #6a6b72, #3b3c42 60%, #2a2b30);
  }

  /* The chosen face swells over the screen and the rim, like in the reference video. */
  .bloom {
    position: absolute;
    inset: -2%;
    z-index: 5;
    display: grid;
    place-items: center;
    border-radius: 50%;
    background: var(--bg);
    box-shadow:
      inset 0 4px 12px rgb(255 255 255 / 0.3),
      inset 0 -12px 26px rgb(0 0 0 / 0.35),
      0 10px 30px rgb(0 0 0 / 0.25);
    pointer-events: none;
    animation: bloom 700ms ease-out forwards;
  }

  .bloom .puffy {
    font-size: calc(var(--d) * 0.19);
    max-width: none;
  }

  /* Subtle: the face grows just to the edge of the black screen (never over the rim) and fades. */
  @keyframes bloom {
    0% {
      transform: scale(0.66);
      opacity: 0;
    }
    35% {
      transform: scale(0.84);
      opacity: 0.85;
    }
    100% {
      transform: scale(0.7);
      opacity: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .disc {
      transition: none;
    }
    .twinkle,
    .burst,
    .bloom,
    .veil {
      animation: none;
      display: none;
    }
  }
</style>
