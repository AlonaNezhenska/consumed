<script lang="ts">
  import {
    DECOR, GROUP_LABELS, THEMES, decorById, unlockState, type DecorGroup, type Progress, type ThemeId,
  } from './catalog';
  import DecorPiece from './DecorPiece.svelte';
  import type { DecorState, Placed } from './store';

  /**
   * The decorating ribbon: a slim toolbar across the top of the shelves, like
   * the ribbon in a word processor. Tabs on the first line, the pieces in one
   * strip below. Selecting a piece adds a "Piece" tab for its colour, words and photo;
   * moving, resizing and turning happen on the piece itself.
   */
  interface Props {
    decor: DecorState;
    progress: Progress;
    /** Name of the shelf new pieces go to. */
    targetLabel: string;
    targetTheme: ThemeId | undefined;
    selected: Placed | null;
    message: string;
    onadd: (kind: string) => void;
    ondrop: (kind: string, shelf: string, x: number, y: number, row: number) => void;
    onpatch: (patch: Partial<Placed>) => void;
    onphoto: (file: File) => void;
    ontheme: (id: ThemeId, scope: 'all' | 'shelf') => void;
    onthemeset: (id: ThemeId) => void;
    onlayout: (name: string) => void;
    onsaveas: (name: string) => void;
    ondeletelayout: (name: string) => void;
    onmotion: (on: boolean) => void;
    ondone: () => void;
  }
  let {
    decor, progress, targetLabel, targetTheme, selected, message,
    onadd, ondrop, onpatch, onphoto, ontheme, onthemeset,
    onlayout, onsaveas, ondeletelayout, onmotion, ondone,
  }: Props = $props();

  type Tab = DecorGroup | 'themes' | 'layouts' | 'piece';
  const TABS: { id: Tab; label: string }[] = [
    { id: 'cozy', label: GROUP_LABELS.cozy },
    { id: 'collectibles', label: GROUP_LABELS.collectibles },
    { id: 'personal', label: GROUP_LABELS.personal },
    { id: 'accessories', label: GROUP_LABELS.accessories },
    { id: 'themes', label: 'Themes' },
    { id: 'layouts', label: 'Layouts' },
  ];
  let tab = $state<Tab>('cozy');
  let newName = $state('');

  const selDef = $derived(selected ? decorById(selected.kind) : undefined);
  /** Only pieces with a colour, words or a photo have anything to set. */
  const pieceTab = $derived(!!selDef && (!!selDef.colors || selDef.text !== undefined || !!selDef.photo));
  const activeTheme = $derived(decor.layouts[decor.active]?.theme);

  $effect(() => {
    if (tab === 'piece' && !pieceTab) tab = 'cozy';
  });

  // Drag a tile onto any board; a plain tap adds it to the chosen shelf.
  let ghost = $state<{ kind: string; x: number; y: number } | null>(null);
  let start: { kind: string; id: number; x: number; y: number } | null = null;
  let suppressClick = false;

  function tileDown(e: PointerEvent, kind: string) {
    if (e.button !== 0) return;
    start = { kind, id: e.pointerId, x: e.clientX, y: e.clientY };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function tileMove(e: PointerEvent) {
    if (!start || start.id !== e.pointerId) return;
    if (!ghost && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 8) return;
    ghost = { kind: start.kind, x: e.clientX, y: e.clientY };
  }
  function tileUp(e: PointerEvent) {
    if (!start || start.id !== e.pointerId) return;
    const kind = start.kind;
    start = null;
    if (!ghost) return; // a tap: handled by click
    ghost = null;
    suppressClick = true;
    const row = document
      .elementsFromPoint(e.clientX, e.clientY)
      .map((el) => (el as HTMLElement).closest<HTMLElement>('.shelf-row'))
      .find(Boolean);
    if (row?.dataset.shelf) {
      const r = row.getBoundingClientRect();
      ondrop(kind, row.dataset.shelf, ((e.clientX - r.left) / r.width) * 100, ((e.clientY - r.top) / r.height) * 100, Number(row.dataset.row) || 0);
    }
  }
  function tileClick(kind: string) {
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    onadd(kind);
  }

  let fileInput = $state<HTMLInputElement>();
</script>

<section class="ribbon" aria-label="Decorate your shelves">
  <div class="top">
    <div class="tabs" role="tablist" aria-label="Decorating">
      {#each TABS as t (t.id)}
        <button type="button" role="tab" class="tab" aria-selected={tab === t.id} onclick={() => (tab = t.id)}>{t.label}</button>
      {/each}
      {#if pieceTab && selDef}
        <button type="button" role="tab" class="tab contextual" aria-selected={tab === 'piece'} onclick={() => (tab = 'piece')}>
          {selDef.name}
        </button>
      {/if}
    </div>
    <button type="button" class="done" onclick={ondone}>Done</button>
  </div>

  <div class="strip" role="tabpanel">
    {#if tab === 'piece' && selected && selDef}
      <div class="group">
        {#if selDef.colors}
          <span class="label">Colour</span>
          <span class="swatches" role="radiogroup" aria-label="Colour">
            {#each selDef.colors as c (c)}
              <button
                type="button"
                class="sw"
                role="radio"
                aria-checked={selected.color === c}
                aria-label={`Colour ${c}`}
                style:background={c}
                onclick={() => onpatch({ color: c })}
              ></button>
            {/each}
            <label class="sw sw-any">
              <span class="visually-hidden">Any colour</span>
              <input type="color" value={selected.color ?? '#ffffff'} oninput={(e) => onpatch({ color: e.currentTarget.value })} />
            </label>
          </span>
        {/if}
        {#if selDef.text !== undefined}
          <label class="words">
            <span class="label">Words</span>
            <input type="text" maxlength="60" value={selected.text ?? ''} oninput={(e) => onpatch({ text: e.currentTarget.value })} />
          </label>
        {/if}
        {#if selDef.photo}
          <button type="button" class="mini" onclick={() => fileInput?.click()}>{selected.photo ? 'Change photo…' : 'Add photo…'}</button>
          <input
            bind:this={fileInput}
            class="visually-hidden"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            tabindex="-1"
            onchange={(e) => {
              const f = e.currentTarget.files?.[0];
              if (f) onphoto(f);
              e.currentTarget.value = '';
            }}
          />
        {/if}
      </div>
    {:else if tab === 'themes'}
      <ul class="row-list">
        {#each THEMES as th (th.id)}
          <li class="theme" class:on={activeTheme === th.id || targetTheme === th.id}>
            <span class="swatch-room" style:--wall={th.wall} style:--wood={th.wood} aria-hidden="true"></span>
            <span class="theme-name">{th.name}</span>
            <span class="theme-actions">
              <button type="button" class="mini" onclick={() => ontheme(th.id, 'all')}>All shelves</button>
              <button type="button" class="mini" onclick={() => ontheme(th.id, 'shelf')}>This shelf</button>
              <button type="button" class="mini" onclick={() => onthemeset(th.id)}>Add its pieces</button>
            </span>
          </li>
        {/each}
      </ul>
    {:else if tab === 'layouts'}
      <div class="group">
        {#each Object.keys(decor.layouts) as name (name)}
          <span class="layout">
            <button type="button" class="mini" aria-pressed={decor.active === name} onclick={() => onlayout(name)}>{name}</button>
            {#if Object.keys(decor.layouts).length > 1}
              <button type="button" class="mini danger" aria-label={`Delete layout ${name}`} onclick={() => ondeletelayout(name)}>✕</button>
            {/if}
          </span>
        {/each}
        <form
          class="save-as"
          onsubmit={(e) => {
            e.preventDefault();
            if (newName.trim()) onsaveas(newName);
            newName = '';
          }}
        >
          <label class="visually-hidden" for="layout-name">Save these shelves as</label>
          <input id="layout-name" type="text" maxlength="40" bind:value={newName} placeholder="Save as… (Christmas)" />
          <button type="submit" class="mini">Save</button>
        </form>
        <label class="check">
          <input type="checkbox" checked={decor.motion} onchange={(e) => onmotion(e.currentTarget.checked)} />
          Moving details
        </label>
      </div>
    {:else}
      <ul class="tiles">
        {#each DECOR.filter((d) => d.group === tab) as d (d.id)}
          {@const u = unlockState(d, progress)}
          <li>
            <button
              type="button"
              class="tile"
              disabled={!u.open}
              title={u.open ? `Add ${d.name}` : u.hint}
              aria-label={u.open ? `Add ${d.name}` : `${d.name} (locked). ${u.hint}`}
              onpointerdown={(e) => u.open && tileDown(e, d.id)}
              onpointermove={tileMove}
              onpointerup={tileUp}
              onpointercancel={() => { start = null; ghost = null; }}
              onclick={() => u.open && tileClick(d.id)}
            >
              <span class="tile-art" class:wide-art={d.wide}><DecorPiece piece={{ kind: d.id }} /></span>
              <span class="tile-name">{d.name}</span>
              {#if !u.open}<span class="lock" aria-hidden="true">🔒</span>{/if}
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  </div>

  <p class="status" role="status">
    {#if message}{message}{:else}Adding to <strong>{targetLabel}</strong> · tap a piece to add it, or drag it onto any shelf.{/if}
  </p>
</section>

{#if ghost}
  <div class="ghost" aria-hidden="true" style:left={`${ghost.x}px`} style:top={`${ghost.y}px`}>
    <DecorPiece piece={{ kind: ghost.kind }} />
  </div>
{/if}

<style>
  .ribbon {
    position: sticky;
    top: calc(var(--header-h, 3.5rem) + 0.25rem);
    z-index: 30;
    margin: 0 0 var(--space-4);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: color-mix(in srgb, var(--surface) 94%, transparent);
    backdrop-filter: blur(8px);
    box-shadow: 0 6px 18px rgb(0 0 0 / 0.12);
  }

  .top {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: 0 var(--space-2) 0 var(--space-1);
    border-bottom: 1px solid var(--border);
  }

  .tabs {
    display: flex;
    flex: 1;
    min-width: 0;
    overflow-x: auto;
    scrollbar-width: none;
  }

  .tab {
    flex: none;
    min-height: 2.6rem;
    padding: 0 var(--space-3);
    border: 0;
    border-bottom: 2px solid transparent;
    background: none;
    color: var(--text-muted);
    font: inherit;
    font-size: var(--text-sm);
    font-weight: 600;
    cursor: pointer;
  }

  .tab[aria-selected='true'] {
    border-bottom-color: var(--accent);
    color: var(--text);
  }

  /* Like a word processor's picture tab: only there while something is selected. */
  .tab.contextual {
    color: #2563eb;
  }

  .tab.contextual[aria-selected='true'] {
    border-bottom-color: #2563eb;
  }

  .done {
    flex: none;
    min-height: 2.1rem;
    padding: 0 var(--space-4);
    border: 0;
    border-radius: var(--radius-pill);
    background: var(--accent);
    color: var(--on-accent, #fff);
    font: inherit;
    font-size: var(--text-sm);
    font-weight: 700;
    cursor: pointer;
  }

  .strip {
    overflow-x: auto;
    overscroll-behavior-x: contain;
    padding: var(--space-2);
    scrollbar-width: thin;
  }

  .tiles,
  .row-list {
    display: flex;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .tile {
    position: relative;
    width: 4.6rem;
    height: 4.6rem;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.2rem;
    padding: 0.25rem;
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    background: none;
    color: var(--text);
    font: inherit;
    cursor: grab;
    touch-action: none;
  }

  .tile:hover,
  .tile:focus-visible {
    border-color: var(--border);
    background: var(--surface-2);
  }

  .tile:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  .tile-art {
    display: grid;
    place-items: center;
    height: 2rem;
    font-size: 1.6rem;
  }

  .tile-art.wide-art {
    width: 100%;
  }

  .tile-name {
    max-width: 100%;
    overflow: hidden;
    font-size: 0.66rem;
    line-height: 1.1;
    text-align: center;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .lock {
    position: absolute;
    top: 0.1rem;
    right: 0.2rem;
    font-size: 0.7rem;
  }

  .group {
    display: flex;
    flex-wrap: nowrap;
    align-items: center;
    gap: var(--space-2);
    min-height: 4.6rem;
    white-space: nowrap;
  }

  .label {
    color: var(--text-muted);
    font-size: var(--text-sm);
    margin-right: 0.25rem;
  }

  .mini {
    min-height: var(--target);
    padding: 0 var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-pill);
    background: var(--surface);
    color: var(--text);
    font: inherit;
    font-size: var(--text-sm);
    cursor: pointer;
  }

  .mini[aria-pressed='true'] {
    border-color: var(--accent);
    font-weight: 700;
  }

  .danger {
    color: var(--danger, #b3261e);
  }

  .layout {
    display: inline-flex;
    gap: 0.2rem;
  }

  .swatches {
    display: inline-flex;
    gap: 0.3rem;
  }

  .sw {
    position: relative;
    width: 1.9rem;
    height: 1.9rem;
    padding: 0;
    border: 2px solid var(--surface);
    border-radius: 50%;
    box-shadow: 0 0 0 1px var(--border);
    cursor: pointer;
  }

  .sw[aria-checked='true'] {
    box-shadow: 0 0 0 2px var(--text);
  }

  .sw-any {
    background: conic-gradient(red, yellow, lime, aqua, blue, magenta, red);
  }

  .sw-any input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    opacity: 0;
    cursor: pointer;
  }

  .words {
    display: inline-flex;
    align-items: center;
  }

  .words input,
  .save-as input {
    width: 11rem;
    min-height: var(--target);
    padding: 0 var(--space-2);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface);
    color: var(--text);
    font: inherit;
  }

  .save-as {
    display: inline-flex;
    gap: var(--space-1);
  }

  .check {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    font-size: var(--text-sm);
    cursor: pointer;
  }

  .theme {
    flex: none;
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    width: 12.5rem;
    padding: var(--space-2);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
  }

  .theme.on {
    border-color: var(--accent);
  }

  .swatch-room {
    height: 1.4rem;
    border-radius: 0.25rem;
    background: linear-gradient(to bottom, var(--wall) 65%, var(--wood) 65%);
    box-shadow: inset 0 0 0 1px rgb(0 0 0 / 0.12);
  }

  .theme-name {
    font-size: var(--text-sm);
    font-weight: 600;
  }

  .theme-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
  }

  .theme-actions .mini {
    min-height: 2rem;
    padding: 0 0.5rem;
    font-size: 0.72rem;
  }

  .status {
    margin: 0;
    padding: 0 var(--space-3) var(--space-2);
    color: var(--text-muted);
    font-size: 0.78rem;
  }

  .ghost {
    position: fixed;
    z-index: 60;
    width: 8rem;
    font-size: 2.4rem;
    transform: translate(-50%, -60%);
    pointer-events: none;
    opacity: 0.85;
  }
</style>
