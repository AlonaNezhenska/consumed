<script lang="ts">
  import ColorDots from './ColorDots.svelte';
  import type { Marks } from './TextBox.svelte';
  import {
    ALIGNS, FONTS, FONT_LABELS, FRAMES, FRAME_LABELS, HIGHLIGHTS, HIGHLIGHT_LABELS, NOTE_COLORS, PENS, PEN_LABELS, isHex, penHex,
    type Align, type Block, type Font, type Frame, type Pen,
  } from './page';

  /** What can be done with the selected text, photo or sticker, and nothing else. */
  interface Props {
    block: Block;
    /** Set while words are selected. */
    marks: Marks | null;
    onupdate: (change: (b: Block) => void, key?: string) => void;
    onlayer: (to: 'front' | 'back') => void;
    onduplicate: () => void;
    ondelete: () => void;
    oncrop: () => void;
    onread: () => void;
    /** Tilts a photo; it can go all the way round. */
    onturn: (by: number) => void;
    /** One photo over two facing pages. */
    onspread: () => void;
    /** Two pages are side by side, so spreading a photo over them is offered first. */
    facing: boolean;
    onselectall: () => void;
    ondone: () => void;
  }
  let { block, marks, onupdate, onlayer, onduplicate, ondelete, oncrop, onread, onturn, onspread, facing, onselectall, ondone }: Props = $props();

  let panel = $state<'colour' | 'note' | 'more' | null>(null);
  const show = (p: typeof panel) => (panel = panel === p ? null : p);
  const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
  const turn = (by: number) => block.kind === 'image' ? onturn(by) : onupdate((b) => (b.r = clamp(b.r + by, -45, 45)), 'turn');
  const widen = (by: number) => onupdate((b) => (b.w = clamp(b.w + by, 6, 120)), 'widen');
  const NAMES = { text: 'Text', image: 'Photo', sticker: 'Sticker' } as const;
  const align = $derived<Align>((block.kind === 'text' && block.align) || 'left');
  const nextAlign = $derived(ALIGNS[(ALIGNS.indexOf(align) + 1) % ALIGNS.length]!);
</script>

{#snippet turning()}
  <button type="button" onclick={() => turn(-5)}><span aria-hidden="true">↺</span><span class="visually-hidden">Rotate left</span></button>
  <button type="button" onclick={() => turn(5)}><span aria-hidden="true">↻</span><span class="visually-hidden">Rotate right</span></button>
{/snippet}
{#snippet sizing(less: string, more: string)}
  <button type="button" onclick={() => widen(-5)}><span aria-hidden="true">−</span><span class="visually-hidden">{less}</span></button>
  <button type="button" onclick={() => widen(5)}><span aria-hidden="true">＋</span><span class="visually-hidden">{more}</span></button>
{/snippet}

<div class="tools" role="group" aria-label={`${NAMES[block.kind]} options`}>
  {#if marks}
    <div class="controls" role="toolbar" aria-label="Selected words">
      {#each HIGHLIGHTS as h (h)}
        <button type="button" class={`dot nb-hl hl-${h}`} onclick={() => marks.apply({ hl: h })}><span class="visually-hidden">{HIGHLIGHT_LABELS[h]} highlight</span></button>
      {/each}
      <button type="button" onclick={() => marks.apply({ hl: null })}>Clear</button>
      <button type="button" class="quote" onclick={() => marks.apply({ q: !marks.quoted })}>{marks.quoted ? 'Unquote' : '“ Quote'}</button>
    </div>
  {:else}
    {#if panel === 'colour' && block.kind === 'text'}
      <ColorDots
        label="Text colour"
        colors={PENS.map((p) => ({ value: p, hex: penHex(p), label: PEN_LABELS[p] }))}
        value={block.pen}
        hex={isHex(block.pen) ? block.pen : penHex(block.pen)}
        anyLabel="Any text colour"
        onpick={(v) => onupdate((b) => b.kind === 'text' && (b.pen = v as Pen), 'colour')}
      />
    {:else if panel === 'note' && block.kind === 'text'}
      <div class="controls">
        <button type="button" aria-pressed={!block.note} onclick={() => onupdate((b) => b.kind === 'text' && delete b.note)}>No note</button>
        <ColorDots label="Note paper" colors={NOTE_COLORS.map((n) => ({ value: n.hex, ...n }))} value={block.note} hex="" onpick={(v) => onupdate((b) => b.kind === 'text' && (b.note = v))} />
      </div>
    {:else if panel === 'more'}
      <div class="controls" role="group" aria-label="More">
        {#if block.kind === 'image'}
          <button type="button" onclick={onread}>Read the text</button>
          {#if !facing}<button type="button" onclick={onspread}>Over two pages</button>{/if}
        {:else if block.kind === 'text'}
          {@render turning()}
          {@render sizing('Narrower', 'Wider')}
        {/if}
        <button type="button" onclick={() => onlayer('front')}>To front</button>
        <button type="button" onclick={() => onlayer('back')}>To back</button>
        <button type="button" onclick={onduplicate}>Duplicate</button>
        <button type="button" onclick={onselectall}>Select all</button>
        <button type="button" class="danger" onclick={ondelete}>Delete</button>
      </div>
    {/if}

    <div class="controls main">
      {#if block.kind === 'text'}
        <select aria-label="Font" value={block.font} onchange={(e) => { const f = e.currentTarget.value as Font; onupdate((b) => b.kind === 'text' && (b.font = f)); }}>
          {#each FONTS as f (f)}<option value={f}>{FONT_LABELS[f]}</option>{/each}
        </select>
        <button type="button" disabled={block.size <= 1} onclick={() => onupdate((b) => b.kind === 'text' && (b.size = clamp(b.size - 1, 1, 5)), 'size')}><span aria-hidden="true">A−</span><span class="visually-hidden">Smaller text</span></button>
        <button type="button" disabled={block.size >= 5} onclick={() => onupdate((b) => b.kind === 'text' && (b.size = clamp(b.size + 1, 1, 5)), 'size')}><span aria-hidden="true">A＋</span><span class="visually-hidden">Bigger text</span></button>
        <button type="button" aria-expanded={panel === 'colour'} onclick={() => show('colour')}>
          <span class="ink" style:background={penHex(block.pen)} aria-hidden="true"></span><span class="visually-hidden">Text colour</span>
        </button>
        <button type="button" onclick={() => onupdate((b) => b.kind === 'text' && (b.align = nextAlign === 'left' ? undefined : nextAlign))}>
          <span class={`lines ${align}`} aria-hidden="true"><i></i><i></i><i></i></span><span class="visually-hidden">Align {nextAlign}</span>
        </button>
        <button type="button" aria-expanded={panel === 'note'} onclick={() => show('note')}>Note</button>
      {:else if block.kind === 'image'}
        <button type="button" onclick={oncrop}>Crop</button>
        {#if facing}<button type="button" onclick={onspread}>Over two pages</button>{/if}
        {@render turning()}
        <select aria-label="Frame" value={block.frame} onchange={(e) => { const f = e.currentTarget.value as Frame; onupdate((b) => b.kind === 'image' && (b.frame = f)); }}>
          {#each FRAMES as f (f)}<option value={f}>{FRAME_LABELS[f]}</option>{/each}
        </select>
        {@render sizing('Smaller', 'Bigger')}
      {:else}
        {@render turning()}
        {@render sizing('Smaller', 'Bigger')}
      {/if}
      <button type="button" aria-expanded={panel === 'more'} onclick={() => show('more')}>More</button>
      <button type="button" class="primary" onclick={ondone}>Done</button>
    </div>
  {/if}
</div>

<style>
  .tools {
    display: grid;
    gap: var(--space-2);
  }

  .ink {
    width: 1.35rem;
    height: 1.35rem;
    border-radius: 50%;
    box-shadow: 0 0 0 1px var(--border);
  }

  .quote {
    font-family: Georgia, serif;
    font-style: italic;
  }

  .nb-hl {
    --sw: var(--hl);
  }

  .lines {
    display: grid;
    gap: 3px;
    width: 1.1rem;
  }

  .lines i {
    height: 2px;
    background: currentColor;
  }

  .lines i:nth-child(2) {
    width: 60%;
  }

  .lines.center i:nth-child(2) {
    justify-self: center;
  }

  .lines.right i:nth-child(2) {
    justify-self: end;
  }
</style>
