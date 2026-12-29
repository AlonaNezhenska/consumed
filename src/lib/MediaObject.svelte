<script lang="ts">
  import { isManga, type ItemType } from './model';

  /**
   * Anything you've consumed as a small physical object: a book, a VHS tape,
   * a box set, a game cartridge, a cassette, a record, a magazine, a stapled
   * zine, a ring binder or a floppy disk. Used on the shelves and in search
   * results, so what you find already looks like what will stand on the shelf.
   * Purely decorative: the title is always shown as text next to it.
   */
  interface Props {
    type: ItemType;
    title: string;
    /** A stored cover… */
    cover?: Blob | undefined;
    /** …or an image URL that's already safe to show (blob:). */
    src?: string | undefined;
    audiobook?: boolean;
    /** For a slight, stable tilt. */
    seed?: string;
    /** Stands straight (headers and lists), no tilt. */
    flat?: boolean;
    /** Too small to read: leave the hand-written label blank (the title is next to it anyway). */
    quiet?: boolean;
    /** The thing itself, when there is one: manga stand as volumes, series get a tape per season. */
    of?: { type: ItemType; genre?: string; tags?: readonly string[]; seasons?: readonly unknown[] };
  }
  let { type, title, cover, src, audiobook = false, seed = title, flat = false, quiet = false, of }: Props = $props();
  const tapes = $derived(Math.max(3, Math.min(6, of?.seasons?.length ?? 3)));

  let url = $state<string | null>(null);
  $effect(() => {
    if (src) {
      url = src;
      return;
    }
    if (!cover) {
      url = null;
      return;
    }
    const u = URL.createObjectURL(cover);
    url = u;
    return () => URL.revokeObjectURL(u);
  });

  type Kind = 'book' | 'manga' | 'dvd' | 'boxset' | 'cartridge' | 'cassette' | 'record' | 'magazine' | 'zine' | 'binder' | 'floppy';
  const kind = $derived<Kind>(
    audiobook ? 'cassette'
    : of && isManga(of) ? 'manga'
    : type === 'book' ? 'book'
    : type === 'movie' ? 'dvd'
    : type === 'series' ? 'boxset'
    : type === 'game' ? 'cartridge'
    : type === 'podcast' ? 'cassette'
    : type === 'album' ? 'record'
    : type === 'article' ? 'magazine'
    : type === 'fanfiction' ? 'zine'
    : type === 'course' ? 'binder'
    : 'floppy',
  );
  /** Width to height of each object, so a box can fit any of them by height (the home wall does). */
  const AR: Record<Kind, number> = {
    book: 2 / 3.05, manga: 0.82, dvd: 0.92, boxset: 0.8, cartridge: 0.9, cassette: 1.45,
    record: 1.12, magazine: 0.76, zine: 0.72, binder: 0.82, floppy: 1,
  };
  const tilt = $derived(flat ? '0deg' : `${((seed.charCodeAt(0) || 0) % 5) - 2}deg`);
</script>

<span class="obj {kind}" class:quiet aria-hidden="true" style:--tilt={tilt} style:--ar={AR[kind]} style:--c={`var(--type-${type})`}>
  {#if kind === 'book'}
    <span class="face">
      {#if url}<img src={url} alt="" decoding="async" />{:else}<span class="jacket"><span class="j-title">{title}</span></span>{/if}
      <span class="spine-shade"></span>
    </span>
    <span class="pages"></span>
  {:else if kind === 'manga'}
    <!-- A few volumes of the set standing together, the newest facing out. -->
    <span class="vols">
      <span class="vspine v1"><i>{title}</i><b>1</b></span>
      <span class="vspine v2"><i>{title}</i><b>2</b></span>
      <span class="vfront">
        {#if url}<img src={url} alt="" decoding="async" />{:else}<span class="jacket"><span class="j-title">{title}</span></span>{/if}
        <span class="vband"></span>
      </span>
    </span>
  {:else if kind === 'dvd'}
    <!-- A DVD pulled halfway out of its case, the artwork printed on the disc. -->
    <span class="disc" class:plain={!url}>
      {#if url}<img src={url} alt="" decoding="async" />{:else}<span class="hand d-title">{title}</span>{/if}
      <span class="shine"></span>
      <span class="hole"></span>
    </span>
    <span class="case">
      <span class="c-top"><b>DVD</b><i class="c-disc"></i></span>
      <span class="c-art">
        {#if url}<img src={url} alt="" decoding="async" />{:else}<span class="jacket"><span class="j-title">{title}</span></span>{/if}
      </span>
      <span class="gloss"></span>
    </span>
  {:else if kind === 'boxset'}
    <span class="tops">{#each Array(tapes) as _, k (k)}<i></i>{/each}</span>
    {#if url}
      <span class="sleeve">
        <img src={url} alt="" decoding="async" />
        <span class="band"><b>VHS</b><em>box set</em></span>
        <span class="gloss"></span>
      </span>
    {:else}
      <span class="tape">
        <span class="paper"><span class="hand">{title}</span></span>
        <span class="window"><i></i><i></i></span>
      </span>
    {/if}
  {:else if kind === 'cartridge'}
    <span class="cart">
      <span class="ridges"></span>
      <span class="label">
        {#if url}<img src={url} alt="" decoding="async" />{:else}<span class="l-title">{title}</span>{/if}
      </span>
      <span class="notch"></span>
    </span>
  {:else if kind === 'cassette'}
    <span class="cass">
      <span class="c-label">
        {#if url}<img class="c-art" src={url} alt="" decoding="async" />{/if}
        <span class="hand c-title">{title}</span>
      </span>
      <span class="window"><i></i><i></i></span>
      <span class="c-foot"></span>
    </span>
  {:else if kind === 'record'}
    <span class="vinyl"></span>
    <span class="rsleeve">
      {#if url}<img src={url} alt="" decoding="async" />{:else}<span class="l-title">{title}</span>{/if}
    </span>
  {:else if kind === 'magazine'}
    <span class="mag">
      {#if url}
        <img src={url} alt="" decoding="async" />
        <span class="masthead">{title}</span>
      {:else}
        <span class="clip">
          <span class="clip-title">{title}</span>
          <span class="cols"><i></i><i></i></span>
        </span>
      {/if}
    </span>
  {:else if kind === 'zine'}
    <span class="under"></span>
    <span class="zpage">
      <span class="staple s1"></span><span class="staple s2"></span>
      {#if url}<img class="photocopy" src={url} alt="" decoding="async" />{/if}
      <span class="hand z-title">{title}</span>
    </span>
  {:else if kind === 'binder'}
    <span class="bind">
      <span class="rings"><i></i><i></i><i></i></span>
      <span class="b-label">
        {#if url}<img src={url} alt="" decoding="async" />{:else}<span class="l-title">{title}</span>{/if}
      </span>
    </span>
  {:else}
    <span class="floppy">
      <span class="shutter"><i></i></span>
      <span class="f-label">
        {#if url}<img src={url} alt="" decoding="async" />{/if}
        <span class="hand f-title">{title}</span>
      </span>
    </span>
  {/if}
</span>

<style>
  .obj {
    position: relative;
    display: flex;
    flex-direction: column;
    width: 100%;
    margin-top: auto;
    transform: rotate(var(--tilt, 0deg));
    transform-origin: 50% 100%;
  }

  .quiet :is(.hand, .j-title, .l-title, .clip-title, .masthead) {
    visibility: hidden;
  }

  img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .hand {
    color: #17161c;
    font-family: 'Segoe Print', 'Bradley Hand', 'Marker Felt', 'Comic Sans MS', cursive;
    font-weight: 700;
    line-height: 1.1;
    text-align: center;
    overflow-wrap: anywhere;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .l-title,
  .j-title {
    font-family: var(--font-serif, Georgia, serif);
    font-weight: 700;
    line-height: 1.15;
    overflow-wrap: anywhere;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 4;
    line-clamp: 4;
    overflow: hidden;
  }

  /* ---------- Book ---------- */
  .book {
    aspect-ratio: 2 / 3.05;
  }

  .face {
    position: relative;
    flex: 1;
    overflow: hidden;
    border-radius: 2px 5px 5px 2px;
    box-shadow: 0 3px 7px rgb(0 0 0 / 0.28);
  }

  .jacket {
    display: flex;
    align-items: flex-end;
    height: 100%;
    padding: 12% 10% 12% 16%;
    background: linear-gradient(135deg, color-mix(in srgb, var(--c) 82%, #fff), var(--c));
    color: #fbf6ee;
    font-size: clamp(0.66rem, 2.3vw, 0.85rem);
  }

  .spine-shade {
    position: absolute;
    inset: 0;
    background: linear-gradient(90deg, rgb(0 0 0 / 0.35) 0 3%, rgb(255 255 255 / 0.18) 4% 5%, transparent 9%);
    pointer-events: none;
  }

  .pages {
    position: absolute;
    right: -2px;
    top: 3px;
    bottom: 2px;
    width: 3px;
    border-radius: 0 2px 2px 0;
    background: repeating-linear-gradient(180deg, #f6efe2 0 1px, #ddd2bf 1px 2px);
    z-index: -1;
  }

  /* ---------- Manga: small volumes standing together ---------- */
  .manga {
    aspect-ratio: 0.82;
  }

  .vols {
    position: relative;
    display: flex;
    flex: 1;
    align-items: flex-end;
  }

  .vspine {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: space-between;
    width: 11%;
    height: 96%;
    padding: 6% 0 4%;
    border-radius: 2px 0 0 2px;
    background: linear-gradient(90deg, color-mix(in srgb, var(--c) 70%, #111), var(--c) 45%, color-mix(in srgb, var(--c) 80%, #fff));
    box-shadow: inset -1px 0 0 rgb(0 0 0 / 0.25), 1px 0 2px rgb(0 0 0 / 0.25);
    color: #fff;
    overflow: hidden;
  }

  .vspine.v2 {
    height: 98%;
    background: linear-gradient(90deg, #ece8e0, #fff 45%, #ddd7cc);
    color: #1b1a1f;
  }

  .vspine i {
    flex: 1;
    min-height: 0;
    overflow: hidden;
    writing-mode: vertical-rl;
    font-family: var(--font-serif, Georgia, serif);
    font-size: clamp(0.38rem, 1.2vw, 0.5rem);
    font-style: normal;
    font-weight: 700;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .vspine b {
    font-size: clamp(0.4rem, 1.2vw, 0.52rem);
  }

  .vfront {
    position: relative;
    flex: 1;
    height: 100%;
    overflow: hidden;
    border-radius: 1px 3px 3px 1px;
    background: #fff;
    box-shadow: 0 3px 7px rgb(0 0 0 / 0.28);
  }

  /* Manga covers have a white strip at the spine and a coloured band with the volume number. */
  .vfront::before {
    content: '';
    position: absolute;
    inset: 0 auto 0 0;
    z-index: 1;
    width: 6%;
    background: linear-gradient(90deg, #f4f1ea, #fff);
    box-shadow: 1px 0 0 rgb(0 0 0 / 0.12);
  }

  .vband {
    position: absolute;
    left: 6%;
    right: 0;
    bottom: 5%;
    height: 7%;
    background: color-mix(in srgb, var(--c) 85%, #000);
    opacity: 0.85;
  }

  .quiet .vspine i {
    visibility: hidden;
  }

  /* ---------- DVD: the disc pulled halfway out of its case ---------- */
  .dvd {
    aspect-ratio: 0.92;
    position: relative;
    display: block;
  }

  .case {
    position: absolute;
    left: 0;
    top: 0;
    bottom: 0;
    width: 70%;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    border-radius: 3px 4px 4px 3px;
    background: #15141a;
    box-shadow: inset 4px 0 0 rgb(0 0 0 / 0.45), 0 3px 8px rgb(0 0 0 / 0.35);
  }

  .c-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: 12%;
    padding: 0 8% 0 10%;
    background: linear-gradient(180deg, #2a2a33, #0d0d12);
    color: #f4f2ec;
  }

  .c-top b {
    font-family: 'Arial Black', Impact, sans-serif;
    font-size: clamp(0.42rem, 1.5vw, 0.56rem);
    font-style: italic;
    letter-spacing: -0.02em;
  }

  /* The little disc mark beside the logo. */
  .c-disc {
    width: 0.5rem;
    height: 0.5rem;
    border-radius: 50%;
    background: radial-gradient(circle, #0d0d12 0 22%, #c9ccd3 25%, #f4f4f6 60%, #a9adb6);
  }

  .c-art {
    flex: 1;
    min-height: 0;
    margin: 0 0 3% 6%;
    overflow: hidden;
  }

  .c-art .jacket {
    font-size: clamp(0.55rem, 2vw, 0.75rem);
  }

  .disc {
    position: absolute;
    right: 0;
    top: 50%;
    width: 64%;
    aspect-ratio: 1;
    transform: translateY(-50%);
    overflow: hidden;
    border-radius: 50%;
    background: radial-gradient(circle, #f2f2f4 0 16%, #c9ccd3 17% 18%, #e6e7ea 19%);
    box-shadow: 0 2px 5px rgb(0 0 0 / 0.3), inset 0 0 0 1px rgb(0 0 0 / 0.15);
  }

  .disc img {
    position: absolute;
    inset: 0;
  }

  /* The clear ring at the middle, then the label. */
  .disc .hole {
    position: absolute;
    inset: 0;
    border-radius: 50%;
    background: radial-gradient(circle, transparent 0 7%, #d8dadf 7.5% 15%, rgb(255 255 255 / 0.55) 15.5% 17%, transparent 17.5%);
    -webkit-mask: radial-gradient(circle, transparent 0 7%, #000 7.5%);
    mask: radial-gradient(circle, transparent 0 7%, #000 7.5%);
  }

  .disc .shine {
    position: absolute;
    inset: 0;
    border-radius: 50%;
    background: conic-gradient(from 20deg, rgb(255 255 255 / 0.28), transparent 12%, rgb(140 200 255 / 0.18) 22%, transparent 34%, rgb(255 255 255 / 0.25) 52%, transparent 64%, rgb(255 180 220 / 0.16) 76%, transparent 88%);
  }

  .disc.plain {
    display: grid;
    place-items: center;
    background: conic-gradient(from 0deg, #dfe2e8, #f7f7f9, #c8cdd6, #f2f2f5, #d6dae2, #dfe2e8);
  }

  .d-title {
    width: 70%;
    margin-top: -28%;
    font-size: clamp(0.42rem, 1.3vw, 0.55rem);
    -webkit-line-clamp: 2;
    line-clamp: 2;
  }

  .quiet .disc {
    width: 58%;
  }

  /* ---------- VHS box sets ---------- */

  .boxset {
    aspect-ratio: 0.8;
  }

  .sleeve {
    position: relative;
    flex: 1;
    overflow: hidden;
    border-radius: 2px 3px 3px 2px;
    background: #1b1a1f;
    box-shadow: inset 5px 0 0 rgb(0 0 0 / 0.35), 0 3px 8px rgb(0 0 0 / 0.3);
  }

  .band {
    position: absolute;
    left: 0;
    right: 0;
    top: 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.2rem;
    height: 13%;
    padding: 0 7%;
    background: linear-gradient(180deg, #232228, #0e0d11);
    color: #f2f0ea;
  }

  .band b {
    padding: 0 0.18rem;
    border: 1px solid currentColor;
    border-radius: 2px;
    font-family: 'Arial Black', Impact, sans-serif;
    font-size: clamp(0.45rem, 1.6vw, 0.58rem);
    font-style: italic;
    line-height: 1.2;
  }

  .band em {
    font-size: clamp(0.42rem, 1.4vw, 0.55rem);
    font-style: normal;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  .gloss {
    position: absolute;
    inset: 0;
    background: linear-gradient(115deg, rgb(255 255 255 / 0.32) 0 14%, transparent 30% 62%, rgb(255 255 255 / 0.12) 70%, transparent 82%);
  }

  .tops {
    display: flex;
    gap: 6%;
    height: 9%;
    padding: 0 9%;
  }

  .tops i {
    flex: 1;
    border-radius: 2px 2px 0 0;
    background: linear-gradient(180deg, #2b2a30, #121116);
    box-shadow: inset 0 3px 0 rgb(255 255 255 / 0.85);
  }

  .tape {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 8%;
    padding: 12% 9%;
    border-radius: 4px;
    background: linear-gradient(160deg, #2e2d33, #141318 70%);
    box-shadow: 0 3px 8px rgb(0 0 0 / 0.3);
  }

  .paper {
    flex: 1;
    display: grid;
    place-items: center;
    padding: 6% 8%;
    border-radius: 2px;
    background: repeating-linear-gradient(180deg, transparent 0 0.7rem, rgb(80 120 200 / 0.25) 0.7rem calc(0.7rem + 1px)), #fbf8ef;
  }

  .paper .hand {
    font-size: clamp(0.6rem, 2.4vw, 0.78rem);
    transform: rotate(-4deg);
    -webkit-line-clamp: 4;
    line-clamp: 4;
  }

  .window {
    display: flex;
    justify-content: space-around;
    align-items: center;
    height: 22%;
    border-radius: 3px;
    background: rgb(60 55 70 / 0.8);
    box-shadow: inset 0 1px 3px rgb(0 0 0 / 0.6);
  }

  .window i {
    height: 70%;
    aspect-ratio: 1;
    border-radius: 50%;
    background: radial-gradient(circle, #ddd 0 22%, #3a2a20 24% 100%);
  }

  /* ---------- Game cartridge ---------- */
  .cartridge {
    aspect-ratio: 0.9;
  }

  .cart {
    position: relative;
    flex: 1;
    display: flex;
    flex-direction: column;
    padding: 0 9% 12%;
    border-radius: 6px 6px 3px 3px;
    background: linear-gradient(180deg, #b9b6b2, #8f8b86);
    box-shadow: inset 0 2px 0 rgb(255 255 255 / 0.5), 0 3px 8px rgb(0 0 0 / 0.3);
  }

  .ridges {
    height: 16%;
    margin: 0 -2%;
    background: repeating-linear-gradient(180deg, transparent 0 3px, rgb(0 0 0 / 0.18) 3px 4px);
  }

  .label {
    flex: 1;
    overflow: hidden;
    border-radius: 3px;
    background: var(--c);
    box-shadow: inset 0 0 0 2px rgb(0 0 0 / 0.15);
  }

  .label .l-title,
  .b-label .l-title,
  .rsleeve .l-title {
    display: -webkit-box;
    margin: 12% 10%;
    color: #fbf6ee;
    font-size: clamp(0.62rem, 2.2vw, 0.8rem);
  }

  .notch {
    position: absolute;
    left: 30%;
    right: 30%;
    bottom: 0;
    height: 7%;
    border-radius: 3px 3px 0 0;
    background: rgb(0 0 0 / 0.25);
  }

  /* ---------- Cassette (podcasts and audiobooks) ---------- */
  .cassette {
    aspect-ratio: 1.45;
    min-height: 0;
  }

  .cass {
    position: relative;
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 6%;
    min-height: 0;
    padding: 7% 7% 0;
    border-radius: 5px;
    background: linear-gradient(160deg, #3a3940, #1a191e 75%);
    box-shadow: 0 3px 8px rgb(0 0 0 / 0.3);
  }

  .c-label {
    display: flex;
    align-items: center;
    gap: 5%;
    height: 42%;
    padding: 3%;
    border-radius: 2px;
    background: linear-gradient(180deg, #fbf8ef 0 70%, var(--c) 70%);
  }

  .c-art {
    width: auto;
    height: 100%;
    aspect-ratio: 1;
    border-radius: 1px;
  }

  .c-title {
    flex: 1;
    font-size: clamp(0.52rem, 1.9vw, 0.7rem);
    text-align: left;
    -webkit-line-clamp: 2;
    line-clamp: 2;
  }

  .cass .window {
    height: 24%;
    margin: 0 12%;
  }

  .c-foot {
    margin: auto 16% 0;
    height: 12%;
    border-radius: 3px 3px 0 0;
    background: rgb(255 255 255 / 0.08);
  }

  /* ---------- Record ---------- */
  .record {
    aspect-ratio: 1.12;
  }

  .rsleeve {
    position: relative;
    width: 89%;
    aspect-ratio: 1;
    overflow: hidden;
    border-radius: 2px;
    background: var(--c);
    box-shadow: 0 3px 8px rgb(0 0 0 / 0.3);
  }

  .vinyl {
    position: absolute;
    right: 0;
    bottom: 5%;
    width: 80%;
    aspect-ratio: 1;
    border-radius: 50%;
    background: radial-gradient(circle, #d94f3b 0 13%, #111 14% 15%, #1c1c1c 16%, #2a2a2a 30%, #151515 31%, #262626 60%, #111 100%);
  }

  .record .rsleeve {
    margin-top: auto;
  }

  /* ---------- Magazine and clippings (articles) ---------- */
  .magazine {
    aspect-ratio: 0.76;
  }

  .mag {
    position: relative;
    flex: 1;
    overflow: hidden;
    border-radius: 1px;
    background: #fbf8ef;
    box-shadow: 0 3px 7px rgb(0 0 0 / 0.25);
  }

  .masthead {
    position: absolute;
    left: 0;
    right: 0;
    top: 0;
    padding: 4% 6%;
    background: linear-gradient(180deg, rgb(0 0 0 / 0.55), transparent);
    color: #fff;
    font-family: Georgia, serif;
    font-size: clamp(0.55rem, 2vw, 0.75rem);
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .clip {
    display: flex;
    flex-direction: column;
    gap: 6%;
    height: 100%;
    padding: 10% 9%;
    background: #f3ecdc;
    clip-path: polygon(0 2%, 8% 0, 22% 2%, 40% 0, 58% 1%, 76% 0, 92% 2%, 100% 0, 98% 30%, 100% 62%, 98% 100%, 80% 98%, 60% 100%, 38% 98%, 18% 100%, 0 98%, 2% 60%, 0 30%);
  }

  .clip-title {
    color: #1d1a16;
    font-family: Georgia, serif;
    font-size: clamp(0.62rem, 2.2vw, 0.8rem);
    font-weight: 700;
    line-height: 1.1;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    overflow: hidden;
  }

  .cols {
    flex: 1;
    display: flex;
    gap: 8%;
  }

  .cols i {
    flex: 1;
    background: repeating-linear-gradient(180deg, rgb(40 30 20 / 0.35) 0 1px, transparent 1px 5px);
  }

  /* ---------- Stapled zine (fan fiction) ---------- */
  .zine {
    aspect-ratio: 0.72;
  }

  .under {
    position: absolute;
    inset: 4% -3% -2% 4%;
    background: #e9e2d2;
    transform: rotate(3deg);
    box-shadow: 0 2px 4px rgb(0 0 0 / 0.2);
  }

  .zpage {
    position: relative;
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 6%;
    padding: 16% 10% 10%;
    background: #fdfbf6;
    box-shadow: 0 2px 6px rgb(0 0 0 / 0.25);
  }

  .staple {
    position: absolute;
    top: 6%;
    width: 16%;
    height: 2px;
    background: linear-gradient(90deg, #8d8d8d, #e0e0e0, #8d8d8d);
  }

  .s1 { left: 14%; }
  .s2 { right: 14%; }

  .photocopy {
    height: 50%;
    filter: grayscale(1) contrast(1.4) brightness(1.05);
    mix-blend-mode: multiply;
  }

  .z-title {
    font-size: clamp(0.6rem, 2.3vw, 0.78rem);
    transform: rotate(-3deg);
    -webkit-line-clamp: 4;
    line-clamp: 4;
  }

  /* ---------- Ring binder (courses) ---------- */
  .binder {
    aspect-ratio: 0.82;
  }

  .bind {
    position: relative;
    flex: 1;
    display: flex;
    padding: 12% 10% 12% 20%;
    border-radius: 3px 6px 6px 3px;
    background: linear-gradient(90deg, color-mix(in srgb, var(--c) 70%, #000) 0 12%, var(--c) 12%);
    box-shadow: 0 3px 8px rgb(0 0 0 / 0.3);
  }

  .rings {
    position: absolute;
    left: 4%;
    top: 14%;
    bottom: 14%;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }

  .rings i {
    width: 0.55rem;
    height: 0.55rem;
    border: 2px solid #d9d4cc;
    border-radius: 50%;
    border-right-color: transparent;
  }

  .b-label {
    flex: 1;
    overflow: hidden;
    border-radius: 2px;
    background: #fbf8ef;
    box-shadow: inset 0 0 0 1px rgb(0 0 0 / 0.1);
  }

  .b-label .l-title {
    color: #2a2420;
  }

  /* ---------- Floppy disk (everything else) ---------- */
  .floppy {
    aspect-ratio: 1;
  }

  .floppy > .floppy,
  .floppy {
    position: relative;
  }

  .shutter {
    display: flex;
    justify-content: center;
    height: 30%;
    margin: 0 22% 0;
    border-radius: 0 0 2px 2px;
    background: linear-gradient(180deg, #d5d8dd, #a9adb5);
  }

  .shutter i {
    width: 22%;
    margin: 14% 0;
    background: #2a2930;
  }

  .f-label {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 6%;
    margin: 8% 10% 8%;
    padding: 5%;
    overflow: hidden;
    border-radius: 2px;
    padding-top: calc(5% + 0.3rem);
    background: linear-gradient(180deg, var(--c) 0 0.3rem, #fbf8ef 0.3rem);
  }

  .f-label img {
    width: 38%;
    height: auto;
    aspect-ratio: 1;
  }

  .f-title {
    flex: 1;
    font-size: clamp(0.55rem, 2vw, 0.72rem);
    -webkit-line-clamp: 3;
    line-clamp: 3;
  }

  .obj.floppy {
    padding: 0;
    border-radius: 3px;
    background: linear-gradient(160deg, color-mix(in srgb, var(--c) 55%, #222), #1a191e);
    box-shadow: 0 3px 8px rgb(0 0 0 / 0.3);
  }
</style>
