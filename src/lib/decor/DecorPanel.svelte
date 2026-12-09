<script lang="ts">
  import {
    DECOR, GROUP_LABELS, THEMES, decorById, unlockState, type DecorGroup, type Progress, type ThemeId,
  } from './catalog';
  import DecorPiece from './DecorPiece.svelte';
  import type { DecorState, Placed } from './store';

  interface Props {
    decor: DecorState;
    progress: Progress;
    /** Name of the shelf new pieces go to. */
    targetLabel: string;
    targetTheme: ThemeId | undefined;
    selected: Placed | null;
    message: string;
    onadd: (kind: string) => void;
    ondrop: (kind: string, shelf: string, x: number, y: number) => void;
    onpatch: (patch: Partial<Placed>) => void;
    onremove: () => void;
    onduplicate: () => void;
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
    onadd, ondrop, onpatch, onremove, onduplicate, onphoto, ontheme, onthemeset,
    onlayout, onsaveas, ondeletelayout, onmotion, ondone,
  }: Props = $props();

  type Tab = DecorGroup | 'themes' | 'layouts';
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
  const activeTheme = $derived(decor.layouts[decor.active]?.theme);

  // Drag a tile onto any shelf; a plain tap adds it to the chosen shelf.
  let ghost = $state<{ kind: string; x: number; y: number } | null>(null);
  let start: { kind: string; id: number; x: number; y: number } | null = null;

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
    const under = document.elementsFromPoint(e.clientX, e.clientY).find((el) => el instanceof HTMLElement && el.dataset.shelf);
    if (under instanceof HTMLElement) {
      const r = under.getBoundingClientRect();
      ondrop(kind, under.dataset.shelf!, ((e.clientX - r.left) / r.width) * 100, ((e.clientY - r.top) / r.height) * 100);
    }
    suppressClick = true;
  }
  let suppressClick = false;
  function tileClick(kind: string) {
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    onadd(kind);
  }

  let fileInput = $state<HTMLInputElement>();
</script>

<section class="panel" aria-label="Decorate your shelves">
  <header class="head">
    <div>
      <h2>Decorating</h2>
      <p class="target">Adding to <strong>{targetLabel}</strong>. Tap a shelf to choose another, or drag a piece onto it.</p>
    </div>
    <button type="button" class="done" onclick={ondone}>Done</button>
  </header>

  {#if message}<p class="msg" role="status">{message}</p>{/if}

  {#if selected && selDef}
    <div class="tools" role="group" aria-label={`Selected: ${selDef.name}`}>
      <span class="tool-name">{selDef.name}</span>
      <button type="button" class="tool" aria-label="Smaller" onclick={() => onpatch({ scale: selected.scale / 1.15 })}>−</button>
      <button type="button" class="tool" aria-label="Bigger" onclick={() => onpatch({ scale: selected.scale * 1.15 })}>+</button>
      <button type="button" class="tool" aria-label="Turn left" onclick={() => onpatch({ rot: selected.rot - 10 })}>↺</button>
      <button type="button" class="tool" aria-label="Turn right" onclick={() => onpatch({ rot: selected.rot + 10 })}>↻</button>
      <button
        type="button"
        class="tool wide-tool"
        onclick={() => onpatch({ layer: selected.layer === 'front' ? 'back' : 'front' })}
      >{selected.layer === 'front' ? 'Send behind' : 'Bring in front'}</button>
      {#if selDef.colors}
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
          <label class="sw sw-any" style:background={selected.color ?? '#fff'}>
            <span class="visually-hidden">Any colour</span>
            <input type="color" value={selected.color ?? '#ffffff'} oninput={(e) => onpatch({ color: e.currentTarget.value })} />
          </label>
        </span>
      {/if}
      {#if selDef.text !== undefined}
        <label class="words">
          <span class="visually-hidden">Words</span>
          <input type="text" maxlength="60" value={selected.text ?? ''} oninput={(e) => onpatch({ text: e.currentTarget.value })} />
        </label>
      {/if}
      {#if selDef.photo}
        <button type="button" class="tool wide-tool" onclick={() => fileInput?.click()}>Photo…</button>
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
      <button type="button" class="tool wide-tool" onclick={onduplicate}>Copy</button>
      <button type="button" class="tool wide-tool danger" onclick={onremove}>Remove</button>
    </div>
  {/if}

  <div class="tabs" role="tablist" aria-label="Decoration kinds">
    {#each TABS as t (t.id)}
      <button
        type="button"
        role="tab"
        class="tab"
        aria-selected={tab === t.id}
        onclick={() => (tab = t.id)}
      >{t.label}</button>
    {/each}
  </div>

  <div class="body" role="tabpanel">
    {#if tab === 'themes'}
      <p class="fine">Themes set the wood, the wall and the light. Mix pieces from any theme.</p>
      <ul class="themes">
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
      <label class="row-check">
        <input type="checkbox" checked={decor.motion} onchange={(e) => onmotion(e.currentTarget.checked)} />
        Moving details (twinkling lights, candles, swaying plants, dust in the light)
      </label>
      <p class="fine">Keep different looks, like a Christmas one, and switch between them.</p>
      <ul class="layouts">
        {#each Object.keys(decor.layouts) as name (name)}
          <li>
            <button type="button" class="mini" aria-pressed={decor.active === name} onclick={() => onlayout(name)}>{name}</button>
            {#if Object.keys(decor.layouts).length > 1}
              <button type="button" class="mini danger" aria-label={`Delete layout ${name}`} onclick={() => ondeletelayout(name)}>✕</button>
            {/if}
          </li>
        {/each}
      </ul>
      <form
        class="save-as"
        onsubmit={(e) => {
          e.preventDefault();
          if (newName.trim()) onsaveas(newName);
          newName = '';
        }}
      >
        <label for="layout-name">Save these shelves as</label>
        <input id="layout-name" type="text" maxlength="40" bind:value={newName} placeholder="Christmas shelves" />
        <button type="submit" class="mini">Save</button>
      </form>
    {:else}
      <ul class="grid">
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
</section>

{#if ghost}
  <div class="ghost" aria-hidden="true" style:left={`${ghost.x}px`} style:top={`${ghost.y}px`}>
    <DecorPiece piece={{ kind: ghost.kind }} />
  </div>
{/if}

<style>
  .panel {
    position: fixed;
    left: 50%;
    bottom: 0;
    z-index: 40;
    width: min(100%, 44rem);
    max-height: 52dvh;
    display: flex;
    flex-direction: column;
    transform: translateX(-50%);
    padding: var(--space-3) var(--space-4) calc(var(--space-3) + env(safe-area-inset-bottom));
    border: 1px solid var(--border);
    border-bottom: 0;
    border-radius: 1.2rem 1.2rem 0 0;
    background: var(--surface);
    color: var(--text);
    box-shadow: 0 -10px 30px rgb(0 0 0 / 0.18);
  }

  .head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--space-3);
  }

  h2 {
    margin: 0;
    font-size: var(--text-lg);
  }

  .target,
  .fine,
  .msg {
    margin: 0.15rem 0 0;
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .msg {
    color: var(--text);
  }

  .done {
    min-height: var(--target);
    padding: 0 var(--space-4);
    border: 0;
    border-radius: var(--radius-pill);
    background: var(--accent);
    color: var(--on-accent, #fff);
    font-weight: 700;
    cursor: pointer;
  }

  .tools {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1) var(--space-2);
    margin-top: var(--space-2);
    padding: var(--space-2);
    border-radius: var(--radius-md);
    background: var(--surface-2);
  }

  .tool-name {
    font-weight: 700;
    font-size: var(--text-sm);
    margin-right: var(--space-1);
  }

  .tool,
  .mini {
    min-width: var(--target);
    min-height: var(--target);
    padding: 0 var(--space-2);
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
    background-image: conic-gradient(red, yellow, lime, aqua, blue, magenta, red) !important;
  }

  .sw-any input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    opacity: 0;
    cursor: pointer;
  }

  .words input {
    width: 10rem;
    min-height: var(--target);
    padding: 0 var(--space-2);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface);
    color: var(--text);
    font: inherit;
  }

  .head,
  .tools,
  .tabs,
  .msg {
    flex: none;
  }

  .tabs {
    display: flex;
    gap: var(--space-1);
    margin-top: var(--space-2);
    overflow-x: auto;
    scrollbar-width: none;
  }

  .tab {
    flex: none;
    min-height: var(--target);
    padding: 0 var(--space-3);
    border: 0;
    border-bottom: 2px solid transparent;
    background: none;
    color: var(--text-muted);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }

  .tab[aria-selected='true'] {
    border-bottom-color: var(--accent);
    color: var(--text);
  }

  .body {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding-top: var(--space-2);
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(5.2rem, 1fr));
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .tile {
    position: relative;
    width: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.3rem;
    padding: var(--space-2) var(--space-1);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface-2);
    color: var(--text);
    font: inherit;
    cursor: grab;
    touch-action: none;
  }

  .tile:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .tile-art {
    display: grid;
    place-items: center;
    height: 2.4rem;
    font-size: 1.9rem;
  }

  .tile-art.wide-art {
    width: 100%;
  }

  .tile-name {
    font-size: 0.72rem;
    line-height: 1.15;
    text-align: center;
  }

  .lock {
    position: absolute;
    top: 0.2rem;
    right: 0.3rem;
    font-size: 0.8rem;
  }

  .themes,
  .layouts {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    margin: var(--space-2) 0 0;
    padding: 0;
    list-style: none;
  }

  .layouts {
    flex-direction: row;
    flex-wrap: wrap;
  }

  .layouts li {
    display: flex;
    gap: 0.2rem;
  }

  .theme {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-2);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
  }

  .theme.on {
    border-color: var(--accent);
  }

  .swatch-room {
    width: 2.6rem;
    height: 2rem;
    border-radius: 0.3rem;
    background: linear-gradient(to bottom, var(--wall) 70%, var(--wood) 70%);
    box-shadow: inset 0 0 0 1px rgb(0 0 0 / 0.12);
  }

  .theme-name {
    flex: 1 1 8rem;
    font-weight: 600;
  }

  .theme-actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
  }

  .row-check {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--target);
    cursor: pointer;
  }

  .save-as {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    margin-top: var(--space-3);
  }

  .save-as input {
    flex: 1 1 10rem;
    min-height: var(--target);
    padding: 0 var(--space-2);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface);
    color: var(--text);
    font: inherit;
  }

  .ghost {
    position: fixed;
    z-index: 60;
    font-size: 2.4rem;
    width: 8rem;
    transform: translate(-50%, -60%);
    pointer-events: none;
    opacity: 0.85;
  }
</style>
