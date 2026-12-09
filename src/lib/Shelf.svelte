<script lang="ts">
  import { ITEM_TYPES, TYPE_ICONS, TYPE_LABELS, type Item, type ItemType } from './model';
  import { bigNumber, finished, hoursText, totals } from './insights';
  import { GENRES } from './genres';
  import { AIError, isReady, loadAI, suggestGenres } from './ai';
  import { setGenres } from './db';
  import { navigate, routeHash } from './router.svelte';
  import Cover from './Cover.svelte';
  import { DECOR, decorById, themeById, unlockState, type ThemeId } from './decor/catalog';
  import {
    addPiece, current, deleteLayout, loadDecor, makePiece, removePiece, saveDecor, saveLayoutAs, updatePiece, type Placed,
  } from './decor/store';
  import DecorLayer from './decor/DecorLayer.svelte';
  import DecorPanel from './decor/DecorPanel.svelte';

  /** Everything finished, shown as covers on shelves. */
  interface Props {
    items: Item[];
    onopen: (item: Item) => void;
    onchanged: () => void;
  }
  let { items, onopen, onchanged }: Props = $props();

  type GroupBy = 'genre' | 'year' | 'type';
  const AUDIO_KEY = 'consumed:count-audio';

  let types = $state<ItemType[]>([]);
  let groupBy = $state<GroupBy>('genre');
  let includeAudio = $state(readAudio());

  function readAudio(): boolean {
    try {
      return localStorage.getItem(AUDIO_KEY) !== 'off';
    } catch {
      return true;
    }
  }
  $effect(() => {
    try {
      if (includeAudio) localStorage.removeItem(AUDIO_KEY);
      else localStorage.setItem(AUDIO_KEY, 'off');
    } catch {
      /* not remembered */
    }
  });

  const done = $derived(finished(items));
  const presentTypes = $derived(ITEM_TYPES.filter((t) => done.some((i) => i.type === t)));
  const shown = $derived(types.length ? done.filter((i) => types.includes(i.type)) : done);
  const sum = $derived(totals(shown, includeAudio));
  const hasReading = $derived(shown.some((i) => i.type === 'book' || i.type === 'fanfiction' || i.type === 'article'));
  const hasWatching = $derived(shown.some((i) => i.type === 'movie' || i.type === 'series'));

  const groups = $derived.by(() => {
    const map = new Map<string, Item[]>();
    const keyOf = (i: Item) =>
      groupBy === 'genre' ? (i.genre ?? '') : groupBy === 'year' ? i.dateFinished.slice(0, 4) : i.type;
    for (const i of [...shown].sort((a, b) => b.dateFinished.localeCompare(a.dateFinished))) {
      const k = keyOf(i);
      map.set(k, [...(map.get(k) ?? []), i]);
    }
    const entries = [...map.entries()];
    if (groupBy === 'year') entries.sort((a, b) => b[0].localeCompare(a[0]));
    else if (groupBy === 'type') entries.sort((a, b) => ITEM_TYPES.indexOf(a[0] as ItemType) - ITEM_TYPES.indexOf(b[0] as ItemType));
    else entries.sort((a, b) => (a[0] === '' ? 1 : b[0] === '' ? -1 : b[1].length - a[1].length || a[0].localeCompare(b[0])));
    return entries.map(([key, list]) => ({
      key,
      label: groupBy === 'type' ? TYPE_LABELS[key as ItemType] : key || 'No category yet',
      list,
    }));
  });

  function toggle(t: ItemType) {
    types = types.includes(t) ? types.filter((x) => x !== t) : [...types, t];
  }

  // --- Decorating the shelves ---
  let decor = $state(loadDecor());
  let decorating = $state(false);
  let target = $state<string | null>(null);
  let selected = $state<{ shelf: string; uid: string } | null>(null);
  let decorMessage = $state('');

  $effect(() => {
    const snap = $state.snapshot(decor);
    if (!saveDecor(snap)) decorMessage = 'This device is out of room for more decorations. Try smaller or fewer photos.';
  });

  const shelfId = (key: string) => `${groupBy}:${key}`;
  const layout = $derived(decor.layouts[decor.active] ?? current(decor));
  const themeFor = (id: string) => themeById(layout.shelfThemes[id] ?? layout.theme);
  const decorProgress = $derived({
    finished: done.length,
    byType: done.reduce<Record<string, number>>((m, i) => ((m[i.type] = (m[i.type] ?? 0) + 1), m), {}),
    month: new Date().getMonth() + 1,
  });
  const targetId = $derived(target ?? (groups[0] ? shelfId(groups[0].key) : null));
  const targetLabel = $derived(groups.find((g) => shelfId(g.key) === targetId)?.label ?? 'your shelf');
  const selectedPiece = $derived.by((): Placed | null => {
    if (!selected) return null;
    return layout.shelves[selected.shelf]?.find((p) => p.uid === selected!.uid) ?? null;
  });

  function startDecorating() {
    decorating = true;
    decorMessage = '';
  }

  function place(kind: string, shelf: string, at?: { x: number; y: number }) {
    const def = decorById(kind);
    const piece = makePiece(kind, at ?? { x: 15 + Math.random() * 70, y: def?.hangs ? 2 : 97 });
    if (!piece) return;
    if (!addPiece(decor, shelf, piece)) {
      decorMessage = 'This shelf is full of decorations. Remove one to add another.';
      return;
    }
    target = shelf;
    selected = { shelf, uid: piece.uid };
    decorMessage = '';
  }

  function patchSelected(patch: Partial<Placed>) {
    if (selected) updatePiece(decor, selected.shelf, selected.uid, patch);
  }

  function removeSelected() {
    if (!selected) return;
    removePiece(decor, selected.shelf, selected.uid);
    selected = null;
  }

  function duplicateSelected() {
    if (!selected || !selectedPiece) return;
    const copy = makePiece(selectedPiece.kind);
    if (!copy) return;
    const { uid: _old, ...rest } = $state.snapshot(selectedPiece);
    Object.assign(copy, rest, { x: Math.min(100, rest.x + 8) });
    if (addPiece(decor, selected.shelf, copy)) selected = { shelf: selected.shelf, uid: copy.uid };
  }

  /** Photos are made small before they are kept, so the device doesn't fill up. */
  async function setPhoto(file: File) {
    try {
      const bmp = await createImageBitmap(file);
      const k = Math.min(1, 320 / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas');
      c.width = Math.round(bmp.width * k);
      c.height = Math.round(bmp.height * k);
      c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
      patchSelected({ photo: c.toDataURL('image/jpeg', 0.8) });
    } catch {
      decorMessage = "Couldn't use that picture. Try a JPEG or PNG.";
    }
  }

  function setTheme(id: ThemeId, scope: 'all' | 'shelf') {
    const l = current(decor);
    if (scope === 'all') {
      l.theme = id;
      l.shelfThemes = {};
    } else if (targetId) {
      l.shelfThemes[targetId] = id;
    }
  }

  /** A handful of the theme's pieces, spread along the chosen shelf. */
  function addThemeSet(id: ThemeId) {
    if (!targetId) return;
    const picks = DECOR.filter((d) => d.themes.includes(id) && unlockState(d, decorProgress).open);
    const hanging = picks.find((d) => d.hangs);
    const standing = picks.filter((d) => !d.hangs && !d.photo).slice(0, 4);
    if (hanging) place(hanging.id, targetId, { x: 50, y: 2 });
    standing.forEach((d, i) => place(d.id, targetId, { x: 10 + i * (80 / Math.max(1, standing.length - 1)), y: 97 }));
    selected = null;
  }

  // --- Sorting into categories with AI ---
  let sorting = $state(false);
  let progress = $state('');
  let sortMessage = $state('');
  let resort = $state(false);
  let suggestions = $state<{ item: Item; genre: string; use: boolean }[] | null>(null);
  const uncategorised = $derived(shown.filter((i) => !i.genre).length);
  const ownGenres = $derived([...new Set(items.map((i) => i.genre).filter((g): g is string => !!g))]);
  const genreChoices = $derived([...new Set([...GENRES, ...ownGenres])].sort((a, b) => a.localeCompare(b)));

  async function sort() {
    const settings = loadAI();
    if (!isReady(settings)) {
      sortMessage = 'setup';
      return;
    }
    const todo = resort ? shown : shown.filter((i) => !i.genre);
    if (todo.length === 0) {
      sortMessage = 'Everything here already has a category.';
      return;
    }
    sorting = true;
    sortMessage = '';
    suggestions = null;
    progress = `Sorting 0 of ${todo.length}…`;
    try {
      const out = await suggestGenres(settings, todo, ownGenres, (d, t) => (progress = `Sorting ${d} of ${t}…`));
      suggestions = todo
        .filter((i) => out.has(i.id) && out.get(i.id) !== i.genre)
        .map((item) => ({ item, genre: out.get(item.id)!, use: true }));
      const missing = todo.length - out.size;
      sortMessage = suggestions.length === 0
        ? 'No new suggestions.'
        : `${suggestions.length} suggestions. Check them, then apply.${missing > 0 ? ` ${missing} couldn't be sorted.` : ''}`;
    } catch (e) {
      sortMessage = e instanceof AIError ? e.message : 'Sorting failed. Try again.';
    } finally {
      sorting = false;
      progress = '';
    }
  }

  async function apply() {
    if (!suggestions) return;
    const chosen = new Map(suggestions.filter((s) => s.use).map((s) => [s.item.id, s.genre]));
    await setGenres(chosen);
    sortMessage = `${chosen.size} ${chosen.size === 1 ? 'item' : 'items'} sorted.`;
    suggestions = null;
    groupBy = 'genre';
    onchanged();
  }
</script>

{#if done.length === 0}
  <p class="empty">Nothing finished yet. When you mark something finished, it goes on your shelf.</p>
{:else}
  <section class="totals" aria-label="Totals">
    {#if hasReading || !hasWatching}
      <div class="stat">
        <span class="big">{bigNumber(sum.words)}</span>
        <span class="what">words read</span>
        {#if sum.unmeasured}<span class="small">{sum.unmeasured} without a length yet</span>{/if}
      </div>
    {/if}
    {#if hasWatching || !hasReading}
      <div class="stat">
        <span class="big">{hoursText(sum.minutes)}</span>
        <span class="what">of films and series</span>
      </div>
    {/if}
    <div class="stat">
      <span class="big">{shown.length}</span>
      <span class="what">finished</span>
    </div>
    {#if sum.audiobooks > 0}
      <label class="switch">
        <input type="checkbox" role="switch" bind:checked={includeAudio} />
        Count audiobooks as read ({sum.audiobooks})
      </label>
    {/if}
  </section>
  <p class="fine">Words are estimated from pages (250 a page) when there's no word count. Add pages, words or minutes under “More details” when you edit an item.</p>

  <div class="filters" role="group" aria-label="Show">
    <button type="button" class="chip" aria-pressed={types.length === 0} onclick={() => (types = [])}>All</button>
    {#each presentTypes as t (t)}
      <button type="button" class="chip" style:--chip={`var(--type-${t})`} aria-pressed={types.includes(t)} onclick={() => toggle(t)}>
        <span aria-hidden="true">{types.includes(t) ? '✓' : TYPE_ICONS[t]}</span>{TYPE_LABELS[t]}
      </button>
    {/each}
  </div>

  <div class="bar">
    <button type="button" class="decorate" aria-pressed={decorating} onclick={() => (decorating ? (decorating = false) : startDecorating())}>
      ✨ {decorating ? 'Done decorating' : 'Decorate'}
    </button>
    <label for="group-by">Group by</label>
    <select id="group-by" bind:value={groupBy}>
      <option value="genre">Category</option>
      <option value="year">Year</option>
      <option value="type">Type</option>
    </select>
  </div>

  <section class="sorter" aria-labelledby="sort-title">
    <h2 id="sort-title" class="visually-hidden">Sort into categories</h2>
    <div class="sort-row">
      <button type="button" class="primary" onclick={sort} disabled={sorting}>
        {sorting ? 'Sorting…' : 'Sort into categories with AI'}
      </button>
      <label class="small-check"><input type="checkbox" bind:checked={resort} /> Re-sort ones with a category</label>
    </div>
    <p class="hint" role="status">
      {#if progress}{progress}{:else if sortMessage === 'setup'}
        Set up Gemma in <a href={routeHash.settings} onclick={(e) => { e.preventDefault(); navigate(routeHash.settings); }}>Settings → AI categories</a> first. You can also pick categories yourself when editing.
      {:else if sortMessage}{sortMessage}{:else if uncategorised}{uncategorised} without a category.{/if}
    </p>

    {#if suggestions && suggestions.length}
      <ul class="suggestions">
        {#each suggestions as s, i (s.item.id)}
          <li>
            <input type="checkbox" id={`sg-${i}`} bind:checked={s.use} />
            <label for={`sg-${i}`} class="sg-title">{s.item.title}{#if s.item.genre} <span class="was">(was {s.item.genre})</span>{/if}</label>
            <label class="visually-hidden" for={`sg-g-${i}`}>Category for {s.item.title}</label>
            <select id={`sg-g-${i}`} bind:value={s.genre}>
              {#each genreChoices as g (g)}<option value={g}>{g}</option>{/each}
            </select>
          </li>
        {/each}
      </ul>
      <div class="sort-row">
        <button type="button" class="primary" onclick={apply}>Apply {suggestions.filter((s) => s.use).length}</button>
        <button type="button" class="link" onclick={() => { suggestions = null; sortMessage = 'Nothing changed.'; }}>Cancel</button>
      </div>
    {/if}
  </section>

  {#each groups as g (g.key)}
    {@const id = shelfId(g.key)}
    {@const th = themeFor(id)}
    {@const pieces = layout.shelves[id] ?? []}
    <section class="shelf" aria-labelledby={`sh-${g.key || 'none'}`}>
      <div class="shelf-head">
        <h2 id={`sh-${g.key || 'none'}`}>{g.label} <span class="count">{g.list.length}</span></h2>
        {#if decorating}
          <button type="button" class="here" aria-pressed={targetId === id} onclick={() => (target = id)}>
            {targetId === id ? 'Adding here' : 'Add here'}
          </button>
        {/if}
      </div>
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
      <div
        class="shelf-box"
        class:decorating
        class:target={decorating && targetId === id}
        data-shelf={id}
        style:--wall={th.wall}
        style:--wood={th.wood}
        style:--wood-dark={th.woodDark}
        style:--shelf-ink={th.ink}
        style:--light={th.light}
        onclick={(e) => {
          if (decorating && !(e.target as HTMLElement).closest('.placed')) {
            target = id;
            selected = null;
          }
        }}
      >
        {#if decor.motion && th.light !== 'rgb(255 255 255 / 0)'}
          <span class="dust" aria-hidden="true">{#each [0, 1, 2, 3, 4, 5, 6, 7] as d (d)}<i style:--d={d}></i>{/each}</span>
        {/if}
        <DecorLayer
          {pieces}
          layer="back"
          editing={decorating}
          motion={decor.motion}
          selected={selected?.shelf === id ? selected.uid : null}
          onselect={(uid) => { selected = { shelf: id, uid }; target = id; }}
          onmove={(uid, patch) => updatePiece(decor, id, uid, patch)}
          onremove={(uid) => { removePiece(decor, id, uid); selected = null; }}
        />
      <ul class="row">
        {#each g.list as item (item.id)}
          <li>
            <a
              class="book"
              href={routeHash.item(item.id)}
              style:--c={`var(--type-${item.type})`}
              onclick={(e) => { e.preventDefault(); onopen(item); }}
            >
              {#if item.type === 'movie' || item.type === 'series'}
                <!-- Films stand on the shelf as VHS tapes in their sleeves; series as box sets. -->
                <span
                  class="vhs"
                  class:boxset={item.type === 'series'}
                  aria-hidden="true"
                  style:--tilt={`${(item.id.charCodeAt(0) % 5) - 2}deg`}
                >
                  {#if item.type === 'series'}
                    <span class="vhs-tops"><i></i><i></i><i></i></span>
                  {/if}
                  {#if item.cover}
                    <span class="vhs-sleeve">
                      <Cover cover={item.cover} type={item.type} />
                      <span class="vhs-band"><b>VHS</b>{#if item.type === 'series'}<em>box set</em>{/if}</span>
                      <span class="vhs-gloss"></span>
                    </span>
                  {:else}
                    <span class="vhs-tape">
                      <span class="vhs-label"><span>{item.title}</span></span>
                      <span class="vhs-window"><i></i><i></i></span>
                    </span>
                  {/if}
                </span>
              {:else if item.cover}
                <span class="art"><Cover cover={item.cover} type={item.type} /></span>
              {:else}
                <span class="spine" aria-hidden="true"><span class="s-icon">{TYPE_ICONS[item.type]}</span><span class="s-title">{item.title}</span></span>
              {/if}
              <span class="caption">{item.title}</span>
              {#if item.audiobook}<span class="badge">🎧<span class="visually-hidden"> audiobook</span></span>{/if}
            </a>
          </li>
        {/each}
      </ul>
        <DecorLayer
          {pieces}
          layer="front"
          editing={decorating}
          motion={decor.motion}
          selected={selected?.shelf === id ? selected.uid : null}
          onselect={(uid) => { selected = { shelf: id, uid }; target = id; }}
          onmove={(uid, patch) => updatePiece(decor, id, uid, patch)}
          onremove={(uid) => { removePiece(decor, id, uid); selected = null; }}
        />
      </div>
    </section>
  {/each}

  {#if decorating}
    <div class="panel-room" aria-hidden="true"></div>
    <DecorPanel
      {decor}
      progress={decorProgress}
      {targetLabel}
      targetTheme={targetId ? layout.shelfThemes[targetId] : undefined}
      selected={selectedPiece}
      message={decorMessage}
      onadd={(kind) => targetId && place(kind, targetId)}
      ondrop={(kind, shelf, x, y) => {
        const def = decorById(kind);
        place(kind, shelf, { x, y: def?.hangs ? y : y + 4 });
      }}
      onpatch={patchSelected}
      onremove={removeSelected}
      onduplicate={duplicateSelected}
      onphoto={setPhoto}
      ontheme={setTheme}
      onthemeset={addThemeSet}
      onlayout={(name) => { decor.active = name; selected = null; }}
      onsaveas={(name) => { if (!saveLayoutAs(decor, name)) decorMessage = 'You can keep up to 12 layouts.'; }}
      ondeletelayout={(name) => { deleteLayout(decor, name); selected = null; }}
      onmotion={(on) => (decor.motion = on)}
      ondone={() => { decorating = false; selected = null; }}
    />
  {/if}
{/if}

<style>
  .empty {
    color: var(--text-muted);
  }

  .totals {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
    align-items: stretch;
  }

  .stat {
    flex: 1 1 8rem;
    display: flex;
    flex-direction: column;
    padding: var(--space-3) var(--space-4);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
  }

  .big {
    font-family: var(--font-serif, Georgia, serif);
    font-size: var(--text-xl);
    font-weight: 700;
  }

  .what,
  .small,
  .fine,
  .hint {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .hint:empty {
    display: none;
  }

  .switch,
  .small-check {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--target);
    cursor: pointer;
  }

  .switch {
    flex-basis: 100%;
    font-weight: 600;
  }

  input[type='checkbox'] {
    width: 1.2rem;
    height: 1.2rem;
    margin: 0;
    accent-color: var(--accent);
  }

  .filters {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin: var(--space-4) 0 var(--space-3);
  }

  .chip {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    min-height: var(--target);
    padding: 0 var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-pill);
    background: var(--surface);
    color: var(--text);
    cursor: pointer;
  }

  .chip[aria-pressed='true'] {
    border-color: var(--accent);
    background: var(--surface-2);
    font-weight: 700;
  }

  .bar {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    margin-bottom: var(--space-3);
  }

  .bar label {
    font-weight: 600;
    font-size: var(--text-sm);
  }

  select {
    min-height: var(--target);
    padding: 0 var(--space-2);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--bg);
  }

  .sorter {
    margin-bottom: var(--space-5);
  }

  .sort-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
  }

  button {
    min-height: var(--target);
    cursor: pointer;
  }

  .primary {
    padding: 0 var(--space-5);
    border: 0;
    border-radius: var(--radius-pill);
    background: var(--accent);
    color: var(--accent-text);
    font-weight: 700;
  }

  .primary:disabled {
    opacity: 0.6;
  }

  .link {
    padding: 0 var(--space-2);
    border: 0;
    background: none;
    color: var(--accent);
    text-decoration: underline;
  }

  .suggestions {
    margin: var(--space-3) 0;
    padding: 0;
    list-style: none;
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
  }

  .suggestions li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
    padding: var(--space-2) var(--space-3);
  }

  .suggestions li + li {
    border-top: 1px solid var(--border);
  }

  .sg-title {
    flex: 1 1 10rem;
    min-height: var(--target);
    display: flex;
    align-items: center;
    cursor: pointer;
  }

  .was {
    margin-left: var(--space-1);
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .shelf {
    margin-bottom: var(--space-5);
  }

  .shelf h2 {
    margin-bottom: var(--space-2);
    font-size: var(--text-lg);
  }

  .count {
    color: var(--text-muted);
    font-size: var(--text-sm);
    font-weight: 400;
  }

  .shelf-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
  }

  .here,
  .decorate {
    min-height: var(--target);
    padding: 0 var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-pill);
    background: var(--surface);
    color: var(--text);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }

  .here[aria-pressed='true'],
  .decorate[aria-pressed='true'] {
    border-color: var(--accent);
    background: var(--accent);
    color: var(--on-accent, #fff);
  }

  /* A little room: a wall, a wooden board, light falling from the top left. */
  .shelf-box {
    position: relative;
    isolation: isolate;
    padding-top: var(--space-6, 2.5rem);
    border-radius: 0.6rem 0.6rem 0.3rem 0.3rem;
    background:
      radial-gradient(120% 90% at 12% 0%, var(--light), transparent 60%),
      repeating-linear-gradient(90deg, rgb(0 0 0 / 0.018) 0 2px, transparent 2px 7px),
      var(--wall);
    color: var(--shelf-ink);
    box-shadow: inset 0 10px 18px -12px rgb(0 0 0 / 0.35);
  }

  /* The board the things stand on. */
  .shelf-box::after {
    content: '';
    position: absolute;
    left: -0.4rem;
    right: -0.4rem;
    bottom: -0.2rem;
    z-index: 1;
    height: 0.95rem;
    border-radius: 0.2rem;
    background:
      repeating-linear-gradient(90deg, rgb(255 255 255 / 0.06) 0 1px, transparent 1px 13px),
      linear-gradient(180deg, var(--wood) 0 55%, var(--wood-dark) 100%);
    box-shadow: 0 6px 10px -4px rgb(0 0 0 / 0.45);
    pointer-events: none;
  }

  .shelf-box.decorating {
    cursor: copy;
  }

  .shelf-box.target {
    outline: 2px dashed var(--accent);
    outline-offset: 3px;
  }

  .shelf-box .book {
    color: var(--shelf-ink);
  }

  /* While decorating, taps go to the decorations, not to the media. */
  .shelf-box.decorating .row {
    pointer-events: none;
  }

  /* Dust drifting slowly in the light. */
  .dust {
    position: absolute;
    inset: 0;
    z-index: 0;
    overflow: hidden;
    pointer-events: none;
  }

  .dust i {
    position: absolute;
    left: calc(6% + var(--d) * 9%);
    top: calc(10% + var(--d) * 7%);
    width: 3px;
    height: 3px;
    border-radius: 50%;
    background: rgb(255 248 225 / 0.9);
    box-shadow: 0 0 4px rgb(255 240 200 / 0.9);
    opacity: 0;
  }

  @media (prefers-reduced-motion: no-preference) {
    .dust i {
      animation: dust 14s linear infinite;
      animation-delay: calc(var(--d) * -1.8s);
    }
  }

  @keyframes dust {
    0% { transform: translate(0, 0); opacity: 0; }
    20% { opacity: 0.8; }
    80% { opacity: 0.6; }
    100% { transform: translate(40px, 60px); opacity: 0; }
  }

  /* Room under the shelves, so the last one can scroll above the decorating panel. */
  .panel-room {
    height: 50dvh;
  }

  /* Covers stand on the board: a wrapping row. */
  .row {
    position: relative;
    z-index: 1;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(6rem, 1fr));
    gap: var(--space-4) var(--space-3);
    margin: 0;
    padding: var(--space-3) var(--space-3) var(--space-4);
    list-style: none;
  }

  /* Each item fills its slot, so tapes stand on the shelf board like the books. */
  .row > li {
    display: flex;
  }

  .book {
    position: relative;
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    color: var(--text);
    text-decoration: none;
  }

  .book:focus-visible {
    outline: 3px solid var(--focus);
    outline-offset: 3px;
    border-radius: var(--radius-sm);
  }

  .art,
  .spine {
    display: block;
    aspect-ratio: 2 / 3;
    border-radius: 3px 6px 6px 3px;
    overflow: hidden;
    box-shadow: 0 2px 6px rgb(0 0 0 / 0.25);
  }

  .book:hover .art,
  .book:hover .spine {
    transform: translateY(-3px);
  }

  @media (prefers-reduced-motion: no-preference) {
    .art,
    .spine {
      transition: transform 0.15s ease;
    }
  }

  .spine {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: var(--space-2);
    border-left: 6px solid rgb(0 0 0 / 0.2);
    background: var(--c);
    color: var(--bg);
  }

  .s-title {
    font-family: var(--font-serif, Georgia, serif);
    font-size: var(--text-sm);
    font-weight: 700;
    line-height: 1.2;
    display: -webkit-box;
    -webkit-line-clamp: 5;
    line-clamp: 5;
    -webkit-box-orient: vertical;
    overflow: hidden;
    overflow-wrap: anywhere;
  }

  /* ---------- VHS (films) and box sets (series) ---------- */
  .vhs {
    position: relative;
    display: flex;
    flex-direction: column;
    margin-top: auto;
    aspect-ratio: 0.72;
    transform: rotate(var(--tilt, 0deg));
    transform-origin: 50% 100%;
  }

  .vhs.boxset {
    aspect-ratio: 0.8;
  }

  .book:hover .vhs {
    transform: rotate(var(--tilt, 0deg)) translateY(-4px);
  }

  @media (prefers-reduced-motion: no-preference) {
    .vhs {
      transition: transform 0.2s ease;
    }
  }

  /* The cardboard sleeve, its picture printed on the front. */
  .vhs-sleeve {
    position: relative;
    flex: 1;
    overflow: hidden;
    border-radius: 2px 3px 3px 2px;
    background: #1b1a1f;
    box-shadow:
      inset 5px 0 0 rgb(0 0 0 / 0.35),
      0 3px 8px rgb(0 0 0 / 0.3);
  }

  .vhs-sleeve :global(img) {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  /* The black band across the top with the VHS logo. */
  .vhs-band {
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
    border-radius: 2px 3px 0 0;
    color: #f2f0ea;
    pointer-events: none;
  }

  .vhs-band b {
    padding: 0 0.18rem;
    border: 1px solid currentColor;
    border-radius: 2px;
    font-family: 'Arial Black', Impact, sans-serif;
    font-size: clamp(0.45rem, 1.6vw, 0.58rem);
    font-style: italic;
    letter-spacing: 0.04em;
    line-height: 1.2;
  }

  .vhs-band em {
    font-size: clamp(0.42rem, 1.4vw, 0.55rem);
    font-style: normal;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    opacity: 0.85;
  }

  /* The clear plastic cover catching the light. */
  .vhs-gloss {
    position: absolute;
    inset: 0;
    border-radius: 2px 3px 3px 2px;
    background: linear-gradient(115deg, rgb(255 255 255 / 0.32) 0 14%, transparent 30% 62%, rgb(255 255 255 / 0.12) 70%, transparent 82%);
    pointer-events: none;
  }

  /* Box set: the tapes stand up out of the open box. */
  .vhs-tops {
    display: flex;
    gap: 6%;
    height: 9%;
    padding: 0 9%;
  }

  .vhs-tops i {
    flex: 1;
    border-radius: 2px 2px 0 0;
    background: linear-gradient(180deg, #2b2a30, #121116);
    box-shadow: inset 0 3px 0 rgb(255 255 255 / 0.85);
  }

  .boxset .vhs-sleeve {
    box-shadow:
      inset 5px 0 0 rgb(0 0 0 / 0.35),
      inset 0 3px 0 rgb(0 0 0 / 0.4),
      0 3px 8px rgb(0 0 0 / 0.3);
  }

  /* No cover: a home-recorded black tape with a paper label. */
  .vhs-tape {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 8%;
    padding: 12% 9%;
    border-radius: 4px;
    background: linear-gradient(160deg, #2e2d33, #141318 70%);
    box-shadow:
      inset 0 0 0 1px rgb(255 255 255 / 0.06),
      0 3px 8px rgb(0 0 0 / 0.3);
  }

  .vhs-label {
    flex: 1;
    display: grid;
    place-items: center;
    padding: 6% 8%;
    border-radius: 2px;
    background:
      repeating-linear-gradient(180deg, transparent 0 0.7rem, rgb(80 120 200 / 0.25) 0.7rem calc(0.7rem + 1px)),
      #fbf8ef;
    box-shadow: 0 1px 1px rgb(0 0 0 / 0.3);
  }

  .vhs-label span {
    color: #17161c;
    font-family: 'Segoe Print', 'Bradley Hand', 'Marker Felt', 'Comic Sans MS', cursive;
    font-size: clamp(0.6rem, 2.4vw, 0.78rem);
    font-weight: 700;
    line-height: 1.1;
    text-align: center;
    transform: rotate(-4deg);
    display: -webkit-box;
    -webkit-line-clamp: 4;
    line-clamp: 4;
    -webkit-box-orient: vertical;
    overflow: hidden;
    overflow-wrap: anywhere;
  }

  /* The window with its two reels. */
  .vhs-window {
    display: flex;
    justify-content: space-around;
    align-items: center;
    height: 22%;
    border-radius: 3px;
    background: rgb(60 55 70 / 0.8);
    box-shadow: inset 0 1px 3px rgb(0 0 0 / 0.6);
  }

  .vhs-window i {
    height: 70%;
    aspect-ratio: 1;
    border-radius: 50%;
    background: radial-gradient(circle, #ddd 0 22%, #3a2a20 24% 100%);
  }

  .caption {
    font-size: var(--text-sm);
    line-height: 1.25;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .badge {
    position: absolute;
    top: var(--space-1);
    right: var(--space-1);
    padding: 0 4px;
    border-radius: var(--radius-pill);
    background: var(--surface);
    font-size: var(--text-sm);
  }
</style>
