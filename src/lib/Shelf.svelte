<script module lang="ts">
  import type { Kind as K, Mood as M } from './model';
  /** Your search and filters, kept while you're off looking at something else. */
  const kept = { query: '', types: [] as K[], moods: [] as M[], minRating: 0, statusOnly: '' as '' | 'finished' | 'revisiting', audio: '' as '' | 'only' | 'none', anim: '' as '' | 'only' | 'none', year: '' };
</script>

<script lang="ts">
  import { KINDS, KIND_ICONS, KIND_LABELS, isManga, kindColor, kindOf, type Kind, MOODS, MOOD_ICONS, TYPE_ICONS, minutesWatched, wordsOf, type Item, type ItemType, type Mood } from './model';
  import { bigNumber, finished, hoursText, totals } from './insights';
  import { navigate, routeHash } from './router.svelte';
  import Cover from './Cover.svelte';
  import MediaObject from './MediaObject.svelte';
  import Spine from './Spine.svelte';
  import { SPINE_GAP, packRows, spineSize } from './spines';
  import ZoomButtons from './ZoomButtons.svelte';
  import { shelfZoom, wheelZoom } from './zoom.svelte';
  import { DECOR, decorById, themeById, unlockState, type ThemeId } from './decor/catalog';
  import {
    DECOR_ARRIVED, addOwnShelf, addPiece, applyOrder, current, deleteLayout, loadDecor, makePiece, moveInOrder, moveOwnShelf, moveToMainShelves, ownShelfOf,
    removeOwnShelf, removePiece, renameOwnShelf, saveDecor, saveLayoutAs, updatePiece, type Placed,
  } from './decor/store';
  import { tick } from 'svelte';
  import DecorLayer from './decor/DecorLayer.svelte';
  import DecorPanel from './decor/DecorPanel.svelte';
  import LightLayer from './decor/LightLayer.svelte';
  import GroupView from './GroupView.svelte';
  import { addToGroup, combineGroups, createGroup } from './db';
  import { groupIndex, standStacks, suggestName, type Group, type Stack } from './groups';
  import { genreColor, inkOn, loadCustomGenreList, mainGenre, subgenreOf } from './genres';
  import { missingSummary } from './missing';
  import { missingIgnore } from './missingIgnore.svelte';
  import { fold, matchesQuery } from './library';

  /** Everything finished, shown as covers on shelves. */
  interface Props {
    items: Item[];
    onopen: (item: Item) => void;
    onchanged: () => void;
    /** Groups that stand together as one stack. */
    stacks?: Group[];
  }
  let { items, onopen, onchanged, stacks = [] }: Props = $props();

  const missing = $derived(missingSummary(items, missingIgnore.keys, missingIgnore.items));

  // Your own genres can change while you're away; read once per visit.
  const custom = loadCustomGenreList();

  type GroupBy = 'genre' | 'year' | 'type' | 'own';
  const GROUP_KEY = 'consumed:shelf-group';
  const AUDIO_KEY = 'consumed:count-audio';

  // Manga are books tagged manga; the filter offers them as their own kind.
  let types = $state<Kind[]>([...kept.types]);
  let groupBy = $state<GroupBy>(readGroup());

  function readGroup(): GroupBy {
    try {
      const g = localStorage.getItem(GROUP_KEY);
      return g === 'year' || g === 'type' || g === 'own' ? g : 'genre';
    } catch {
      return 'genre';
    }
  }
  $effect(() => {
    try {
      localStorage.setItem(GROUP_KEY, groupBy);
    } catch {
      /* not remembered */
    }
  });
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
  const presentTypes = $derived(
    KINDS.filter((k) => done.some((i) => kindOf(i) === k)),
  );
  // --- Sorting and filtering ---
  type SortBy = 'mine' | 'recent' | 'oldest' | 'title' | 'creator' | 'rating' | 'longest' | 'added';
  const SORT_KEY = 'consumed:shelf-sort';
  const SORTS: { id: SortBy; label: string }[] = [
    { id: 'mine', label: 'Your arrangement' },
    { id: 'recent', label: 'Recently finished' },
    { id: 'oldest', label: 'Finished longest ago' },
    { id: 'title', label: 'Title A–Z' },
    { id: 'creator', label: 'Author or creator' },
    { id: 'rating', label: 'Highest rated' },
    { id: 'longest', label: 'Longest' },
    { id: 'added', label: 'Recently added' },
  ];
  let sortBy = $state<SortBy>(readSort());
  function readSort(): SortBy {
    try {
      const v = localStorage.getItem(SORT_KEY);
      return SORTS.some((s) => s.id === v) ? (v as SortBy) : 'mine';
    } catch {
      return 'mine';
    }
  }
  $effect(() => {
    try {
      localStorage.setItem(SORT_KEY, sortBy);
    } catch {
      /* not remembered */
    }
  });
  /** About how long it takes: reading at 250 words a minute, or watching and listening time. */
  const timeOf = (i: Item) => (wordsOf(i) ? wordsOf(i) / 250 : minutesWatched(i));
  const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });
  const bareTitle = (t: string) => t.replace(/^(the|a|an)\s+/i, '');
  function sorted(list: Item[]): Item[] {
    const by = sortBy;
    const out = [...list];
    const recent = (a: Item, b: Item) => b.dateFinished.localeCompare(a.dateFinished) || b.updatedAt - a.updatedAt;
    if (by === 'mine' || by === 'recent') return out.sort(recent);
    if (by === 'oldest') return out.sort((a, b) => -recent(a, b));
    if (by === 'title') return out.sort((a, b) => collator.compare(bareTitle(a.title), bareTitle(b.title)));
    if (by === 'creator') return out.sort((a, b) => (a.creator ? 0 : 1) - (b.creator ? 0 : 1) || collator.compare(a.creator ?? '', b.creator ?? '') || collator.compare(a.title, b.title));
    if (by === 'rating') return out.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || recent(a, b));
    if (by === 'longest') return out.sort((a, b) => timeOf(b) - timeOf(a) || recent(a, b));
    return out.sort((a, b) => b.createdAt - a.createdAt);
  }

  let filtersOpen = $state(false);
  let moods = $state<Mood[]>([...kept.moods]);
  let minRating = $state(kept.minRating);
  let statusOnly = $state<'' | 'finished' | 'revisiting'>(kept.statusOnly);
  let audio = $state<'' | 'only' | 'none'>(kept.audio);
  let anim = $state<'' | 'only' | 'none'>(kept.anim);
  let year = $state(kept.year);
  let query = $state(kept.query);
  $effect(() => {
    Object.assign(kept, { query, types: [...types], moods: [...moods], minRating, statusOnly, audio, anim, year });
  });
  let searchBox = $state<HTMLInputElement>();
  const searching = $derived(query.trim() !== '');
  /** A collection's own name counts as a match for everything in it. */
  const nameMatches = (name: string | undefined, q: string) => !!name && !!q.trim() && fold(name).includes(fold(q.trim()));
  const presentMoods = $derived(MOODS.filter((m) => done.some((i) => i.moods?.includes(m))));
  const presentYears = $derived([...new Set(done.map((i) => i.dateFinished.slice(0, 4)))].sort().reverse());
  const filterCount = $derived(types.length + moods.length + (minRating ? 1 : 0) + (statusOnly ? 1 : 0) + (audio ? 1 : 0) + (anim ? 1 : 0) + (year ? 1 : 0));
  function clearFilters() {
    types = [];
    moods = [];
    minRating = 0;
    statusOnly = '';
    audio = '';
    anim = '';
    year = '';
  }
  /** Things made of paper get a bookmark for their count; tapes, discs and the rest a little counter display. */
  const PAPER = new Set<ItemType>(['book', 'fanfiction', 'article']);
  const shown = $derived(
    done.filter(
      (i) =>
        (!types.length || types.includes(kindOf(i))) &&
        (!moods.length || moods.some((m) => i.moods?.includes(m))) &&
        (!minRating || (i.rating ?? 0) >= minRating) &&
        (!statusOnly || i.status === statusOnly) &&
        (!audio || (audio === 'only' ? i.audiobook === true : i.audiobook !== true)) &&
        (!anim || (anim === 'only' ? i.animated === true : i.animated !== true)) &&
        (!year || i.dateFinished.startsWith(year)) &&
        (matchesQuery(i, query) || nameMatches(byItem.get(i.id)?.name, query)),
    ),
  );
  const sum = $derived(totals(shown, includeAudio));
  const hasReading = $derived(shown.some((i) => i.type === 'book' || i.type === 'fanfiction' || i.type === 'article'));
  const hasWatching = $derived(shown.some((i) => i.type === 'movie' || i.type === 'series'));

  // --- Groups: the members stand as a stack, where the first one shown would be.
  // On genre shelves a collection has a stack in every genre and subgenre it has two or more things for. ---
  const byItem = $derived(groupIndex(stacks));
  const genreShelf = (i: Item | undefined) => (i?.genre?.trim() ? mainGenre(i.genre, custom) : '');
  const shownIdSet = $derived(new Set(shown.map((i) => i.id)));
  const doneIds = $derived(new Set(done.map((i) => i.id)));
  const stackAt = $derived(standStacks(stacks, doneIds, shownIdSet, groupBy === 'genre' ? (id) => itemById.get(id)?.genre?.trim() ?? '' : undefined));
  const stacked = $derived(new Set([...stackAt.values()].flatMap((s) => s.ids)));
  const visible = $derived(shown.filter((i) => stackAt.has(i.id) || !stacked.has(i.id)));
  const itemById = $derived(new Map(items.map((i) => [i.id, i])));
  const membersOf = (s: Stack) => s.ids.map((id) => itemById.get(id)).filter((i): i is Item => !!i && !i.deletedAt);
  /** Books on a shelf, counting each one inside a collection's stack (only those the filters show). */
  const bookCount = (list: Item[]) =>
    list.reduce((n, i) => {
      const s = stackAt.get(i.id);
      return n + (s ? s.ids.filter((id) => shownIdSet.has(id)).length : 1);
    }, 0);

  let openGroupId = $state<string | null>(null);
  let openOrigin = $state<DOMRect | null>(null);
  let groupView = $state<GroupView>();
  const openGroup = $derived(stacks.find((g) => g.id === openGroupId && !g.deletedAt) ?? null);
  async function showGroup(g: Group, el: HTMLElement) {
    openOrigin = el.getBoundingClientRect();
    openGroupId = g.id;
    await tick();
    await groupView?.show();
  }

  // --- Choosing things to group ---
  let selecting = $state(false);
  let chosen = $state<string[]>([]);
  let groupName = $state('');
  let groupMessage = $state('');
  const chosenItems = $derived(chosen.flatMap((id) => (stackAt.get(id) ? membersOf(stackAt.get(id)!) : itemById.get(id) ? [itemById.get(id)!] : [])));
  const chosenStacks = $derived([...new Set(chosen.map((id) => stackAt.get(id)?.group).filter((g): g is Group => !!g))]);
  const choose = (id: string) => (chosen = chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);

  // --- Right-click menu on a thing or a stack ---
  let menuAt = $state<{ id: string; stack: Stack | null; x: number; y: number } | null>(null);
  let menuEl = $state<HTMLUListElement>();
  async function openMenu(e: MouseEvent | PointerEvent, id: string, stack: Stack | null = null) {
    e.preventDefault();
    if (bookDrag || decorating) return; // a touch hold is a drag, not a menu
    menuAt = { id, stack, x: Math.min(e.clientX, window.innerWidth - 230), y: Math.min(e.clientY, window.innerHeight - 200) };
    await tick();
    menuEl?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  }
  function closeMenu() {
    const id = menuAt?.id;
    menuAt = null;
    if (id) document.querySelector<HTMLElement>(`[data-item="${CSS.escape(id)}"] .book`)?.focus();
  }
  function menuDo(action: () => void) {
    // Run it first: the menu's own values are gone once it closes.
    action();
    menuAt = null;
  }
  function menuKey(e: KeyboardEvent) {
    const list = [...(menuEl?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const i = list.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown') list[(i + 1) % list.length]?.focus();
    else if (e.key === 'ArrowUp') list[(i - 1 + list.length) % list.length]?.focus();
    else if (e.key === 'Escape') closeMenu();
    else if (e.key === 'Tab') return (menuAt = null);
    else return;
    e.preventDefault();
  }
  $effect(() => {
    if (!menuAt) return;
    const away = (ev: PointerEvent) => {
      if (!menuEl?.contains(ev.target as Node)) menuAt = null;
    };
    // Close when the page really moves away, not on the last bit of a scroll still settling.
    const y0 = window.scrollY;
    const gone = () => {
      if (Math.abs(window.scrollY - y0) > 60) menuAt = null;
    };
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('scroll', gone, true);
    window.addEventListener('resize', closeNow);
    return () => {
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('scroll', gone, true);
      window.removeEventListener('resize', closeNow);
    };
  });
  const closeNow = () => (menuAt = null);
  function selectSeveral(id: string) {
    decorating = false;
    selecting = true;
    if (!chosen.includes(id)) chosen = [...chosen, id];
  }

  async function makeGroup() {
    const list = chosenItems;
    if (list.length < 2) return;
    try {
      // Choosing a stack and other things combines them: the stack's group takes them in.
      const into = chosenStacks[0];
      const name = groupName.trim() || (into ? into.name : suggestName(list.map((i) => i.title)));
      if (into && chosenStacks.length === 1) await addToGroup(into.id, list.map((i) => i.id));
      else await createGroup(name, list.map((i) => i.id));
      groupMessage = `Made the collection “${name}” (${list.length}).`;
      chosen = [];
      groupName = '';
      selecting = false;
      onchanged();
    } catch {
      groupMessage = "Couldn't make that collection. Try again.";
    }
  }

  const groups = $derived.by(() => {
    const newestFirst = sorted(visible);
    if (groupBy === 'own') {
      // Your own shelves, in your order, empty ones included so things can be moved onto them.
      const own = layout.own;
      return own.shelves.map((sh) => ({
        key: sh.id,
        label: sh.name,
        list: newestFirst.filter((i) => ownShelfOf(own, i.id) === sh.id),
      }));
    }
    const map = new Map<string, Item[]>();
    const keyOf = (i: Item) =>
      groupBy === 'genre' ? genreShelf(i) : groupBy === 'year' ? i.dateFinished.slice(0, 4) : kindOf(i);
    for (const i of newestFirst) {
      const k = keyOf(i);
      map.set(k, [...(map.get(k) ?? []), i]);
    }
    const entries = [...map.entries()];
    if (groupBy === 'year') entries.sort((a, b) => b[0].localeCompare(a[0]));
    else if (groupBy === 'type') entries.sort((a, b) => KINDS.indexOf(a[0] as Kind) - KINDS.indexOf(b[0] as Kind));
    else entries.sort((a, b) => (a[0] === '' ? 1 : b[0] === '' ? -1 : bookCount(b[1]) - bookCount(a[1]) || a[0].localeCompare(b[0])));
    return entries.map(([key, list]) => ({
      key,
      label: groupBy === 'type' ? KIND_LABELS[key as Kind] : key || 'Not sorted yet',
      list,
    }));
  });

  function toggle(t: Kind) {
    types = types.includes(t) ? types.filter((x) => x !== t) : [...types, t];
  }

  // --- Decorating the shelves ---
  let decor = $state(moveToMainShelves(loadDecor(), (g) => mainGenre(g, loadCustomGenreList())));
  let decorating = $state(false);
  let target = $state<string | null>(null);
  let selected = $state<{ shelf: string; uid: string } | null>(null);
  let decorMessage = $state('');
  let settingsAsked = $state(0);

  // Decorations from another device: show them, or the next change here would undo them.
  $effect(() => {
    const arrived = () => (decor = moveToMainShelves(loadDecor(), (g) => mainGenre(g, loadCustomGenreList())));
    window.addEventListener(DECOR_ARRIVED, arrived);
    return () => window.removeEventListener(DECOR_ARRIVED, arrived);
  });

  $effect(() => {
    const snap = $state.snapshot(decor);
    if (!saveDecor(snap)) decorMessage = 'This device is out of room for more decorations. Try smaller or fewer photos.';
  });

  /** An id can't have spaces in it, or the shelf would have no name for a screen reader. */
  const shelfHeading = (key: string) => `sh-${encodeURIComponent(key || 'none')}`;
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

  // --- Rows: as many as fit across the screen, each standing on its own board ---
  let wallEl = $state<HTMLElement>();
  let wallWidth = $state(0);
  const slot = $derived(wallWidth < 600 ? 92 : 116);
  const GAP = 28;
  const cols = $derived(Math.max(shelfZoom.value > 1 ? 1 : 2, Math.floor((wallWidth / shelfZoom.value - 24 + GAP) / (slot + GAP)) || 2));

  // --- Only the backs, like a real bookcase, or the covers facing you. Remembered on this device. ---
  const LOOK_KEY = 'consumed.shelf.spines';
  let spines = $state(readLook());
  function readLook(): boolean {
    try { return localStorage.getItem(LOOK_KEY) === '1'; } catch { return false; }
  }
  function setSpines(on: boolean) {
    spines = on;
    try { localStorage.setItem(LOOK_KEY, on ? '1' : '0'); } catch { /* kept for now only */ }
  }
  const sizeOf = (i: Item) => spineSize(i, stackAt.has(i.id), wallWidth < 600);

  function rowsOf(list: Item[]): Item[][] {
    if (spines) return packRows(list, (i) => sizeOf(i).w, Math.max(120, wallWidth / shelfZoom.value - 26));
    const out: Item[][] = [];
    for (let i = 0; i < list.length; i += cols) out.push(list.slice(i, i + cols));
    return out.length ? out : [[]];
  }

  // --- Subgenres: each stands as its own small group on the genre's shelf, over its own shade ---
  const subOf = (i: Item) => (groupBy === 'genre' && i.genre?.trim() ? (subgenreOf(i.genre, custom) ?? '') : '');
  /** The genre's own things first, then each subgenre together, A to Z. Your order is kept inside each. */
  function bySub(list: Item[]): Item[] {
    if (groupBy !== 'genre') return list;
    const m = new Map<string, Item[]>();
    for (const i of list) m.set(subOf(i), [...(m.get(subOf(i)) ?? []), i]);
    return [...m.entries()].sort((a, b) => (a[0] === '' ? -1 : b[0] === '' ? 1 : collator.compare(a[0], b[0]))).flatMap(([, l]) => l);
  }
  /** The stretches of coloured edge under one board. */
  function edgesOf(row: Item[], genre: string): { sub: string; n: number; w: number; color: string }[] {
    if (groupBy !== 'genre' || !genre) return [];
    const out: { sub: string; n: number; w: number; color: string }[] = [];
    for (const i of row) {
      const sub = subOf(i);
      const last = out.at(-1);
      const w = spines ? sizeOf(i).w + SPINE_GAP : 0;
      if (last && last.sub === sub) {
        last.n++;
        last.w += w;
      } else out.push({ sub, n: 1, w, color: genreColor(sub || genre, custom) });
    }
    return out;
  }

  // --- Moving books, films and everything else along the shelves ---
  /**
   * Dragging a book. While decorating it moves it along the shelves; otherwise
   * ('join') it can be dropped onto a collection's stack to go into it.
   * On touch, 'join' starts only after holding still a moment, so the page still scrolls.
   */
  let bookDrag = $state<{ id: string; shelf: string; pointer: number; sx: number; sy: number; dx: number; dy: number; moved: boolean; mode: 'decor' | 'join'; armed: boolean; touch: boolean } | null>(null);
  /** The collection under a dragged book, lit up as the place it would go. */
  let dropGroup = $state<string | null>(null);
  /** …or a single thing under it: dropping there makes a new collection of the two. */
  let dropItem = $state<string | null>(null);
  let joinMessage = $state('');
  let joinTimer: ReturnType<typeof setTimeout> | null = null;
  let holdTimer: ReturnType<typeof setTimeout> | null = null;
  let justDragged = false;

  function say(m: string) {
    joinMessage = m;
    if (joinTimer) clearTimeout(joinTimer);
    joinTimer = setTimeout(() => (joinMessage = ''), 3500);
  }

  function groupUnder(x: number, y: number, self: string): string | null {
    const el = document.elementsFromPoint(x, y).map((n) => (n as HTMLElement).closest<HTMLElement>('[data-group]')).find(Boolean);
    const g = el?.dataset.group ?? null;
    return g && g !== stackAt.get(self)?.group.id ? g : null;
  }

  function itemUnder(x: number, y: number, self: string): string | null {
    const el = document.elementsFromPoint(x, y).map((n) => (n as HTMLElement).closest<HTMLElement>('[data-solo]')).find(Boolean);
    const id = el?.dataset.solo ?? null;
    return id && id !== self ? id : null;
  }

  function cancelBookDrag() {
    if (holdTimer) clearTimeout(holdTimer);
    holdTimer = null;
    bookDrag = null;
    dropGroup = null;
    dropItem = null;
  }

  /** One thing dropped on another: they become a collection (or the thing joins the dragged stack). */
  async function joinItem(dragged: string, onto: string) {
    const target = itemById.get(onto);
    if (!target) return;
    const own = stackAt.get(dragged)?.group;
    try {
      if (own) {
        await addToGroup(own.id, [onto]);
        say(`Added “${target.title}” to “${own.name}”.`);
      } else {
        const first = itemById.get(dragged);
        const name = suggestName([target.title, first?.title ?? '']);
        await createGroup(name, [onto, dragged]);
        say(`Made the collection “${name}”.`);
      }
      onchanged();
    } catch {
      say("Couldn't make that collection. Try again.");
    }
  }

  // While a touch drag is under way the page mustn't scroll beneath it.
  $effect(() => {
    const stop = (ev: TouchEvent) => {
      if (bookDrag?.mode === 'join' && bookDrag.armed) ev.preventDefault();
    };
    window.addEventListener('touchmove', stop, { passive: false });
    return () => window.removeEventListener('touchmove', stop);
  });

  async function joinGroup(dragged: string, into: string) {
    const target = stacks.find((g) => g.id === into);
    if (!target) return;
    const own = stackAt.get(dragged);
    try {
      // Only part of a collection was dragged: only that part moves.
      if (own?.part) await addToGroup(into, own.ids);
      else if (own) await combineGroups(into, own.group.id);
      else await addToGroup(into, [dragged]);
      say(own?.part ? `Moved ${membersOf(own).length} from “${own.group.name}” to “${target.name}”.` : own ? `Put “${own.group.name}” into “${target.name}”.` : `Added “${itemById.get(dragged)?.title ?? 'it'}” to “${target.name}”.`);
      onchanged();
    } catch {
      say("Couldn't add that. Try again.");
    }
  }
  let moveMessage = $state('');

  function bookDown(e: PointerEvent, item: Item, shelf: string) {
    if (e.button !== 0 || selecting) return;
    const el = e.currentTarget as HTMLElement;
    if (decorating) {
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      bookDrag = { id: item.id, shelf, pointer: e.pointerId, sx: e.clientX, sy: e.clientY, dx: 0, dy: 0, moved: false, mode: 'decor', armed: true, touch: e.pointerType === 'touch' };
      selected = null;
      return;
    }
    const touch = e.pointerType === 'touch';
    bookDrag = { id: item.id, shelf, pointer: e.pointerId, sx: e.clientX, sy: e.clientY, dx: 0, dy: 0, moved: false, mode: 'join', armed: !touch, touch };
    if (touch) {
      holdTimer = setTimeout(() => {
        if (!bookDrag || bookDrag.id !== item.id) return;
        bookDrag.armed = true;
        bookDrag.moved = true;
        el.setPointerCapture(e.pointerId);
        navigator.vibrate?.(10);
      }, 300);
    }
  }

  function bookMove(e: PointerEvent) {
    if (!bookDrag || bookDrag.pointer !== e.pointerId) return;
    bookDrag.dx = e.clientX - bookDrag.sx;
    bookDrag.dy = e.clientY - bookDrag.sy;
    const far = Math.hypot(bookDrag.dx, bookDrag.dy) > 6;
    if (bookDrag.mode === 'join') {
      // A touch that moves before the hold is a scroll.
      if (!bookDrag.armed) {
        if (far) cancelBookDrag();
        return;
      }
      if (!bookDrag.moved && far) {
        bookDrag.moved = true;
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      }
      if (bookDrag.moved) {
        dropGroup = groupUnder(e.clientX, e.clientY, bookDrag.id);
        dropItem = dropGroup ? null : itemUnder(e.clientX, e.clientY, bookDrag.id);
      }
      return;
    }
    if (far) bookDrag.moved = true;
  }

  /** Where a dropped thing lands: the nearest spot on the board under the pointer. */
  function bookUp(e: PointerEvent) {
    if (!bookDrag || bookDrag.pointer !== e.pointerId) return;
    const d = bookDrag;
    const into = dropGroup;
    const onto = dropItem;
    cancelBookDrag();
    if (!d.moved) return;
    // Whatever the drag, it wasn't a tap: don't open the thing on release.
    justDragged = true;
    setTimeout(() => (justDragged = false), 0);
    if (d.mode === 'join') {
      // Held still and let go: the menu a right-click gives.
      if (d.touch && Math.hypot(d.dx, d.dy) < 10) return void openMenu(e, d.id, stackAt.get(d.id) ?? null);
      if (into) void joinGroup(d.id, into);
      else if (onto) void joinItem(d.id, onto);
      return;
    }
    const intoGroup = groupUnder(e.clientX, e.clientY, d.id);
    if (intoGroup) {
      void joinGroup(d.id, intoGroup);
      return;
    }
    const rowEl = document
      .elementsFromPoint(e.clientX, e.clientY)
      .map((el) => (el as HTMLElement).closest<HTMLElement>('.shelf-row'))
      .find(Boolean);
    const toShelf = rowEl?.dataset.shelf;
    if (!toShelf) return;
    // Between genre or year shelves nothing moves: the grouping decides those.
    if (toShelf !== d.shelf && groupBy !== 'own') {
      moveMessage = 'To move things between shelves, choose Your own layout under View and filter.';
      return;
    }
    const slots = [...document.querySelectorAll<HTMLElement>(`.shelf-row[data-shelf="${CSS.escape(toShelf)}"] [data-item]`)]
      .filter((el) => el.dataset.item !== d.id);
    let to = slots.length;
    let best = Infinity;
    slots.forEach((el, i) => {
      const r = el.getBoundingClientRect();
      const dist = Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2));
      if (dist < best) {
        best = dist;
        to = e.clientX > r.left + r.width / 2 ? i + 1 : i;
      }
    });
    const ids = slots.map((el) => el.dataset.item!);
    if (toShelf !== d.shelf) current(decor).own.place[d.id] = toShelf.slice(4);
    moveInOrder(decor, toShelf, ids, d.id, to);
  }

  async function bookKey(e: KeyboardEvent, item: Item, shelf: string, ordered: Item[]) {
    if (!decorating) return;
    const i = ordered.findIndex((x) => x.id === item.id);
    const by = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' ? -cols : e.key === 'ArrowDown' ? cols : 0;
    if (!by) return;
    e.preventDefault();
    // Things stay in their own subgenre's group.
    const same = ordered.flatMap((x, n) => (subOf(x) === subOf(item) ? [n] : []));
    const to = Math.max(same[0] ?? 0, Math.min(same.at(-1) ?? ordered.length - 1, i + by));
    moveInOrder(decor, shelf, ordered.map((x) => x.id), item.id, to);
    moveMessage = `Moved ${item.title} to place ${to + 1} of ${ordered.length}.`;
    await tick();
    document.querySelector<HTMLElement>(`[data-item="${CSS.escape(item.id)}"] .book`)?.focus();
  }

  // --- Your own shelves ---
  let newShelfName = $state('');
  let renaming = $state<string | null>(null);

  function makeShelf() {
    const sh = addOwnShelf(decor, newShelfName || `Shelf ${layout.own.shelves.length + 1}`);
    newShelfName = '';
    if (sh) target = `own:${sh.id}`;
  }

  function startDecorating() {
    decorating = true;
    decorMessage = '';
  }

  function place(kind: string, shelf: string, at?: { x: number; y: number; row?: number }) {
    const def = decorById(kind);
    const piece = makePiece(kind, at ?? { x: 15 + Math.random() * 70, y: def?.hangs ? 2 : 97, row: 0 });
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

  function duplicate(shelf: string, uid: string) {
    selected = { shelf, uid };
    duplicateSelected();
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

</script>

{#if done.length === 0}
  <p class="empty">Nothing finished yet. When you mark something finished, it goes on your shelf.</p>
{:else}
  <section class="totals" aria-label="Totals">
    <p><strong>{shown.length}</strong> finished</p>
    {#if hasReading && sum.words}<p><strong>{bigNumber(sum.words)}</strong> words read</p>{/if}
    {#if hasWatching && sum.minutes}<p><strong>{hoursText(sum.minutes)}</strong> of films and series</p>{/if}
    <details class="about">
      <summary>About these numbers</summary>
      <p>Words are estimated from pages (250 a page) when there's no word count.{sum.unmeasured ? ` ${sum.unmeasured} without a length yet.` : ''}</p>
      {#if sum.audiobooks > 0}
        <label class="switch">
          <input type="checkbox" role="switch" bind:checked={includeAudio} />
          Count audiobooks as read ({sum.audiobooks})
        </label>
      {/if}
    </details>
  </section>

  <div class="search" role="search">
    <label for="shelf-q" class="visually-hidden">Search your shelf</label>
    <span class="glass" aria-hidden="true">⌕</span>
    <input
      id="shelf-q"
      type="search"
      bind:this={searchBox}
      bind:value={query}
      placeholder="Title, person, genre, collection…"
      autocomplete="off"
      enterkeyhint="search"
      onkeydown={(e) => { if (e.key === 'Escape' && query) { e.preventDefault(); query = ''; } }}
    />
    {#if query}
      <button type="button" class="clear" onclick={() => { query = ''; searchBox?.focus(); }} aria-label="Clear search">✕</button>
    {/if}
  </div>
  {#if searching}
    <p class="found" role="status">
      {#if shown.length}
        {shown.length} {shown.length === 1 ? 'match' : 'matches'} for “{query.trim()}”
      {:else}
        Nothing on your shelf matches “{query.trim()}”.
        <button type="button" class="link" onclick={() => { query = ''; searchBox?.focus(); }}>Clear search</button>
      {/if}
    </p>
  {/if}

  <div class="bar">
    <button type="button" class="decorate" aria-expanded={filtersOpen} aria-controls="shelf-filters" onclick={() => (filtersOpen = !filtersOpen)}>
      <span aria-hidden="true">⚲</span> View and filter{filterCount ? ` (${filterCount})` : ''}
    </button>
    <button type="button" class="decorate" aria-pressed={selecting} onclick={() => { selecting = !selecting; chosen = []; if (selecting) decorating = false; }}>
      <span aria-hidden="true">▦</span> {selecting ? 'Done' : 'Make a collection'}
    </button>
    <button type="button" class="decorate" aria-pressed={decorating} onclick={() => { selecting = false; if (decorating) decorating = false; else startDecorating(); }}>
      <span aria-hidden="true">✨</span> {decorating ? 'Done decorating' : 'Decorate'}
    </button>
    <button type="button" class="decorate" aria-pressed={spines} onclick={() => setSpines(!spines)}>
      <span aria-hidden="true">📚</span> Book spines
    </button>
    <ZoomButtons zoom={shelfZoom} what="shelf" />
  </div>
  {#if filterCount && !filtersOpen}
    <p class="f-sum" role="status">{shown.length} of {done.length} shown. <button type="button" class="link" onclick={clearFilters}>Clear filters</button></p>
  {/if}
  {#if missing.total}
    <p class="missing-line"><a href={routeHash.missing} onclick={(e) => { e.preventDefault(); navigate(routeHash.missing); }}>{missing.total} {missing.total === 1 ? 'thing is' : 'things are'} missing details</a></p>
  {/if}
  {#if sortBy !== 'mine' && decorating}
    <p class="hint">Dragging things into your own order works with Sort set to “Your arrangement”.</p>
  {/if}

  {#if filtersOpen}
    <div class="more-filters" id="shelf-filters" role="region" aria-label="View and filter">
      <div class="f-row">
        <label>
          <span>Shelves by</span>
          <select bind:value={groupBy}>
            <option value="genre">Genre</option>
            <option value="year">Year</option>
            <option value="type">Type</option>
            <option value="own">Your own layout</option>
          </select>
        </label>
        <label>
          <span>Sort</span>
          <select bind:value={sortBy}>
            {#each SORTS as so (so.id)}<option value={so.id}>{so.label}</option>{/each}
          </select>
        </label>
      </div>
      <div class="filters" role="group" aria-label="Show">
        <button type="button" class="chip" aria-pressed={types.length === 0} onclick={() => (types = [])}>All</button>
        {#each presentTypes as t (t)}
          <button type="button" class="chip" style:--chip={kindColor(t)} aria-pressed={types.includes(t)} onclick={() => toggle(t)}>
            <span aria-hidden="true">{types.includes(t) ? '✓' : KIND_ICONS[t]}</span>{KIND_LABELS[t]}
          </button>
        {/each}
      </div>
      {#if presentMoods.length}
        <fieldset>
          <legend>Mood</legend>
          <div class="f-chips">
            {#each presentMoods as m (m)}
              <button type="button" class="chip" aria-pressed={moods.includes(m)} onclick={() => (moods = moods.includes(m) ? moods.filter((x) => x !== m) : [...moods, m])}>
                <span aria-hidden="true">{MOOD_ICONS[m]}</span>{m}
              </button>
            {/each}
          </div>
        </fieldset>
      {/if}
      <div class="f-row">
        <label>
          <span>Rating</span>
          <select bind:value={minRating}>
            <option value={0}>Any</option>
            <option value={3}>★★★ and up</option>
            <option value={4}>★★★★ and up</option>
            <option value={5}>★★★★★ only</option>
          </select>
        </label>
        <label>
          <span>Status</span>
          <select bind:value={statusOnly}>
            <option value="">Finished and revisiting</option>
            <option value="finished">Finished</option>
            <option value="revisiting">Revisiting</option>
          </select>
        </label>
        {#if done.some((i) => i.audiobook)}
          <label>
            <span>Audiobooks</span>
            <select bind:value={audio}>
              <option value="">Included</option>
              <option value="only">Only audiobooks</option>
              <option value="none">Leave out</option>
            </select>
          </label>
        {/if}
        {#if done.some((i) => i.animated)}
          <label>
            <span>Animated</span>
            <select bind:value={anim}>
              <option value="">Included</option>
              <option value="only">Only animated</option>
              <option value="none">Leave out</option>
            </select>
          </label>
        {/if}
        {#if presentYears.length > 1}
          <label>
            <span>Year</span>
            <select bind:value={year}>
              <option value="">Any year</option>
              {#each presentYears as y (y)}<option value={y}>{y}</option>{/each}
            </select>
          </label>
        {/if}
      </div>
      <p class="f-sum" role="status">
        {shown.length} of {done.length} shown.
        {#if filterCount}<button type="button" class="link" onclick={clearFilters}>Clear filters</button>{/if}
      </p>
    </div>
  {/if}

  {#if decorating}
    <DecorPanel
      {decor}
      progress={decorProgress}
      {targetLabel}
      targetTheme={targetId ? layout.shelfThemes[targetId] : undefined}
      selected={selectedPiece}
      message={decorMessage}
      onadd={(kind) => targetId && place(kind, targetId)}
      ondrop={(kind, shelf, x, y, row) => {
        const def = decorById(kind);
        place(kind, shelf, { x, y: def?.hangs ? y : Math.min(98, y + 4), row });
      }}
      onpatch={patchSelected}
      onphoto={setPhoto}
      ontheme={setTheme}
      onthemeset={addThemeSet}
      onlayout={(name) => { decor.active = name; selected = null; }}
      onsaveas={(name) => { if (!saveLayoutAs(decor, name)) decorMessage = 'You can keep up to 12 layouts.'; }}
      ondeletelayout={(name) => { deleteLayout(decor, name); selected = null; }}
      onmotion={(on) => (decor.motion = on)}
      onroom={(room) => { if (room === 'evening') delete decor.room; else decor.room = room; }}
      {settingsAsked}
      ondone={() => { decorating = false; selected = null; }}
    />
  {/if}

  <div class="wall" bind:this={wallEl} bind:clientWidth={wallWidth} use:wheelZoom={{ zoom: shelfZoom, anchorOf: (t) => t.closest('li[data-item]') ?? t.closest('.shelf') ?? wallEl! }}>
  <div style:zoom={shelfZoom.value}>
  {#each searching ? groups.filter((x) => x.list.length) : groups as g (g.key)}
    {@const id = shelfId(g.key)}
    {@const th = themeFor(id)}
    {@const pieces = layout.shelves[id] ?? []}
    {@const ordered = bySub(sortBy === 'mine' ? applyOrder(g.list, layout.order[id]) : g.list)}
    {@const rows = rowsOf(ordered)}
    <section class="shelf" aria-labelledby={shelfHeading(g.key)}>
      <div class="shelf-head">
        {#if groupBy === 'own' && renaming === g.key}
          <form class="rename" onsubmit={(e) => { e.preventDefault(); renameOwnShelf(decor, g.key, String(new FormData(e.currentTarget).get('name') ?? '')); renaming = null; }}>
            <label class="visually-hidden" for={`rn-${g.key}`}>Shelf name</label>
            <input id={`rn-${g.key}`} name="name" value={g.label} maxlength="60" />
            <button type="submit" class="here">Save</button>
          </form>
        {:else}
          <h2 id={shelfHeading(g.key)}>{#if groupBy === 'genre' && g.key}<span class="g-dot" style:background={genreColor(g.key, custom)} aria-hidden="true"></span>{/if}{g.label} <span class="count">{bookCount(g.list)}</span></h2>
        {/if}
        <span class="head-tools">
          {#if groupBy === 'own' && decorating}
            <button type="button" class="here" onclick={() => (renaming = g.key)}>Rename</button>
            <button type="button" class="here icon" aria-label={`Move ${g.label} up`} onclick={() => moveOwnShelf(decor, g.key, -1)}>↑</button>
            <button type="button" class="here icon" aria-label={`Move ${g.label} down`} onclick={() => moveOwnShelf(decor, g.key, 1)}>↓</button>
            {#if layout.own.shelves.length > 1}
              <button type="button" class="here icon danger" aria-label={`Remove shelf ${g.label}; what's on it moves to the first shelf`} onclick={() => removeOwnShelf(decor, g.key)}>✕</button>
            {/if}
          {/if}
          {#if decorating}
            <button type="button" class="here" aria-pressed={targetId === id} onclick={() => (target = id)}>
              {targetId === id ? 'Adding here' : 'Add here'}
            </button>
          {/if}
        </span>
      </div>
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
      <div
        class="shelf-box"
        class:decorating
        class:spines
        class:target={decorating && targetId === id}
        style:--wall={th.wall}
        style:--wood={th.wood}
        style:--wood-dark={th.woodDark}
        style:--shelf-ink={th.ink}
        style:--light={th.light}
        style:--cols={cols}
        onclick={(e) => {
          if (decorating && !(e.target as HTMLElement).closest('.placed, .mini, .book')) {
            target = id;
            selected = null;
          }
        }}
      >
        {#if decor.motion && th.light !== 'rgb(255 255 255 / 0)'}
          <span class="dust" aria-hidden="true">{#each [0, 1, 2, 3, 4, 5, 6, 7] as d (d)}<i style:--d={d}></i>{/each}</span>
        {/if}
        {#each rows as rowItems, r (r)}
          {@const here = pieces.filter((p) => Math.min(p.row, rows.length - 1) === r)}
          {@const edges = edgesOf(rowItems, g.key)}
          <div class="shelf-row" class:coloured={edges.length > 0} data-shelf={id} data-row={r}>
            {#if edges.length}
              <div class="edges">
                {#each edges as e, k (k)}
                  <span class="edge" style:--n={e.n} style:width={spines ? `${e.w}px` : undefined} style:background-color={e.color} style:color={inkOn(e.color)} title={e.sub || undefined}>{#if e.sub}<span class="e-name">{e.sub}</span>{/if}</span>
                {/each}
              </div>
            {/if}
            <DecorLayer
              pieces={here}
              layer="back"
              shelf={id}
              row={r}
              editing={decorating}
              motion={decor.motion}
              selected={selected?.shelf === id ? selected.uid : null}
              onselect={(uid) => { selected = { shelf: id, uid }; target = id; }}
              onmove={(uid, patch) => updatePiece(decor, id, uid, patch)}
              onremove={(uid) => { removePiece(decor, id, uid); selected = null; }}
              onduplicate={(uid) => duplicate(id, uid)}
              onsettings={(uid) => { selected = { shelf: id, uid }; target = id; settingsAsked++; }}
            />
            <ul class="row">
              {#each rowItems as item (item.id)}
                {@const stack = stackAt.get(item.id)}
                {@const isChosen = chosen.includes(item.id)}
                <li
                  data-item={item.id}
                  class:dragging={bookDrag?.id === item.id && bookDrag.moved}
                  style:--dx={bookDrag?.id === item.id ? `${bookDrag.dx / shelfZoom.value}px` : undefined}
                  style:--dy={bookDrag?.id === item.id ? `${bookDrag.dy / shelfZoom.value}px` : undefined}
                >
                  {#if stack}
                    {@const ms = membersOf(stack)}
                    {@const coverOf = stack.group.cover ? null : (ms.find((m) => m.id === stack.group.coverFrom) ?? ms[0]) ?? null}
                    <button
                      type="button"
                      class="book stack-btn"
                      class:chosen={isChosen}
                      class:drop-here={dropGroup === stack.group.id}
                      data-group={stack.group.id}
                      aria-pressed={selecting ? isChosen : undefined}
                      style:--c={`var(--type-${(coverOf ?? item).type})`}
                      onclick={(e) => { if (justDragged) return; if (selecting) choose(item.id); else if (!decorating) void showGroup(stack.group, e.currentTarget); }}
                      oncontextmenu={(e) => openMenu(e, item.id, stack)}
                    ondragstart={(e) => e.preventDefault()}
                      onpointerdown={(e) => bookDown(e, item, id)}
                      onpointermove={bookMove}
                      onpointerup={bookUp}
                      onpointercancel={cancelBookDrag}
                      onkeydown={(e) => bookKey(e, item, id, ordered)}
                    >
                      {#if spines}
                      <Spine title={stack.group.name} type={(coverOf ?? item).type} seed={stack.group.id} cover={stack.group.cover ?? coverOf?.cover} size={sizeOf(item)} count={ms.length} />
                      {:else}
                      <span class="stack" aria-hidden="true">
                        {#each ms.filter((m) => m.id !== coverOf?.id).slice(0, 2) as b, k (b.id)}
                          <span class="behind" style:--k={k + 1}><MediaObject of={b} type={b.type} title={b.title} cover={b.cover} seed={b.id} /></span>
                        {/each}
                        <span class="front"><MediaObject of={coverOf ?? item} type={(coverOf ?? item).type} title={stack.group.name} cover={stack.group.cover ?? coverOf?.cover} seed={stack.group.id} /></span>
                        {#if !decorating && !selecting}
                          <span class="fan" style:--n={Math.min(ms.length, 6)}>
                            {#each ms.slice(0, 6) as f, k (f.id)}
                              <span class="fan-item" style:--k={k}><MediaObject of={f} type={f.type} title={f.title} cover={f.cover} seed={f.id} /></span>
                            {/each}
                          </span>
                        {/if}
                      </span>
                      {/if}
                      <span class="caption">{stack.group.name}</span>
                      <span class="visually-hidden">, {stack.part ? `${ms.length} of the ${stack.group.itemIds.length} in this collection` : `a collection of ${ms.length}`}: {ms.map((m) => m.title).join(', ')}.{selecting ? '' : stack.part ? ' Opens the whole collection.' : ' Opens the collection.'}</span>
                      {#if !spines}<span class="badge count-badge" class:digital={!PAPER.has((coverOf ?? item).type)} aria-hidden="true">{#if PAPER.has((coverOf ?? item).type)}{ms.length}{:else}{String(ms.length).padStart(3, '0')}{/if}</span>{/if}
                    </button>
                  {:else}
                  <a
                    class="book"
                    href={routeHash.item(item.id)}
                    style:--c={`var(--type-${item.type})`}
                    draggable="false"
                    data-solo={item.id}
                    class:chosen={isChosen}
                    class:drop-here={dropItem === item.id}
                    onclick={(e) => { e.preventDefault(); if (justDragged) return; if (selecting) choose(item.id); else if (!decorating) onopen(item); }}
                    oncontextmenu={(e) => openMenu(e, item.id)}
                    ondragstart={(e) => e.preventDefault()}
                    onpointerdown={(e) => bookDown(e, item, id)}
                    onpointermove={bookMove}
                    onpointerup={bookUp}
                    onpointercancel={cancelBookDrag}
                    onkeydown={(e) => bookKey(e, item, id, ordered)}
                  >
                    {#if spines}
                      <Spine title={item.title} by={item.creator} type={item.type} seed={item.id} cover={item.cover} size={sizeOf(item)} />
                    {:else if item.type !== 'book' || isManga(item)}
                      <!-- Everything that isn't a book stands as its own object: tapes, cartridges, cassettes, records… -->
                      <span class="thing"><MediaObject of={item} type={item.type} title={item.title} cover={item.cover} seed={item.id} /></span>
                    {:else if item.cover}
                      <span class="art"><Cover cover={item.cover} type={item.type} /></span>
                    {:else}
                      <span class="spine" aria-hidden="true"><span class="s-icon">{TYPE_ICONS[item.type]}</span><span class="s-title">{item.title}</span></span>
                    {/if}
                    <span class="caption">{item.title}</span>
                    {#if selecting}<span class="visually-hidden">{isChosen ? ', chosen' : ''}. Tap to {isChosen ? 'leave it out' : 'choose it'}.</span>{/if}
                    {#if decorating}<span class="visually-hidden">. Drag, or use the arrow keys, to move it.</span>{/if}
                    {#if item.audiobook}<span class="badge">🎧<span class="visually-hidden"> audiobook</span></span>{/if}
                  </a>
                  {/if}
                </li>
              {/each}
              {#if rowItems.length === 0}
                <li class="empty-board">{decorating ? 'Drag things here' : 'Nothing on this shelf yet'}</li>
              {/if}
            </ul>
            <DecorLayer
              pieces={here}
              layer="front"
              shelf={id}
              row={r}
              editing={decorating}
              motion={decor.motion}
              selected={selected?.shelf === id ? selected.uid : null}
              onselect={(uid) => { selected = { shelf: id, uid }; target = id; }}
              onmove={(uid, patch) => updatePiece(decor, id, uid, patch)}
              onremove={(uid) => { removePiece(decor, id, uid); selected = null; }}
              onduplicate={(uid) => duplicate(id, uid)}
              onsettings={(uid) => { selected = { shelf: id, uid }; target = id; settingsAsked++; }}
            />
          </div>
        {/each}
        <LightLayer {pieces} room={decor.room ?? 'evening'} motion={decor.motion} layoutKey={`${cols} ${rows.length} ${decorating} ${shelfZoom.value} ${spines}`} />
      </div>
    </section>
  {/each}
  </div>
  </div>

  {#if groupBy === 'own' && decorating}
    <form class="new-shelf" onsubmit={(e) => { e.preventDefault(); makeShelf(); }}>
      <label for="new-shelf">New shelf</label>
      <input id="new-shelf" bind:value={newShelfName} maxlength="60" placeholder="Comfort reads" />
      <button type="submit" class="here">Add shelf</button>
    </form>
  {/if}
  <p class="visually-hidden" role="status">{moveMessage}</p>
  <p class="join-toast" class:show={!!joinMessage} role="status">{joinMessage}</p>
  {#if groupMessage}<p class="hint" role="status">{groupMessage}</p>{/if}

  {#if menuAt}
    {@const m = menuAt}
    {@const it = itemById.get(m.id)}
    {@const picked = chosen.includes(m.id)}
    <ul class="shelf-menu" role="menu" aria-label={`Actions for ${m.stack?.group.name ?? it?.title ?? 'this'}`} bind:this={menuEl} onkeydown={menuKey} style:left={`${m.x}px`} style:top={`${m.y}px`}>
      {#if !selecting}
        <li role="none"><button type="button" role="menuitem" tabindex="-1" onclick={() => menuDo(() => { const el = document.querySelector<HTMLElement>(`[data-item="${CSS.escape(m.id)}"] .book`); if (m.stack && el) void showGroup(m.stack.group, el); else if (it) onopen(it); })}>{m.stack ? 'Open collection' : 'Open'}</button></li>
        <li role="none"><button type="button" role="menuitem" tabindex="-1" onclick={() => menuDo(() => selectSeveral(m.id))}>Select several…</button></li>
      {:else}
        <li role="none"><button type="button" role="menuitem" tabindex="-1" onclick={() => menuDo(() => choose(m.id))}>{picked ? 'Leave this out' : 'Choose this too'}</button></li>
        {#if chosenItems.length >= 2 || (!picked && chosen.length >= 1)}
          <li role="none"><button type="button" role="menuitem" tabindex="-1" onclick={() => menuDo(() => { if (!picked) choose(m.id); void makeGroup(); })}>{chosenStacks.length ? 'Put together in one collection' : 'Make a collection'} ({picked ? chosenItems.length : chosenItems.length + (m.stack ? membersOf(m.stack).length : 1)})</button></li>
        {/if}
        <li role="none"><button type="button" role="menuitem" tabindex="-1" onclick={() => menuDo(() => { selecting = false; chosen = []; })}>Stop selecting</button></li>
      {/if}
    </ul>
  {/if}

  {#if selecting}
    <div class="group-bar" role="region" aria-label="Make a collection">
      {#if chosenItems.length < 2}
        <p>Tap the things that belong together{chosenItems.length === 1 ? ', and one more' : ''}. Tap a collection to add to it.</p>
      {:else}
        <p>{chosenItems.length} chosen{chosenStacks.length ? `, including ${chosenStacks.map((g) => `“${g.name}”`).join(' and ')}` : ''}.</p>
        <form onsubmit={(e) => { e.preventDefault(); void makeGroup(); }}>
          {#if chosenStacks.length !== 1}
            <label class="visually-hidden" for="new-group-name">Name for the collection</label>
            <input id="new-group-name" bind:value={groupName} placeholder={suggestName(chosenItems.map((i) => i.title))} maxlength="120" />
          {/if}
          <button type="submit" class="primary">{chosenStacks.length === 1 ? `Add to “${chosenStacks[0]!.name}”` : chosenStacks.length > 1 ? 'Put together in one collection' : 'Make the collection'}</button>
        </form>
      {/if}
      <button type="button" class="link" onclick={() => { selecting = false; chosen = []; }}>Cancel</button>
    </div>
  {/if}

  {#if openGroup}
    <GroupView
      bind:this={groupView}
      group={openGroup}
      {items}
      groups={stacks}
      origin={openOrigin}
      onopen={(i) => { openGroupId = null; onopen(i); }}
      onclose={() => (openGroupId = null)}
      {onchanged}
    />
  {/if}
  {#if moveMessage && !moveMessage.startsWith('Moved')}<p class="hint">{moveMessage}</p>{/if}
{/if}

<style>
  .empty {
    color: var(--text-muted);
  }

  .totals {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0 var(--space-4);
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .totals p {
    margin: 0;
  }

  .totals strong {
    color: var(--text);
    font-family: var(--font-serif, Georgia, serif);
    font-size: var(--text-lg);
  }

  .about[open] {
    flex-basis: 100%;
  }

  .about summary {
    display: inline-flex;
    align-items: center;
    min-height: var(--target);
    text-decoration: underline;
    cursor: pointer;
  }

  .missing-line {
    margin: 0 0 var(--space-3);
    font-size: var(--text-sm);
  }

  .missing-line a {
    display: inline-flex;
    align-items: center;
    min-height: var(--target);
    color: var(--text-muted);
  }

  .hint {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .hint:empty {
    display: none;
  }

  .switch {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--target);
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

  .search {
    position: relative;
    display: flex;
    align-items: center;
    margin-top: var(--space-4);
  }

  .glass {
    position: absolute;
    left: var(--space-3);
    color: var(--text-muted);
    font-size: 1.25rem;
    pointer-events: none;
  }

  .search input {
    width: 100%;
    min-height: var(--target);
    padding: var(--space-2) var(--target) var(--space-2) calc(var(--space-3) + 1.5rem);
    border: 1px solid var(--border);
    border-radius: var(--radius-pill);
    background: var(--surface);
  }

  .search input::-webkit-search-cancel-button {
    display: none;
  }

  .clear {
    position: absolute;
    right: 0;
    width: var(--target);
    height: var(--target);
    border: 0;
    border-radius: var(--radius-pill);
    background: transparent;
    color: var(--text-muted);
  }

  .found {
    margin: var(--space-2) 0 0;
    color: var(--text-muted);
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
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    margin: var(--space-3) 0;
  }

  select {
    min-height: var(--target);
    padding: 0 var(--space-2);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--bg);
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
    color: var(--accent-text);
  }

  /* A little room: a wall, a wooden board, light falling from the top left. */
  .shelf-box {
    position: relative;
    isolation: isolate;
    padding-bottom: 0.2rem;
    border-radius: 0.6rem 0.6rem 0.3rem 0.3rem;
    background:
      radial-gradient(120% 90% at 12% 0%, var(--light), transparent 60%),
      repeating-linear-gradient(90deg, rgb(0 0 0 / 0.018) 0 2px, transparent 2px 7px),
      var(--wall);
    color: var(--shelf-ink);
    box-shadow: inset 0 10px 18px -12px rgb(0 0 0 / 0.35);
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

  /* One board of the cupboard: a row of things standing on a wooden plank. */
  .shelf-row {
    position: relative;
    padding: 2.2rem 0.75rem 0;
    margin-bottom: 1.1rem;
  }

  .shelf-row:first-child {
    padding-top: 2.8rem;
  }

  .shelf-row::after {
    content: '';
    position: absolute;
    left: -0.4rem;
    right: -0.4rem;
    bottom: -0.95rem;
    z-index: 1;
    height: 0.95rem;
    border-radius: 0.2rem;
    background:
      repeating-linear-gradient(90deg, rgb(255 255 255 / 0.06) 0 1px, transparent 1px 13px),
      linear-gradient(180deg, var(--wood) 0 55%, var(--wood-dark) 100%);
    box-shadow: 0 6px 10px -4px rgb(0 0 0 / 0.45);
    pointer-events: none;
  }

  /* A genre's shelf: the front edge is its colour, a shade for each subgenre, with the name on it. */
  .shelf-row.coloured {
    margin-bottom: 1.6rem;
  }

  /* ---------- Only the backs: things stand close together, each as thick as it is ---------- */
  .spines {
    --decor-size: 1.25;
  }

  .spines .row {
    display: flex;
    align-items: flex-end;
    gap: 3px;
    padding-bottom: 0;
  }

  .spines .row > li:not(.empty-board) {
    flex: none;
  }

  .spines .edges {
    display: flex;
    gap: 0;
  }

  .spines .edge {
    flex: none;
    margin: 0;
  }

  .spines .caption {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  .spines .badge {
    top: 0.2rem;
    left: 50%;
    transform: translateX(-50%);
  }

  .spines .book:hover {
    transform: translateY(-8px);
  }

  @media (prefers-reduced-motion: no-preference) {
    .spines .book {
      transition: transform 0.15s ease;
    }
  }

  /* In lamplight the boards end with the shelf, where the light does. */
  .shelf-box:has(> :global(.light)) .shelf-row::after {
    left: 0;
    right: 0;
  }

  .shelf-row.coloured::after {
    bottom: -1.45rem;
    height: 1.45rem;
  }

  .edges {
    position: absolute;
    right: 0.75rem;
    bottom: -1.45rem;
    left: 0.75rem;
    z-index: 2;
    display: grid;
    grid-template-columns: repeat(var(--cols, 4), minmax(0, 1fr));
    gap: 0 28px;
    height: 1.45rem;
    pointer-events: none;
  }

  .edge {
    grid-column: span var(--n);
    display: flex;
    align-items: center;
    justify-content: center;
    min-width: 0;
    margin: 0 -11px;
    padding: 0 0.35rem;
    border-radius: 0.2rem;
    background-image: linear-gradient(180deg, rgb(255 255 255 / 0.18) 0 2px, transparent 2px calc(100% - 3px), rgb(0 0 0 / 0.16) calc(100% - 3px));
    font-size: 0.8rem;
    font-weight: 700;
    line-height: 1;
  }

  .e-name {
    overflow: hidden;
    padding-block: 0.15rem;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .g-dot {
    display: inline-block;
    width: 0.8rem;
    height: 0.8rem;
    margin-right: 0.5rem;
    border-radius: 50%;
    box-shadow: 0 0 0 1px rgb(0 0 0 / 0.2);
  }

  .row {
    position: relative;
    z-index: 1;
    display: grid;
    grid-template-columns: repeat(var(--cols, 4), minmax(0, 1fr));
    align-items: end;
    gap: 0 28px;
    min-height: 6rem;
    margin: 0;
    padding: 0 0 0.35rem;
    list-style: none;
  }

  .row > li.dragging {
    z-index: 10;
    transform: translate(var(--dx, 0), var(--dy, 0)) scale(1.06);
    filter: drop-shadow(0 12px 14px rgb(0 0 0 / 0.35));
    pointer-events: none;
  }

  .book {
    -webkit-touch-callout: none;
    user-select: none;
    -webkit-user-select: none;
  }

  /* The browser's own image dragging would cancel ours. */
  .book :global(img) {
    -webkit-user-drag: none;
  }

  /* The collection a dragged book would go into. */
  .stack-btn.drop-here,
  a.book.drop-here {
    outline: 3px dashed var(--accent);
    outline-offset: 6px;
    border-radius: 6px;
    transform: scale(1.06);
    transition: transform 0.15s ease;
  }

  .shelf-menu {
    position: fixed;
    z-index: 40;
    min-width: 13rem;
    margin: 0;
    padding: var(--space-1);
    list-style: none;
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
    box-shadow: var(--shadow);
  }

  .shelf-menu button {
    display: block;
    width: 100%;
    min-height: var(--target);
    padding: 0 var(--space-3);
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--text);
    text-align: left;
    font-weight: 500;
    cursor: pointer;
  }

  .shelf-menu button:hover,
  .shelf-menu button:focus-visible {
    background: var(--surface-2);
  }

  .join-toast {
    position: fixed;
    left: 50%;
    bottom: calc(var(--bar-h) + var(--space-3));
    z-index: 30;
    max-width: min(30rem, calc(100vw - 2rem));
    padding: var(--space-2) var(--space-4);
    border-radius: var(--radius-pill);
    background: var(--text);
    color: var(--bg);
    font-size: var(--text-sm);
    transform: translate(-50%, 1rem);
    opacity: 0;
    pointer-events: none;
    transition: opacity 0.2s ease, transform 0.2s ease;
  }

  .join-toast.show {
    opacity: 1;
    transform: translate(-50%, 0);
  }

  @media (prefers-reduced-motion: reduce) {
    .join-toast, .stack-btn.drop-here, a.book.drop-here { transition: none; }
  }

  .shelf-box.decorating .book {
    cursor: grab;
    touch-action: none;
  }

  .empty-board {
    grid-column: 1 / -1;
    align-self: center;
    color: var(--text-muted);
    font-size: var(--text-sm);
    font-style: italic;
    text-align: center;
  }

  .head-tools {
    display: inline-flex;
    flex-wrap: wrap;
    gap: var(--space-1);
  }

  .here.icon {
    min-width: var(--target);
    padding: 0;
  }

  .here.danger {
    color: var(--danger, #b3261e);
  }

  .rename,
  .new-shelf {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }

  .new-shelf {
    margin: var(--space-4) 0;
  }

  .rename input,
  .new-shelf input {
    min-height: var(--target);
    padding: 0 var(--space-2);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface);
    color: var(--text);
    font: inherit;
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

  /* ---------- Everything else, as its object ---------- */
  .thing {
    display: flex;
    flex: 1;
    align-items: flex-end;
  }

  .book:hover .thing {
    transform: translateY(-4px);
  }

  @media (prefers-reduced-motion: no-preference) {
    .thing {
      transition: transform 0.2s ease;
    }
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

  .more-filters {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    margin: 0 0 var(--space-4);
    padding: var(--space-3) var(--space-4);
    border-radius: var(--radius-md);
    background: var(--surface-2);
  }

  .more-filters fieldset {
    margin: 0;
    padding: 0;
    border: 0;
  }

  .more-filters legend,
  .f-row label span {
    margin-bottom: 0.25rem;
    font-size: var(--text-sm);
    font-weight: 700;
  }

  .f-chips {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
  }

  .f-row {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
  }

  .f-row label {
    display: flex;
    flex-direction: column;
  }

  .f-row select {
    min-height: var(--target);
  }

  .f-sum {
    margin: 0;
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  /* ---------- Groups: a stack, fanning out on hover ---------- */
  .stack-btn {
    padding: 0;
    border: 0;
    background: none;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }

  .stack {
    position: relative;
    display: flex;
    flex: 1;
    align-items: flex-end;
  }

  .stack .front {
    position: relative;
    z-index: 2;
    display: flex;
    align-items: flex-end;
    width: 100%;
  }

  /* The others peek out from behind, like cards behind a folder. */
  .stack .behind {
    position: absolute;
    inset: auto 0 0 0;
    z-index: calc(2 - var(--k));
    display: flex;
    align-items: flex-end;
    transform: translate(calc(var(--k) * 7%), calc(var(--k) * -5%)) rotate(calc(var(--k) * 3deg)) scale(calc(1 - var(--k) * 0.05));
    transform-origin: 50% 100%;
    filter: brightness(0.92);
  }

  /* How many are in a collection: a ribbon bookmark tucked into the top of the stack. */
  .badge.count-badge {
    left: auto;
    right: 14%;
    top: -0.55rem;
    z-index: 3;
    display: flex;
    align-items: flex-start;
    justify-content: center;
    min-width: 1.35rem;
    height: 2.3rem;
    padding: 0.3rem 0.2rem 0;
    border-radius: 2px 2px 0 0;
    background: linear-gradient(90deg, #a3202c, #d23a44 45%, #b0242f);
    color: #fff;
    font-size: 0.75rem;
    font-weight: 800;
    line-height: 1;
    text-shadow: 0 1px 1px rgb(0 0 0 / 0.35);
    clip-path: polygon(0 0, 100% 0, 100% 100%, 50% 78%, 0 100%);
    filter: drop-shadow(0 1px 1px rgb(0 0 0 / 0.3));
  }

  /* Films, series, games, music: a glowing counter like a VCR's tape counter. */
  .badge.count-badge.digital {
    right: 8%;
    top: -0.45rem;
    align-items: center;
    min-width: 0;
    height: auto;
    padding: 0.18rem 0.32rem;
    border: 1px solid #3a3a42;
    border-radius: 3px;
    background: linear-gradient(180deg, #1d1e22, #08090b);
    color: #7dff9a;
    font-family: 'Consolas', 'Courier New', ui-monospace, monospace;
    font-size: 0.72rem;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-shadow: 0 0 4px rgb(90 255 130 / 0.85);
    clip-path: none;
    box-shadow: inset 0 0 4px rgb(0 0 0 / 0.8), 0 1px 3px rgb(0 0 0 / 0.4);
    filter: none;
  }

  /* On hover, what's inside rises out of the stack in a fan. */
  .fan {
    position: absolute;
    left: 50%;
    bottom: 75%;
    z-index: 5;
    width: 0;
    height: 0;
    pointer-events: none;
  }

  .fan-item {
    position: absolute;
    left: 0;
    bottom: 0;
    display: flex;
    align-items: flex-end;
    width: 70px;
    opacity: 0;
    transform: translate(-50%, 30%) scale(0.4);
    transform-origin: 50% 100%;
    filter: drop-shadow(0 6px 10px rgb(0 0 0 / 0.25));
  }

  @media (hover: hover) {
    .stack-btn:hover .fan-item,
    .stack-btn:focus-visible .fan-item {
      --off: calc(var(--k) - (var(--n) - 1) / 2);
      opacity: 1;
      transform:
        translate(calc(-50% + var(--off) * 62px), calc(-20px - (2.2 - var(--off) * var(--off) * 0.18) * 12px))
        rotate(calc(var(--off) * 7deg));
    }

    /* Everything else steps back while a group is open in your hand. */
    .wall:not(:has(.spines)):has(.stack-btn:hover) .row > li:not(:has(.stack-btn:hover)) {
      opacity: 0.4;
    }
  }

  @media (prefers-reduced-motion: no-preference) {
    .fan-item {
      transition: transform 0.35s cubic-bezier(0.2, 0.9, 0.25, 1.15), opacity 0.25s ease;
      transition-delay: calc(var(--k) * 35ms);
    }

    .row > li {
      transition: opacity 0.25s ease;
    }
  }

  /* Chosen for grouping. */
  .book.chosen {
    outline: 3px solid var(--accent);
    outline-offset: 4px;
    border-radius: var(--radius-sm);
  }

  .group-bar {
    position: sticky;
    bottom: calc(var(--bar-h) + var(--space-2));
    z-index: 20;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
    margin-top: var(--space-3);
    padding: var(--space-2) var(--space-4);
    border-radius: var(--radius-lg);
    background: var(--surface);
    box-shadow: 0 6px 24px rgb(0 0 0 / 0.2);
  }

  .group-bar p {
    flex: 1 1 14rem;
    margin: 0;
    font-size: var(--text-sm);
  }

  .group-bar form {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .group-bar input {
    min-height: var(--target);
    padding: 0 var(--space-2);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    color: var(--text);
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
