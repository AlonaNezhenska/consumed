<script lang="ts">
  import { tick } from 'svelte';
  import CoverCropper from './CoverCropper.svelte';
  import { KIND_LABELS, kindOf, type Item } from './model';
  import { matchesQuery } from './library';
  import MediaObject from './MediaObject.svelte';
  import {
    addToGroup, combineGroups, removeFromGroup, renameGroup, reorderGroup, setGroupCover, setGroupCoverFrom, splitGroup, ungroup,
  } from './db';
  import { suggestName, type Group } from './groups';
  import { ImageError, prepareCover } from './image';

  /**
   * A group opened up: everything in it spread out, as in the reference,
   * flying out of the stack it came from. Here you rename it, give it a
   * cover, divide it, combine it with another group, add to it, or ungroup.
   */
  interface Props {
    group: Group;
    /** Every item, to show members and offer things to add. */
    items: Item[];
    /** Every group, to combine with. */
    groups: Group[];
    /** Where it opened from, so things fly out of the stack. */
    origin: DOMRect | null;
    onopen: (item: Item) => void;
    onclose: () => void;
    onchanged: () => void;
  }
  let { group, items, groups, origin, onopen, onclose, onchanged }: Props = $props();

  let dialog: HTMLDialogElement;
  let spread = $state<HTMLElement>();
  const byId = $derived(new Map(items.map((i) => [i.id, i])));
  const members = $derived(group.itemIds.map((id) => byId.get(id)).filter((i): i is Item => !!i && !i.deletedAt));
  // Searching inside the collection: what doesn't match steps aside.
  let find = $state('');
  const finding = $derived(find.trim() !== '');
  const matching = $derived(new Set(members.filter((m) => matchesQuery(m, find)).map((m) => m.id)));
  const coverItem = $derived(group.coverFrom ? byId.get(group.coverFrom) : members[0]);
  /** The picture the cover shows now, to crop: your own one, or the chosen item's. */
  const coverPicture = $derived(group.cover ?? coverItem?.cover ?? null);
  let cropping = $state(false);

  let editing = $state(false);
  let picked = $state<string[]>([]);
  let renaming = $state(false);
  let message = $state('');
  let busy = $state(false);
  let splitName = $state('');
  let adding = $state(false);
  let addQuery = $state('');
  let combineWith = $state('');

  const others = $derived(groups.filter((g) => g.id !== group.id && !g.deletedAt));
  const addable = $derived.by(() => {
    const q = addQuery.trim().toLowerCase();
    if (!q) return [];
    return items.filter((i) => !i.deletedAt && !group.itemIds.includes(i.id) && i.title.toLowerCase().includes(q)).slice(0, 8);
  });

  let ownCoverUrl = $state<string | null>(null);
  $effect(() => {
    if (!group.cover) {
      ownCoverUrl = null;
      return;
    }
    const u = URL.createObjectURL(group.cover);
    ownCoverUrl = u;
    return () => URL.revokeObjectURL(u);
  });

  export async function show() {
    dialog.showModal();
    await tick();
    flyOut();
  }

  /** Each thing starts on the stack and travels to its place, a moment after the one before. */
  function flyOut() {
    if (!origin || !spread || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ox = origin.left + origin.width / 2;
    const oy = origin.top + origin.height / 2;
    spread.querySelectorAll<HTMLElement>('.member').forEach((el, i) => {
      const r = el.getBoundingClientRect();
      el.animate(
        [
          { transform: `translate(${ox - (r.left + r.width / 2)}px, ${oy - (r.top + r.height / 2)}px) scale(0.35) rotate(${(i % 3) - 1}deg)`, opacity: 0.2 },
          { transform: 'none', opacity: 1 },
        ],
        { duration: 520, delay: Math.min(i, 12) * 45, easing: 'cubic-bezier(.2,.9,.25,1.05)', fill: 'backwards' },
      );
    });
  }

  function close() {
    dialog.close();
  }

  async function run(fn: () => Promise<unknown>, done: string, after?: () => void) {
    busy = true;
    message = '';
    try {
      await fn();
      message = done;
      picked = [];
      after?.();
      onchanged();
    } catch (e) {
      message = e instanceof ImageError || e instanceof Error ? e.message : "Couldn't change that. Try again.";
    } finally {
      busy = false;
    }
  }

  const togglePick = (id: string) => (picked = picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]);
  const pickedTitles = $derived(picked.map((id) => byId.get(id)?.title ?? ''));

  function moveTo(id: string, to: number) {
    const ids = group.itemIds.filter((x) => byId.has(x));
    const from = ids.indexOf(id);
    to = Math.max(0, Math.min(ids.length - 1, to));
    if (from < 0 || from === to) return;
    ids.splice(to, 0, ...ids.splice(from, 1));
    const rest = group.itemIds.filter((x) => !byId.has(x));
    void run(() => reorderGroup(group.id, [...ids, ...rest]), `Moved to place ${to + 1} of ${ids.length}.`);
  }

  // --- Drag to reorder (while editing). Mouse: just drag. Touch: hold, then drag, so the list still scrolls. ---
  let drag = $state<{ id: string; pointer: number; sx: number; sy: number; dx: number; dy: number; live: boolean } | null>(null);
  let dropAt = $state<number | null>(null);
  let holdTimer: ReturnType<typeof setTimeout> | null = null;
  let justDragged = false;

  function dragDown(e: PointerEvent, id: string) {
    if (!editing || e.button !== 0 || (e.target as HTMLElement).closest('input, .m-tools')) return;
    drag = { id, pointer: e.pointerId, sx: e.clientX, sy: e.clientY, dx: 0, dy: 0, live: false };
    const el = e.currentTarget as HTMLElement;
    if (e.pointerType === 'touch') {
      holdTimer = setTimeout(() => {
        if (!drag) return;
        drag.live = true;
        el.setPointerCapture(e.pointerId);
        navigator.vibrate?.(10);
      }, 250);
    } else {
      el.setPointerCapture(e.pointerId);
    }
  }

  function dragMove(e: PointerEvent) {
    if (!drag || drag.pointer !== e.pointerId) return;
    drag.dx = e.clientX - drag.sx;
    drag.dy = e.clientY - drag.sy;
    if (!drag.live) {
      if (Math.hypot(drag.dx, drag.dy) < 6) return;
      // A touch that moves before the hold is a scroll, not a drag.
      if (e.pointerType === 'touch') return dragCancel();
      drag.live = true;
    }
    dropAt = slotAt(e.clientX, e.clientY);
  }

  /** Which place the pointer is over: before the card it's on, or after it past that card's middle. */
  function slotAt(x: number, y: number): number | null {
    const cards = [...(spread?.querySelectorAll<HTMLElement>(':scope > .member') ?? [])];
    let best: { i: number; d: number } | null = null;
    cards.forEach((c, i) => {
      if (c.dataset.id === drag?.id) return;
      const r = c.getBoundingClientRect();
      const d = Math.hypot(x - (r.left + r.width / 2), y - (r.top + r.height / 2));
      if (!best || d < best.d) best = { i: x > r.left + r.width / 2 ? i + 1 : i, d };
    });
    return best ? (best as { i: number }).i : null;
  }

  function dragUp(e: PointerEvent) {
    if (!drag || drag.pointer !== e.pointerId) return;
    const d = drag;
    const at = dropAt;
    dragCancel();
    if (!d.live || at === null) return;
    justDragged = true;
    setTimeout(() => (justDragged = false), 0);
    const from = members.findIndex((m) => m.id === d.id);
    moveTo(d.id, at > from ? at - 1 : at);
  }

  function dragCancel() {
    if (holdTimer) clearTimeout(holdTimer);
    holdTimer = null;
    drag = null;
    dropAt = null;
  }

  // While a touch drag is live, the page mustn't scroll underneath it.
  $effect(() => {
    const stop = (ev: TouchEvent) => {
      if (drag?.live) ev.preventDefault();
    };
    window.addEventListener('touchmove', stop, { passive: false });
    return () => window.removeEventListener('touchmove', stop);
  });

  function moveKey(e: KeyboardEvent, id: string, i: number) {
    if (!editing || !(e.ctrlKey || e.metaKey) || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    e.preventDefault();
    moveTo(id, i + (e.key === 'ArrowLeft' ? -1 : 1));
  }

  let fileInput = $state<HTMLInputElement>();
  async function onCoverFile() {
    const file = fileInput?.files?.[0];
    if (fileInput) fileInput.value = '';
    if (!file) return;
    await run(async () => setGroupCover(group.id, await prepareCover(file)), 'Cover changed.');
  }

  function onKeydown(e: KeyboardEvent) {
    if (e.key === 'Escape' && (renaming || adding)) {
      e.preventDefault();
      renaming = false;
      adding = false;
    }
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
  bind:this={dialog}
  class="group-view"
  aria-label={group.name}
  onclose={onclose}
  onclick={(e) => { if (e.target === dialog) close(); }}
  onkeydown={onKeydown}
>
  <div class="surface">
    <header class="gv-head">
      {#if coverPicture}
        <!-- Double-click (or double-tap) the cover to crop it; Enter does the same from the keyboard. -->
        <button
          type="button"
          class="gv-cover crop-me"
          title="Double-click to crop"
          aria-label={`Crop the cover of ${group.name}`}
          ondblclick={() => (cropping = true)}
          onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); cropping = true; } }}
        >
          <MediaObject of={coverItem} type={coverItem?.type ?? 'other'} title={group.name} cover={ownCoverUrl ? undefined : coverItem?.cover} src={ownCoverUrl ?? undefined} seed={group.id} />
        </button>
      {:else}
        <div class="gv-cover" aria-hidden="true">
          {#if coverItem || ownCoverUrl}
            <MediaObject of={coverItem} type={coverItem?.type ?? 'other'} title={group.name} cover={ownCoverUrl ? undefined : coverItem?.cover} src={ownCoverUrl ?? undefined} seed={group.id} />
          {/if}
        </div>
      {/if}
      {#if cropping && coverPicture}
        <CoverCropper
          image={coverPicture}
          ratio={coverItem?.type === 'series' || coverItem?.type === 'movie' ? 0.72 : 2 / 3.05}
          title={`Crop the cover of ${group.name}`}
          oncancel={() => (cropping = false)}
          onsave={async (b) => { await run(async () => setGroupCover(group.id, await prepareCover(b)), 'Cover cropped.'); cropping = false; }}
        />
      {/if}
      <div class="gv-name">
        {#if renaming}
          <form onsubmit={(e) => { e.preventDefault(); const v = String(new FormData(e.currentTarget).get('name') ?? ''); void run(() => renameGroup(group.id, v), 'Renamed.', () => (renaming = false)); }}>
            <label class="visually-hidden" for="gv-name">Collection name</label>
            <input id="gv-name" name="name" value={group.name} maxlength="120" />
            <button type="submit" class="soft">Save</button>
          </form>
        {:else}
          <h2 id="gv-title">{group.name}</h2>
        {/if}
        <p class="gv-count">{members.length} {members.length === 1 ? 'thing' : 'things'} · {[...new Set(members.map((m) => KIND_LABELS[kindOf(m)].toLowerCase()))].join(', ')}</p>
      </div>
      <div class="gv-tools">
        <button type="button" class="soft" aria-pressed={editing} onclick={() => { editing = !editing; picked = []; }}>{editing ? 'Done' : 'Edit collection'}</button>
        <button type="button" class="close" aria-label="Close" onclick={close}>✕</button>
      </div>
    </header>

    {#if editing}
      <div class="edit-bar">
        <button type="button" class="soft" onclick={() => (renaming = true)}>Rename</button>
        <button type="button" class="soft" onclick={() => fileInput?.click()}>Cover image…</button>
        <input bind:this={fileInput} type="file" accept="image/*" class="visually-hidden" tabindex="-1" aria-hidden="true" onchange={onCoverFile} />
        {#if group.cover || group.coverFrom}
          <button type="button" class="soft" onclick={() => run(() => setGroupCoverFrom(group.id, null), 'Cover back to the first one.')}>Default cover</button>
        {/if}
        <button type="button" class="soft" aria-expanded={adding} onclick={() => (adding = !adding)}>Add to collection</button>
        {#if others.length}
          <label class="combine">
            <span>Combine with</span>
            <select bind:value={combineWith}>
              <option value="">Pick a collection…</option>
              {#each others as o (o.id)}<option value={o.id}>{o.name} ({o.itemIds.length})</option>{/each}
            </select>
          </label>
          {#if combineWith}
            <button type="button" class="soft" disabled={busy} onclick={() => run(() => combineGroups(group.id, combineWith), 'Combined.', () => (combineWith = ''))}>Combine</button>
          {/if}
        {/if}
        <button type="button" class="soft danger" onclick={() => run(() => ungroup(group.id), 'Collection taken apart. Everything stands on its own again.', close)}>Take apart</button>
      </div>

      {#if adding}
        <div class="add-box">
          <label>
            <span>Find something in your library</span>
            <input type="search" bind:value={addQuery} placeholder="Type a title" autocomplete="off" />
          </label>
          {#if addable.length}
            <ul class="add-list">
              {#each addable as a (a.id)}
                <li><button type="button" disabled={busy} onclick={() => run(() => addToGroup(group.id, [a.id]), `Added “${a.title}”.`, () => (addQuery = ''))}>{a.title} <span>{KIND_LABELS[kindOf(a)]}</span></button></li>
              {/each}
            </ul>
          {/if}
        </div>
      {/if}

      <p class="hint">Drag things to change the order. Tick them to take them out or make a new collection from them.</p>
      <p id="gv-move-help" class="visually-hidden">To move it, drag it, or press Control with the left or right arrow key.</p>
    {/if}

    {#if members.length > 3}
      <div class="gv-search" role="search">
        <label for="gv-q" class="visually-hidden">Search in {group.name}</label>
        <span class="glass" aria-hidden="true">⌕</span>
        <input id="gv-q" type="search" bind:value={find} placeholder={`Search in ${group.name}`} autocomplete="off" enterkeyhint="search"
          onkeydown={(e) => { if (e.key === 'Escape' && find) { e.preventDefault(); e.stopPropagation(); find = ''; } }} />
        {#if find}<button type="button" class="clear" onclick={() => (find = '')} aria-label="Clear search">✕</button>{/if}
      </div>
      {#if finding}
        <p class="gv-found" role="status">{matching.size ? `${matching.size} of ${members.length} match “${find.trim()}”` : `Nothing in ${group.name} matches “${find.trim()}”.`}</p>
      {/if}
    {/if}

    <ul class="spread" bind:this={spread} aria-label={`In ${group.name}`}>
      {#each members as m, i (m.id)}
        {#if !finding || matching.has(m.id)}
        <li
          class="member"
          class:picked={picked.includes(m.id)}
          class:draggable={editing}
          class:dragging={drag?.live && drag.id === m.id}
          class:drop-before={dropAt === i}
          class:drop-after={dropAt === i + 1 && i === members.length - 1}
          data-id={m.id}
          style:--i={i}
          style:--dx={drag?.live && drag.id === m.id ? `${drag.dx}px` : undefined}
          style:--dy={drag?.live && drag.id === m.id ? `${drag.dy}px` : undefined}
          onpointerdown={(e) => dragDown(e, m.id)}
          onpointermove={dragMove}
          onpointerup={dragUp}
          onpointercancel={dragCancel}
          oncontextmenu={(e) => { if (editing) e.preventDefault(); }}
        >
          {#if editing}
            <label class="pick">
              <input type="checkbox" checked={picked.includes(m.id)} onchange={() => togglePick(m.id)} />
              <span class="visually-hidden">Select {m.title}</span>
            </label>
          {/if}
          <button
            type="button"
            class="open"
            aria-keyshortcuts={editing ? 'Control+ArrowLeft Control+ArrowRight' : undefined}
            aria-describedby={editing ? 'gv-move-help' : undefined}
            onclick={() => { if (justDragged) return; if (editing) togglePick(m.id); else onopen(m); }}
            onkeydown={(e) => moveKey(e, m.id, i)}
          >
            <span class="thing"><MediaObject of={m} type={m.type} title={m.title} cover={m.cover} audiobook={false} seed={m.id} /></span>
            <span class="m-title">{m.title}</span>
            <span class="m-meta">{KIND_LABELS[kindOf(m)]}{m.status === 'want' ? ' · want' : m.status === 'in_progress' ? ' · in progress' : ''}</span>
          </button>
          {#if editing}
            <span class="m-tools">
              <button type="button" aria-label={`Use ${m.title} as the cover`} aria-pressed={!group.cover && coverItem?.id === m.id} onclick={() => run(() => setGroupCoverFrom(group.id, m.id), `“${m.title}” is the cover.`)}>Cover</button>
            </span>
          {/if}
        </li>
        {/if}
      {/each}
    </ul>

    {#if editing && picked.length}
      <div class="picked-bar" role="region" aria-label="Selected">
        <span>{picked.length} selected</span>
        <button type="button" class="soft" disabled={busy} onclick={() => run(() => removeFromGroup(group.id, picked), picked.length === members.length ? 'Collection taken apart.' : 'Taken out of the collection.', picked.length === members.length ? close : undefined)}>Take out</button>
        <!-- One thing alone isn't a collection: taking it out is enough. -->
        {#if picked.length > 1 && picked.length < members.length}
          <form class="split" onsubmit={(e) => { e.preventDefault(); void run(() => splitGroup(group.id, picked, splitName || suggestName(pickedTitles)), 'Made a new collection.', () => (splitName = '')); }}>
            <label class="visually-hidden" for="gv-split">Name for the new collection</label>
            <input id="gv-split" bind:value={splitName} placeholder={suggestName(pickedTitles)} maxlength="120" />
            <button type="submit" class="soft" disabled={busy}>Make a new collection</button>
          </form>
        {/if}
      </div>
    {/if}

    <p class="status" role="status">{message}</p>
  </div>
</dialog>

<style>
  .group-view {
    width: min(100vw - 1rem, 72rem);
    max-width: none;
    height: min(100dvh - 1rem, 52rem);
    max-height: none;
    margin: auto;
    padding: 0;
    border: 0;
    border-radius: var(--radius-lg);
    background: transparent;
    color: var(--text);
  }

  .group-view::backdrop {
    background: rgb(28 22 18 / 0.35);
    backdrop-filter: blur(6px);
  }

  .surface {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    height: 100%;
    overflow: auto;
    padding: var(--space-4);
    border-radius: inherit;
    background: var(--surface);
    box-shadow: var(--shadow);
  }

  @media (prefers-reduced-motion: no-preference) {
    .group-view[open] .surface {
      animation: rise 0.35s ease;
    }
  }

  @keyframes rise {
    from { opacity: 0; transform: scale(0.97); }
  }

  .gv-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
  }

  .gv-cover {
    flex: none;
    display: flex;
    align-items: flex-end;
    width: 3.6rem;
  }

  .crop-me {
    padding: 0;
    border: 0;
    background: none;
    cursor: zoom-in;
    touch-action: manipulation;
  }

  .gv-name {
    flex: 1 1 12rem;
    min-width: 0;
  }

  .gv-name h2 {
    margin: 0;
    font-family: var(--font-serif, Georgia, serif);
    font-size: var(--text-xl, 1.5rem);
    line-height: 1.15;
  }

  .gv-name form {
    display: flex;
    gap: var(--space-2);
  }

  .gv-name input {
    flex: 1;
    min-width: 0;
    min-height: var(--target);
    padding: 0 var(--space-2);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    color: var(--text);
    font-size: var(--text-lg);
  }

  .gv-count,
  .hint,
  .status {
    margin: 0;
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .status:empty {
    display: none;
  }

  .gv-tools {
    display: flex;
    gap: var(--space-2);
    align-items: center;
  }

  .close {
    min-width: var(--target);
    min-height: var(--target);
    border: 0;
    border-radius: 50%;
    background: var(--surface-2);
    color: var(--text);
    cursor: pointer;
  }

  .soft {
    min-height: var(--target);
    padding: 0 var(--space-3);
    border: 1px solid var(--accent);
    border-radius: var(--radius-pill);
    background: transparent;
    color: var(--accent);
    font-weight: 700;
    cursor: pointer;
  }

  .soft[aria-pressed='true'] {
    background: var(--accent);
    color: var(--accent-text);
  }

  .soft.danger {
    border-color: var(--danger, #b3261e);
    color: var(--danger, #b3261e);
  }

  .edit-bar,
  .picked-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }

  .combine {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    font-size: var(--text-sm);
  }

  select,
  .add-box input,
  .split input {
    min-height: var(--target);
    padding: 0 var(--space-2);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    color: var(--text);
  }

  .add-box label {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    font-size: var(--text-sm);
  }

  .add-list {
    margin: var(--space-1) 0 0;
    padding: 0;
    list-style: none;
  }

  .add-list button {
    width: 100%;
    min-height: var(--target);
    border: 0;
    border-bottom: 1px solid var(--border);
    background: none;
    color: var(--text);
    text-align: left;
    cursor: pointer;
  }

  .add-list span {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  /* Spread out on the surface, like cards and photos laid on a table. */
  .spread {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(46%, 9.5rem), 1fr));
    gap: var(--space-4) var(--space-3);
    align-items: end;
    margin: 0;
    padding: var(--space-2) 0 var(--space-4);
    list-style: none;
  }

  .member {
    position: relative;
  }

  .member.draggable {
    cursor: grab;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
  }

  .member.draggable :global(img) {
    -webkit-user-drag: none;
  }

  .member.dragging {
    z-index: 10;
    cursor: grabbing;
    transform: translate(var(--dx, 0), var(--dy, 0)) rotate(-2deg) scale(1.04);
    filter: drop-shadow(0 12px 18px rgba(0, 0, 0, 0.35));
    transition: none;
    pointer-events: none;
  }

  /* Where it will land: a bar before (or after the last) card. */
  .member.drop-before::before,
  .member.drop-after::after {
    content: '';
    position: absolute;
    top: 0;
    bottom: 0;
    width: 4px;
    border-radius: 2px;
    background: var(--accent);
  }

  .member.drop-before::before {
    left: -10px;
  }

  .member.drop-after::after {
    right: -10px;
  }

  @media (prefers-reduced-motion: reduce) {
    .member.dragging {
      transform: translate(var(--dx, 0), var(--dy, 0));
    }
  }

  .member.picked .thing {
    outline: 3px solid var(--accent);
    outline-offset: 4px;
    border-radius: 4px;
  }

  .open {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    width: 100%;
    padding: var(--space-2);
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: inherit;
    text-align: left;
    cursor: pointer;
  }

  .open:hover .thing,
  .open:focus-visible .thing {
    transform: translateY(-5px) rotate(-1deg);
  }

  .thing {
    display: flex;
    align-items: flex-end;
    min-height: 8rem;
    padding: 0 8%;
  }

  @media (prefers-reduced-motion: no-preference) {
    .thing {
      transition: transform 0.2s ease;
    }
  }

  .m-title {
    font-weight: 700;
    line-height: 1.2;
  }

  .m-meta {
    color: var(--text-muted);
    font-size: 0.78rem;
  }

  .pick {
    position: absolute;
    top: 0.2rem;
    left: 0.2rem;
    z-index: 1;
    display: grid;
    place-items: center;
    width: var(--target);
    height: var(--target);
    cursor: pointer;
  }

  .pick input {
    width: 1.2rem;
    height: 1.2rem;
  }

  .m-tools {
    display: flex;
    gap: 0.2rem;
  }

  .m-tools button {
    flex: 1;
    min-height: var(--target);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface);
    color: var(--text);
    cursor: pointer;
  }

  .m-tools button[aria-pressed='true'] {
    border-color: var(--accent);
    color: var(--accent);
  }

  .picked-bar {
    position: sticky;
    bottom: 0;
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-pill);
    background: var(--surface-2);
    box-shadow: 0 -4px 14px rgb(0 0 0 / 0.12);
  }

  .split {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .gv-search {
    position: relative;
    display: flex;
    align-items: center;
    margin: var(--space-2) 0;
  }

  .gv-search .glass {
    position: absolute;
    left: var(--space-3);
    color: var(--text-muted);
    font-size: 1.25rem;
    pointer-events: none;
  }

  .gv-search input {
    width: 100%;
    min-height: var(--target);
    padding: var(--space-2) var(--target) var(--space-2) calc(var(--space-3) + 1.5rem);
    border: 1px solid var(--border);
    border-radius: var(--radius-pill);
    background: var(--surface);
  }

  .gv-search input::-webkit-search-cancel-button {
    display: none;
  }

  .gv-search .clear {
    position: absolute;
    right: 0;
    width: var(--target);
    height: var(--target);
    border: 0;
    border-radius: var(--radius-pill);
    background: transparent;
    color: var(--text-muted);
  }

  .gv-found {
    margin: 0 0 var(--space-2);
    color: var(--text-muted);
    font-size: var(--text-sm);
  }
</style>
