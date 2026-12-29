<script lang="ts">
  import { decorById } from './catalog';
  import { SHAPES, alive, glowOf, levelAt, rgbOf, turnHue, type Glow, type GlowStyle } from './glow';
  import type { Placed, Room } from './store';

  /**
   * The light on one shelf: a small, soft picture laid over the books and the
   * boards. Mid grey changes nothing, darker dims (the room), brighter lights
   * up (the lamps), so every lamp tints whatever stands near it, lamps next to
   * each other blend, and the sprites below stay sharp.
   */
  interface Props {
    pieces: Placed[];
    room: Room;
    motion: boolean;
    /** Changes when things move about without the shelf changing size. */
    layoutKey: unknown;
  }
  let { pieces, room, motion, layoutKey }: Props = $props();

  /** Warm half-dark, never grey. */
  const AMBIENT: Record<Room, readonly [number, number, number]> = { day: [1, 1, 1], evening: [0.92, 0.86, 0.8], night: [0.68, 0.59, 0.56] };
  /** Light never bleaches what it falls on, however many lamps there are. */
  const CEILING = 'rgb(200 192 180)';
  const FPS = 12;
  const SCALE = 6;

  let canvas = $state<HTMLCanvasElement>();
  const lit = $derived(pieces.flatMap((p) => { const g = glowOf(decorById(p.kind), p); return g ? [{ p, g }] : []; }));
  const needed = $derived(lit.length > 0 || room === 'night');

  type Source = { uid: string; k: number; x: number; y: number; r: number; g: Glow; foot: { x: number; y: number } | null };
  let sources: Source[] = [];
  const born = new Map<string, number>();
  let visible = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  /** One soft pool per colour and kind of light, drawn once. Brightest at the source, not in the middle. */
  const pools = new Map<string, HTMLCanvasElement>();
  function pool(color: string, style: GlowStyle | 'floor'): HTMLCanvasElement {
    const key = `${style}${color}`;
    const had = pools.get(key);
    if (had) return had;
    const c = Object.assign(document.createElement('canvas'), { width: 96, height: 96 });
    const g = c.getContext('2d')!;
    const [r, gr, b] = rgbOf(color);
    const lean = style === 'floor' ? 0 : SHAPES[style].dy * 40;
    const f = g.createRadialGradient(48, 48 - lean, 0, 48, 48, 48);
    for (const [at, a] of [[0, 0.6], [0.18, 0.44], [0.4, 0.23], [0.65, 0.09], [0.85, 0.025], [1, 0]] as const) f.addColorStop(at, `rgb(${r} ${gr} ${b} / ${a})`);
    g.fillStyle = f;
    g.fillRect(0, 0, 96, 96);
    if (pools.size > 150) pools.clear();
    pools.set(key, c);
    return c;
  }

  /** Where every lamp is now. Only asked again when something moves. */
  function measure() {
    const box = canvas?.parentElement;
    if (!canvas || !box) return;
    const b = box.getBoundingClientRect();
    if (!b.width || !b.height) return;
    const zoom = b.width / box.offsetWidth || 1;
    const w = Math.max(16, Math.min(260, Math.round(b.width / zoom / SCALE)));
    const k = w / b.width;
    const h = Math.max(8, Math.min(2400, Math.round(b.height * k)));
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    const by = new Map(lit.map((l) => [l.p.uid, l]));
    sources = [];
    for (const el of box.querySelectorAll<HTMLElement>('[data-light]')) {
      const l = by.get(el.dataset.light!);
      const placed = el.closest<HTMLElement>('.placed');
      if (!l || !placed) continue;
      const q = el.getBoundingClientRect();
      const em = parseFloat(getComputedStyle(placed).fontSize) * zoom;
      const pr = placed.getBoundingClientRect();
      const first = el.dataset.k === '0';
      sources.push({
        uid: l.p.uid, k: Number(el.dataset.k), g: l.g,
        x: (q.left - b.left) * k, y: (q.top - b.top) * k,
        r: Math.min(l.g.radius * em, 300 * zoom) * k,
        foot: first && !placed.classList.contains('hangs') ? { x: (pr.left + pr.width / 2 - b.left) * k, y: (pr.bottom - b.top) * k } : null,
      });
    }
    const now = performance.now() / 1000;
    for (const uid of born.keys()) if (!by.has(uid)) born.delete(uid);
    for (const uid of by.keys()) if (!born.has(uid)) born.set(uid, now);
  }

  function draw(still: boolean) {
    const c = canvas?.getContext('2d');
    if (!c || !canvas) return;
    const now = performance.now() / 1000;
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 1;
    c.fillStyle = `rgb(${AMBIENT[room].map((v) => Math.round(127.5 * v)).join(' ')})`;
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.globalCompositeOperation = 'screen';
    for (const s of sources) {
      const v = still ? { i: 1, r: 1, dx: 0, hue: 0 } : levelAt(s.g, now, s.uid, s.k, now - (born.get(s.uid) ?? 0));
      const shape = SHAPES[s.g.style];
      const color = turnHue(s.g.color, Math.round(v.hue / 6) * 6);
      const rx = s.r * v.r * shape.sx;
      const ry = s.r * v.r * shape.sy;
      c.globalAlpha = Math.min(1, s.g.intensity * v.i * (s.g.style === 'fairy' ? 0.42 : 0.72));
      c.drawImage(pool(color, s.g.style), s.x - rx + v.dx * s.r, s.y - ry + shape.dy * s.r, rx * 2, ry * 2);
      if (s.foot && shape.floor) {
        c.globalAlpha = Math.min(1, s.g.intensity * v.i * shape.floor * 0.5);
        c.drawImage(pool(color, 'floor'), s.foot.x - rx * 0.95, s.foot.y - ry * 0.2, rx * 1.9, ry * 0.4);
      }
    }
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'darken';
    c.fillStyle = CEILING;
    c.fillRect(0, 0, canvas.width, canvas.height);
  }

  const calm = () => !motion || matchMedia('(prefers-reduced-motion: reduce)').matches;

  function run() {
    clearTimeout(timer);
    if (!canvas || !visible || document.hidden) return;
    const still = calm();
    draw(still);
    // A neon sign only stutters as it comes on; after that it holds, and needs no more drawing.
    const now = performance.now() / 1000;
    const moving = !still && sources.some((s) => alive(s.g) && !(s.g.style === 'neon' && s.g.animation === 'own' && now - (born.get(s.uid) ?? 0) > 1));
    if (moving) timer = setTimeout(() => requestAnimationFrame(run), 1000 / FPS);
  }

  let asked = 0;
  function look() {
    cancelAnimationFrame(asked);
    asked = requestAnimationFrame(() => { measure(); run(); });
  }

  // Moved, resized, switched, recoloured, removed: look again.
  $effect(() => {
    void [JSON.stringify(pieces.map(({ photo: _p, text: _t, ...rest }) => rest)), room, motion, layoutKey, canvas];
    look();
  });

  $effect(() => {
    const c = canvas;
    const box = c?.parentElement;
    if (!c || !box) return;
    const size = new ResizeObserver(look);
    size.observe(box);
    // Off screen, nothing moves: not the light, not the bubbles.
    const seen = new IntersectionObserver(([e]) => {
      visible = !!e?.isIntersecting;
      box.classList.toggle('asleep', !visible);
      run();
    }, { rootMargin: '80px' });
    seen.observe(box);
    const less = matchMedia('(prefers-reduced-motion: reduce)');
    document.addEventListener('visibilitychange', run);
    less.addEventListener('change', run);
    return () => {
      size.disconnect();
      seen.disconnect();
      document.removeEventListener('visibilitychange', run);
      less.removeEventListener('change', run);
      box.classList.remove('asleep');
      clearTimeout(timer);
      cancelAnimationFrame(asked);
    };
  });
</script>

{#if needed}<canvas bind:this={canvas} class="light" aria-hidden="true"></canvas>{/if}

<style>
  .light {
    position: absolute;
    inset: 0;
    z-index: 3;
    width: 100%;
    height: 100%;
    border-radius: inherit;
    mix-blend-mode: hard-light;
    pointer-events: none;
  }
</style>
