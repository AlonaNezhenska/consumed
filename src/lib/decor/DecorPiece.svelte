<script lang="ts">
  import { decorById } from './catalog';
  import { glowOf, hueOf } from './glow';
  import { DRAWN_SIZE, pixelDrawing, pixelGlyph, pixelPhoto, type Drawn } from './pixels';
  import { SHEET, SPRITES } from './sprites';
  import sheet from './sprites.webp';
  import type { Placed } from './store';

  /** Draws one decoration, always in pixels. Sizing comes from the parent (font-size / width). */
  interface Props {
    piece: Pick<Placed, 'kind'> & Partial<Placed>;
    motion?: boolean;
    /** Fit into a small tile instead of its size on the shelf. */
    fit?: boolean;
  }
  let { piece, motion = false, fit = false }: Props = $props();

  /** Sheet pixels to one em, so every sprite keeps the same pixel size. */
  const PX_PER_EM = 56;
  /** Things that shine all over. A candle or a lantern only shines from its flame. */
  const HALO = new Set(['moon', 'crystal', 'neon', 'orb', 'fairy']);

  const def = $derived(decorById(piece.kind));
  const color = $derived(piece.color ?? def?.colors?.[0] ?? '#b08d57');
  const glow = $derived(glowOf(def, piece));

  const sprite = $derived.by(() => {
    if (def?.render !== 'sprite' || !def.sprite) return null;
    const [x, y, w, h] = SPRITES[def.sprite];
    const k = fit ? 1.35 / Math.max(w, h) : (def.h ?? h / PX_PER_EM) / h; // em per sheet pixel
    const em = (n: number) => `${(n * k).toFixed(4)}em`;
    return { width: em(w), height: em(h), size: `${em(SHEET[0])} ${em(SHEET[1])}`, at: `${em(-x)} ${em(-y)}` };
  });
  const drawn = $derived(def && def.render in DRAWN_SIZE ? (def.render as Drawn) : null);

  /** Turning the picture's colour with its light. */
  const hue = $derived(def?.glow?.recolor && !def.colors && piece.glowColour ? Math.round(hueOf(piece.glowColour) - hueOf(def.glow.color)) : 0);
  const filter = $derived(
    !def?.glow ? undefined
    : !glow ? 'brightness(0.6) saturate(0.65)'
    : `${hue ? `hue-rotate(${hue}deg) ` : ''}${HALO.has(glow.style) ? `drop-shadow(0 0 0.09em ${glow.color})` : ''}` || undefined,
  );
  const specks = $derived(!glow ? null : glow.style === 'potion' ? 'bubble' : glow.style === 'crystal' || glow.style === 'orb' ? 'spark' : null);

  // Your photo in pixels: made here, the photo itself stays as it was.
  let pixelled = $state<string | null>(null);
  $effect(() => {
    const src = piece.photo;
    pixelled = null;
    if (!src || !piece.photoPixel) return;
    let current = true;
    pixelPhoto(src).then((p) => current && (pixelled = p)).catch(() => {});
    return () => (current = false);
  });
  const photo = $derived(piece.photo && piece.photoPixel ? pixelled : piece.photo);
</script>

{#snippet picture()}<span class="photo">{#if photo}<img src={photo} class:pix={piece.photoPixel} alt="" />{/if}</span>{/snippet}

{#if def}
  <span class="piece r-{def.render}" class:moving={motion} data-motion={def.motion ?? ''} style:--c={color}>
    {#if sprite}
      <span class="pix art sprite" style:width={sprite.width} style:height={sprite.height} style:background-image={`url("${sheet}")`} style:background-size={sprite.size} style:background-position={sprite.at} style:filter></span>
    {:else if def.render === 'glyph' && def.glyph}
      <img class="pix art glyph" src={pixelGlyph(def.glyph)} alt="" draggable="false" style:filter />
    {:else if drawn}
      <img class="pix art" class:wide-img={def.wide} class:solid-img={!def.wide} class:strand={drawn === 'ivy'} src={pixelDrawing(drawn, color)} width={DRAWN_SIZE[drawn][0]} height={DRAWN_SIZE[drawn][1]} alt="" draggable="false" style:filter />
    {:else if def.render === 'polaroid'}
      <span class="polaroid">
        {@render picture()}
        <span class="hand">{piece.text ?? ''}</span>
      </span>
    {:else if def.render === 'frame'}
      <span class="frame">{@render picture()}</span>
    {:else if def.render === 'postcard'}
      <span class="postcard">
        {@render picture()}
        <span class="pc-side"><span class="stamp"></span><span class="hand">{piece.text ?? ''}</span></span>
        <span class="pin"></span>
      </span>
    {:else if def.render === 'note'}
      <span class="note"><span class="tape"></span><span class="hand">{piece.text ?? ''}</span></span>
    {:else if def.render === 'sign'}
      <span class="sign"><span class="plank">{piece.text ?? ''}</span><span class="post"></span></span>
    {/if}
    {#if glow && def.glow && piece.uid}
      <!-- Where the light comes from: LightLayer reads these places. -->
      {#each def.glow.at as [x, y], k (k)}
        <i class="src" data-light={piece.uid} data-k={k} style:left={`${x * 100}%`} style:top={`${y * 100}%`}></i>
      {/each}
      {#if specks && motion}
        <span class="specks {specks}" aria-hidden="true" style:--g={glow.color}>{#each [0, 1, 2, 3] as n (n)}<i style:--n={n}></i>{/each}</span>
      {/if}
    {/if}
  </span>
{/if}

<style>
  .piece {
    position: relative;
    display: block;
    line-height: 1;
    user-select: none;
    -webkit-user-select: none;
  }

  .pix {
    image-rendering: pixelated;
  }

  .art {
    display: block;
  }

  .sprite {
    background-repeat: no-repeat;
  }

  .glyph {
    width: 1.2em;
    height: 1.2em;
  }

  .wide-img {
    width: 100%;
    height: auto;
  }

  .solid-img {
    width: 1.3em;
    height: auto;
  }

  .src {
    position: absolute;
    width: 0;
    height: 0;
  }

  /* Tiny square specks: bubbles in a potion, a sparkle on a crystal. */
  .specks {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }

  .specks i {
    position: absolute;
    left: calc(24% + var(--n) * 17%);
    top: calc(14% + var(--n) * 13%);
    width: 0.07em;
    height: 0.07em;
    background: color-mix(in srgb, var(--g) 35%, #fff);
    opacity: 0;
  }

  .bubble i {
    top: 72%;
  }

  /* ---------- Paper things ---------- */
  .hand {
    font-family: ui-monospace, 'Cascadia Mono', Menlo, 'Courier New', monospace;
    font-weight: 700;
    letter-spacing: -0.04em;
    color: #2a2420;
    line-height: 1.05;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .photo {
    display: block;
    overflow: hidden;
    /* A little sunset over hills, until there's a picture of yours. */
    background:
      linear-gradient(0deg, #2c2a3c 0 14%, #4c3f5c 14% 27%, transparent 27%),
      linear-gradient(180deg, #5c4a7a 0 18%, #96607e 18% 36%, #cf7a68 36% 54%, #eba66a 54% 68%, #f6cf90 68%);
  }

  .photo img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .polaroid {
    display: flex;
    flex-direction: column;
    width: 1.9em;
    padding: 0.12em 0.12em 0;
    background: #fdfcf8;
    box-shadow: 0 0 0 0.045em #1d120d;
  }

  .polaroid .photo {
    aspect-ratio: 1;
  }

  .polaroid .hand {
    height: 0.5em;
    font-size: 0.22em;
    padding-top: 0.35em;
    text-align: center;
    white-space: nowrap;
  }

  .frame {
    display: block;
    width: 1.6em;
    padding: 0.14em;
    background: var(--c);
    box-shadow:
      inset 0.045em 0.045em 0 rgb(255 255 255 / 0.35),
      inset -0.045em -0.045em 0 rgb(0 0 0 / 0.3),
      0 0 0 0.045em #1d120d;
  }

  .frame .photo {
    aspect-ratio: 4 / 5;
    box-shadow: inset 0 0 0 0.05em rgb(0 0 0 / 0.25);
  }

  .postcard {
    position: relative;
    display: flex;
    gap: 0.08em;
    width: 2.4em;
    height: 1.55em;
    padding: 0.1em;
    background: #fbf5e6;
    box-shadow: 0 0 0 0.045em #1d120d;
  }

  .postcard .photo {
    flex: 1;
  }

  .pc-side {
    display: flex;
    flex: 1;
    flex-direction: column;
    align-items: flex-end;
    gap: 0.08em;
    min-width: 0;
  }

  .stamp {
    width: 0.32em;
    height: 0.38em;
    border: 0.03em dashed #b33a3a;
    background: #f2c14e;
  }

  .postcard .hand {
    font-size: 0.2em;
    text-align: right;
  }

  .pin {
    position: absolute;
    top: -0.08em;
    left: 50%;
    width: 0.18em;
    height: 0.18em;
    background: linear-gradient(135deg, #ff8a8a 0 45%, #b3202a 45%);
    box-shadow: 0 0 0 0.04em #1d120d;
  }

  .note {
    position: relative;
    display: grid;
    place-items: center;
    width: 1.3em;
    height: 1.3em;
    padding: 0.1em;
    background: var(--c);
    box-shadow: 0 0 0 0.045em #1d120d;
  }

  .note .hand {
    font-size: 0.24em;
    text-align: center;
    max-height: 100%;
  }

  .tape {
    position: absolute;
    top: -0.08em;
    left: 30%;
    width: 40%;
    height: 0.16em;
    background: rgb(255 255 255 / 0.6);
    transform: rotate(-4deg);
  }

  .sign {
    display: flex;
    flex-direction: column;
    align-items: center;
  }

  .plank {
    max-width: 3.4em;
    padding: 0.12em 0.25em;
    background: linear-gradient(180deg, color-mix(in srgb, var(--c) 80%, #fff) 0 12%, var(--c) 12% 72%, color-mix(in srgb, var(--c) 70%, #000) 72%);
    color: #fbf1dc;
    font-family: ui-monospace, 'Cascadia Mono', Menlo, 'Courier New', monospace;
    font-size: 0.28em;
    font-weight: 700;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    box-shadow: 0 0 0 0.16em #1d120d;
  }

  .post {
    width: 0.07em;
    height: 0.45em;
    background: color-mix(in srgb, var(--c) 60%, #000);
  }

  /* ---------- Gentle movement (only when moving details are on). Light moves in LightLayer. ---------- */
  @media (prefers-reduced-motion: no-preference) {
    .moving[data-motion='twinkle'] .glyph {
      animation: twinkle 3s steps(6) infinite;
    }
    .moving[data-motion='sway'] .art {
      transform-origin: 50% 100%;
      animation: sway 5s ease-in-out infinite;
    }
    .moving[data-motion='sway'] .strand {
      transform-origin: 50% 0;
    }
    .specks i {
      animation: spark 5.5s steps(8) infinite;
      animation-delay: calc(var(--n) * -1.9s);
    }
    .bubble i {
      animation: bubble 3.6s steps(12) infinite;
      animation-delay: calc(var(--n) * -1.1s);
    }
  }

  :global(.asleep) .art,
  :global(.asleep) .specks i {
    animation-play-state: paused !important;
  }

  @keyframes twinkle {
    0%, 100% { opacity: 1; }
    50% { opacity: 0.72; }
  }

  @keyframes sway {
    0%, 100% { transform: rotate(-2deg); }
    50% { transform: rotate(2deg); }
  }

  @keyframes spark {
    0%, 78%, 100% { opacity: 0; transform: translateY(0); }
    88% { opacity: 1; transform: translateY(-0.12em); }
  }

  @keyframes bubble {
    0% { opacity: 0; transform: translateY(0); }
    20% { opacity: 0.9; }
    80% { opacity: 0.7; }
    100% { opacity: 0; transform: translateY(-0.75em); }
  }
</style>
