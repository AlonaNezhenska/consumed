<script lang="ts">
  import { decorById } from './catalog';
  import type { Placed } from './store';

  /** Draws one decoration. Sizing comes from the parent (font-size / width). */
  interface Props {
    piece: Pick<Placed, 'kind' | 'color' | 'text' | 'photo'>;
    motion?: boolean;
  }
  let { piece, motion = false }: Props = $props();

  const def = $derived(decorById(piece.kind));
  const color = $derived(piece.color ?? def?.colors?.[0] ?? '#b08d57');

  /** A lighter and a darker shade, for drawn things like book stacks. */
  function shade(hex: string, amt: number): string {
    const n = parseInt(hex.slice(1), 16);
    const f = (c: number) => Math.round(Math.min(255, Math.max(0, amt > 0 ? c + (255 - c) * amt : c * (1 + amt))));
    return `rgb(${f((n >> 16) & 255)} ${f((n >> 8) & 255)} ${f(n & 255)})`;
  }

  const BULBS = 11;
  const STRANDS: [number, number][] = [[18, 70], [52, 46], [88, 82], [130, 58], [168, 76], [204, 40]];
</script>

{#if def}
  <span class="piece r-{def.render}" class:moving={motion} data-motion={def.motion ?? ''} style:--c={color}>
    {#if def.render === 'glyph'}
      <span class="glyph">{def.glyph}</span>
    {:else if def.render === 'lights'}
      <svg viewBox="0 0 220 40" class="wide-svg">
        <path d="M0 6 Q 55 34 110 10 T 220 6" fill="none" stroke="#3b3326" stroke-width="1.4" />
        {#each Array.from({ length: BULBS }, (_, i) => i) as i (i)}
          {@const t = (i + 0.5) / BULBS}
          {@const x = t * 220}
          {@const y = 6 + Math.sin(t * Math.PI * 2) * 11 + (t < 0.5 ? 6 : 2)}
          <circle class="bulb" cx={x} cy={y + 4} r="3.6" fill={color} style:--i={i} />
        {/each}
      </svg>
    {:else if def.render === 'garland'}
      <svg viewBox="0 0 220 44" class="wide-svg">
        <path d="M0 4 Q 110 30 220 4" fill="none" stroke="#5a4632" stroke-width="1.2" />
        {#each Array.from({ length: 9 }, (_, i) => i) as i (i)}
          {@const t = (i + 0.5) / 9}
          {@const x = t * 220}
          {@const y = 4 + 26 * 4 * t * (1 - t) * 0.92}
          <path d={`M${x - 9} ${y} L${x + 9} ${y} L${x} ${y + 17} Z`} fill={i % 2 ? shade(color, 0.45) : color} />
        {/each}
      </svg>
    {:else if def.render === 'ivy'}
      <svg viewBox="0 0 220 90" class="wide-svg ivy-svg">
        {#each STRANDS as [x, len], s (s)}
          <g class="strand" style:--s={s} style:transform-origin={`${x}px 0px`}>
            <path d={`M${x} 0 Q ${x + 6} ${len / 2} ${x - 2} ${len}`} fill="none" stroke={shade(color, -0.25)} stroke-width="1.2" />
            {#each Array.from({ length: Math.floor(len / 13) }, (_, k) => k) as k (k)}
              {@const ly = 8 + k * 13}
              <path
                d={`M${x} ${ly} q ${k % 2 ? 7 : -7} -3 ${k % 2 ? 10 : -10} 3 q ${k % 2 ? -4 : 4} 5 ${k % 2 ? -10 : 10} -3 z`}
                fill={k % 3 === 0 ? shade(color, 0.2) : color}
              />
            {/each}
          </g>
        {/each}
      </svg>
    {:else if def.render === 'polaroid'}
      <span class="polaroid">
        <span class="photo">{#if piece.photo}<img src={piece.photo} alt="" />{/if}</span>
        <span class="hand">{piece.text ?? ''}</span>
      </span>
    {:else if def.render === 'frame'}
      <span class="frame">
        <span class="photo">{#if piece.photo}<img src={piece.photo} alt="" />{/if}</span>
      </span>
    {:else if def.render === 'postcard'}
      <span class="postcard">
        <span class="photo">{#if piece.photo}<img src={piece.photo} alt="" />{/if}</span>
        <span class="pc-side"><span class="stamp"></span><span class="hand">{piece.text ?? ''}</span></span>
        <span class="pin"></span>
      </span>
    {:else if def.render === 'note'}
      <span class="note"><span class="tape"></span><span class="hand">{piece.text ?? ''}</span></span>
    {:else if def.render === 'sign'}
      <span class="sign"><span class="plank">{piece.text ?? ''}</span><span class="post"></span></span>
    {:else if def.render === 'bookends'}
      <svg viewBox="0 0 40 60" class="solid-svg">
        <path d="M4 60 V 8 Q 4 2 10 2 H 16 V 50 H 38 V 60 Z" fill={color} />
        <path d="M6 58 V 9 Q 6 4 10 4 H 13 V 58 Z" fill={shade(color, 0.25)} />
      </svg>
    {:else if def.render === 'stack'}
      <svg viewBox="0 0 60 42" class="solid-svg">
        <rect x="6" y="30" width="50" height="11" rx="1.5" fill={color} />
        <rect x="8" y="32.5" width="46" height="2" fill={shade(color, 0.5)} />
        <rect x="2" y="18" width="48" height="11" rx="1.5" fill={shade(color, 0.35)} />
        <rect x="4" y="20.5" width="44" height="2" fill={shade(color, 0.7)} />
        <rect x="10" y="6" width="42" height="11" rx="1.5" fill={shade(color, -0.3)} />
        <rect x="12" y="8.5" width="38" height="2" fill={shade(color, 0.3)} />
      </svg>
    {:else if def.render === 'box'}
      <svg viewBox="0 0 60 44" class="solid-svg">
        <rect x="4" y="10" width="52" height="34" rx="2" fill={color} />
        <rect x="2" y="4" width="56" height="9" rx="2" fill={shade(color, -0.18)} />
        <rect x="22" y="22" width="16" height="9" rx="1.5" fill={shade(color, 0.55)} />
      </svg>
    {/if}
  </span>
{/if}

<style>
  .piece {
    display: block;
    line-height: 1;
    user-select: none;
    -webkit-user-select: none;
  }

  .glyph {
    display: block;
    font-size: 1em;
    filter: drop-shadow(0 2px 2px rgb(0 0 0 / 0.25));
  }

  .wide-svg {
    display: block;
    width: 100%;
    height: auto;
    overflow: visible;
  }

  .solid-svg {
    display: block;
    width: 1.3em;
    height: auto;
    filter: drop-shadow(0 2px 2px rgb(0 0 0 / 0.25));
  }

  .bulb {
    filter: drop-shadow(0 0 3px var(--c));
  }

  /* ---------- Paper things ---------- */
  .hand {
    font-family: 'Segoe Print', 'Bradley Hand', 'Marker Felt', 'Comic Sans MS', cursive;
    color: #2a2420;
    line-height: 1.05;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .photo {
    display: block;
    overflow: hidden;
    background: linear-gradient(160deg, #f6c98d, #d97a6c 55%, #6c5a8e);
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
    box-shadow: 0 2px 5px rgb(0 0 0 / 0.28);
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
    border-radius: 2px;
    box-shadow:
      inset 0 0 0 0.04em rgb(255 255 255 / 0.35),
      0 2px 5px rgb(0 0 0 / 0.3);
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
    box-shadow: 0 2px 5px rgb(0 0 0 / 0.28);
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
    border-radius: 50%;
    background: radial-gradient(circle at 35% 35%, #ff8a8a, #b3202a);
    box-shadow: 0 1px 1px rgb(0 0 0 / 0.4);
  }

  .note {
    position: relative;
    display: grid;
    place-items: center;
    width: 1.3em;
    height: 1.3em;
    padding: 0.1em;
    background: var(--c);
    box-shadow: 0 2px 4px rgb(0 0 0 / 0.25);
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
    border-radius: 0.06em;
    background: linear-gradient(180deg, var(--c), color-mix(in srgb, var(--c) 70%, #000));
    color: #fbf1dc;
    font-family: Georgia, 'Times New Roman', serif;
    font-size: 0.28em;
    font-style: italic;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    box-shadow: 0 2px 4px rgb(0 0 0 / 0.3);
  }

  .post {
    width: 0.07em;
    height: 0.45em;
    background: color-mix(in srgb, var(--c) 60%, #000);
  }

  /* ---------- Gentle movement (only when moving details are on) ---------- */
  @media (prefers-reduced-motion: no-preference) {
    .moving[data-motion='flicker'] .glyph {
      animation: flicker 2.6s ease-in-out infinite;
    }
    .moving[data-motion='glow'] .glyph {
      animation: glow 4s ease-in-out infinite;
    }
    .moving[data-motion='twinkle'] .glyph {
      animation: twinkle 3s ease-in-out infinite;
    }
    .moving[data-motion='sway'] .glyph {
      transform-origin: 50% 100%;
      animation: sway 5s ease-in-out infinite;
    }
    .moving .bulb {
      animation: bulb 2.4s ease-in-out infinite;
      animation-delay: calc(var(--i) * -0.37s);
    }
    .moving .strand {
      animation: vine 6s ease-in-out infinite;
      animation-delay: calc(var(--s) * -1.1s);
    }
  }

  @keyframes flicker {
    0%, 100% { filter: drop-shadow(0 0 6px rgb(255 190 90 / 0.9)); transform: scale(1); }
    30% { filter: drop-shadow(0 0 3px rgb(255 170 80 / 0.6)); transform: scale(0.985, 1.01); }
    55% { filter: drop-shadow(0 0 8px rgb(255 200 110 / 1)); transform: scale(1.01, 0.99); }
  }

  @keyframes glow {
    0%, 100% { filter: drop-shadow(0 0 3px rgb(255 210 140 / 0.5)); }
    50% { filter: drop-shadow(0 0 10px rgb(255 210 140 / 0.95)); }
  }

  @keyframes twinkle {
    0%, 100% { opacity: 1; }
    50% { opacity: 0.72; }
  }

  @keyframes sway {
    0%, 100% { transform: rotate(-2.5deg); }
    50% { transform: rotate(2.5deg); }
  }

  @keyframes bulb {
    0%, 100% { opacity: 1; }
    50% { opacity: 0.45; }
  }

  @keyframes vine {
    0%, 100% { transform: rotate(-1.5deg); }
    50% { transform: rotate(1.5deg); }
  }
</style>
