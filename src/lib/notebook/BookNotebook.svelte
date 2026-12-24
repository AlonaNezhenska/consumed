<script lang="ts">
  import { flushSync, onDestroy, onMount, tick, untrack } from 'svelte';
  import { saveNotebook } from '../db';
  import { newId, type Item } from '../model';
  import { ImageError, cropPhoto, turnPhoto, type CroppedPhoto } from '../image';
  import BlockTools from './BlockTools.svelte';
  import Book from './Book.svelte';
  import ColorDots from './ColorDots.svelte';
  import NotebookSettings from './NotebookSettings.svelte';
  import PageCanvas from './PageCanvas.svelte';
  import PageOverview from './PageOverview.svelte';
  import PhotoCrop from './PhotoCrop.svelte';
  import ReadPage from './ReadPage.svelte';
  import type { Marks } from './TextBox.svelte';
  import { History, copyBlock, type Step } from './history';
  import {
    PAGE_LIMITS, PENS, PEN_LABELS, STICKERS,
    blankPage, duplicatePage, facing, firstPage, isEmptyPage, isUnused, newImage, newSticker, penHex, photoPage, placeCropped, plainText, quarterTurn, turnedPhoto, textAt, textPages,
    type Block, type ImageBlock, type Page, type Pen, type ReadPiece,
  } from './page';
  import { NONE, copyPicked, countLabel, everything, heldClip, holdClip, howMany, paste, removePicked, whyNot, type Clip, type Picked } from './picked';
  import { WHOLE, type Rect } from './photoCrop';
  import { changeSettings, lastTextStyle, rememberTextStyle, settingsOf, type NotebookSettings as Settings } from './settings';

  /**
   * One item's notebook, to write in. What you see is the notebook and one small
   * bar; everything else shows only when it's about something you've picked.
   */
  interface Props {
    item: Item;
    start?: number;
    onsaved: () => void;
    onback: () => void;
  }
  let { item, start = 0, onsaved, onback }: Props = $props();

  let pages = $state<Page[]>(untrack(() => (item.notebook?.length ? structuredClone($state.snapshot(item.notebook)) : [firstPage(item)])));
  let index = $state(untrack(() => Math.min(start, pages.length - 1)));
  let selected = $state<string | null>(null);
  let editing = $state<string | null>(null);
  let marks = $state<Marks | null>(null);

  /** Drawing is the only mode; otherwise you pick things up and write. */
  let drawing = $state(false);
  let erasing = $state(false);
  let pen = $state<Pen>('ink');
  let penSize = $state(4);

  /** Several things at once: `picking` while choosing them, on the page `pickedOn`. */
  let picking = $state(false);
  let picked = $state.raw<Picked>(NONE);
  let pickedOn = $state('');
  let clip = $state.raw<Clip | null>(heldClip());
  /** The Paste button above the bar, from copying until it's used or put away. */
  let offerPaste = $state(!!heldClip());
  let moving = $state(false);

  let panel = $state<'photo' | 'sticker' | 'add' | null>(null);
  let overview = $state<'pages' | 'search' | null>(null);
  let settingsOpen = $state(false);
  let settings = $state(untrack(() => settingsOf(item.id)));

  const page = $derived(pages[index]!);
  const block = $derived(page?.blocks.find((b) => b.id === selected) ?? null);
  /** Two pages side by side: as chosen for this notebook, or else when it has two and there's room. */
  let screenWidth = $state(window.innerWidth);
  const pairs = $derived(settings.layout ? settings.layout === 'two' : screenWidth >= 768);
  const twoUp = $derived(pairs && (pages.length > 1 || settings.layout === 'two'));
  /** First page of what's on screen: the left page of a spread, or the page itself. */
  const viewBase = $derived(twoUp ? index - (index % 2) : index);
  const onScreen = (i: number) => (twoUp ? i === viewBase || i === viewBase + 1 : i === index);
  const topZ = () => Math.max(0, ...page.blocks.map((b) => b.z)) + 1;

  // --- Messages: one line above the bar, with Undo or the next step when there is one. ---
  let notice = $state<{ text: string; label?: string; run?: () => void } | null>(null);
  let noticeTimer: ReturnType<typeof setTimeout> | undefined;
  function say(text: string, label?: string, run?: () => void) {
    notice = { text, label, run };
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => (notice = null), run ? 12_000 : 4000);
  }

  // --- Saving: a moment after the last change, and when leaving. ---
  let saved = $state('');
  let timer: ReturnType<typeof setTimeout> | undefined;
  let dirty = false;
  /** What's stored, to notice when sync brings another version. */
  const lookOf = (ps: Page[] | undefined) => JSON.stringify(ps ?? [], (_, v: unknown) => (v instanceof Blob ? `${v.type}:${v.size}` : v));
  let stored = untrack(() => lookOf(item.notebook));
  let savedAt = untrack(() => item.updatedAt);
  let saving = false;

  // --- Undo ---
  const history = new History(untrack(() => pages));
  let canUndo = $state(false);
  let canRedo = $state(false);
  /** Goes up with every undo, so text being written is redrawn. */
  let version = $state(0);

  /**
   * Call after every change. `key` joins quick changes of one kind into one undo
   * step; `all` when more than the page you're on may have changed.
   */
  function changed(key?: string, all = false) {
    if (!history.record(pages, { key, only: all ? undefined : index })) return;
    notice = null; // it was about the change before
    [canUndo, canRedo] = [history.canUndo, history.canRedo];
    saveSoon();
  }
  function saveSoon() {
    dirty = true;
    saved = 'Saving…';
    clearTimeout(timer);
    timer = setTimeout(save, 600);
  }
  async function save() {
    if (!dirty) return;
    dirty = false;
    saving = true;
    const at = Date.now();
    try {
      stored = lookOf(await saveNotebook(item.id, $state.snapshot(pages) as Page[]));
      savedAt = at;
      saved = dirty ? 'Saving…' : 'Saved';
      onsaved();
    } catch {
      dirty = true;
      saved = 'Not saved';
      say('Couldn’t save your last change.', 'Try again', () => void save());
    } finally {
      saving = false;
    }
  }
  onDestroy(() => {
    clearTimeout(timer);
    clearTimeout(noticeTimer);
    if (editing) tidy(editing);
    void save();
  });

  function take(step: Step | null) {
    if (!step) return;
    pages = step.pages;
    index = step.index;
    if (selected && !page.blocks.some((b) => b.id === selected)) selected = null;
    if (editing && !page.blocks.some((b) => b.id === editing)) editing = null;
    picked = NONE;
    version += 1;
    notice = null;
    [canUndo, canRedo] = [history.canUndo, history.canRedo];
    saveSoon();
  }
  const undo = () => take(history.undo());
  const redo = () => take(history.redo());

  // Sync brought a newer copy while this one is open and saved: show it. Undo goes back.
  $effect(() => {
    const incoming = item.notebook;
    const at = item.updatedAt;
    untrack(() => {
      // Not over something being saved, and never an older copy than the one saved here.
      if (dirty || saving || at < savedAt || !incoming?.length) return;
      const look = lookOf(incoming);
      if (look === stored) return;
      stored = look;
      pages = structuredClone($state.snapshot(incoming)) as Page[];
      index = Math.min(index, pages.length - 1);
      selected = editing = null;
      picked = NONE;
      version += 1;
      history.record(pages);
      [canUndo, canRedo] = [history.canUndo, history.canRedo];
      say('Updated from your other device.');
    });
  });

  // --- Writing ---
  /** A box left empty isn't kept. */
  function tidy(id: string) {
    const p = pages.find((x) => x.blocks.some((b) => b.id === id));
    const b = p?.blocks.find((x) => x.id === id);
    if (!p || b?.kind !== 'text' || plainText(b.runs).trim()) return;
    p.blocks = p.blocks.filter((x) => x.id !== id);
    if (selected === id) selected = null;
    changed(`text:${id}`, true);
  }
  let wrote: string | null = null;
  $effect(() => {
    const now = editing;
    untrack(() => {
      if (wrote && wrote !== now) tidy(wrote);
      wrote = now;
      if (now) void tick().then(keepInView);
    });
  });

  function writeAt(x: number, y: number) {
    if (page.blocks.length >= PAGE_LIMITS.blocks) return full();
    const b = textAt(x, y, topZ(), { size: 3, ...lastTextStyle() });
    page.blocks.push(b); // counts as a change once something is written
    panel = null;
    drawing = false;
    selected = b.id;
    editing = b.id;
    flushSync(); // so a phone opens its keyboard for this tap
  }

  /** The Write button: below what's on the page already, if there's room. */
  function write() {
    const el = shell?.querySelector(`.pg-wrap[data-n="${index}"] .page`);
    const r = el?.getBoundingClientRect();
    const bottom = r ? Math.max(0, ...[...el!.querySelectorAll('.block')].map((b) => ((b.getBoundingClientRect().bottom - r.top) / r.height) * 100)) : 0;
    if (editing) editing = null;
    flushSync();
    writeAt(8, (bottom < 86 ? Math.max(6, bottom + 3) : 45) + 2.5);
  }

  function full() {
    say('This page is full.', 'New page', () => addBlank());
  }

  // --- Photos and stickers ---
  let hereInput = $state<HTMLInputElement>();
  let fullInput = $state<HTMLInputElement>();
  let scanInput = $state<HTMLInputElement>();
  const imagesIn = (ps: Page[]) => ps.reduce((n, p) => n + p.blocks.filter((b) => b.kind === 'image').length, 0);
  const tooManyPhotos = `A notebook can hold ${PAGE_LIMITS.images} photos.`;
  const tooManyPages = `A notebook can have ${PAGE_LIMITS.pages} pages.`;

  function filesOf(e: Event, most: number): File[] {
    const input = e.currentTarget as HTMLInputElement;
    const files = [...(input.files ?? [])].slice(0, most);
    input.value = '';
    panel = null;
    return files;
  }
  const problem = (err: unknown) => (err instanceof ImageError ? err.message : 'That photo couldn’t be added.');

  /** Photos next to what's on the page, small enough to fit. */
  async function addHere(e: Event) {
    const files = filesOf(e, 6);
    const on = page.id;
    for (const [i, file] of files.entries()) {
      if (imagesIn(pages) >= PAGE_LIMITS.images) return say(tooManyPhotos);
      try {
        const [photo] = await cropPhoto(file, [WHOLE], 1000);
        const at = pages.findIndex((p) => p.id === on);
        if (!photo || at < 0) return;
        index = at;
        if (page.blocks.length >= PAGE_LIMITS.blocks) return full();
        // At most half the page tall, and wholly inside it.
        const w = Math.round(Math.min(45, 50 / (photo.tall * 0.75)));
        const h = w * photo.tall * 0.75;
        const b = newImage(photo.image, { x: Math.min(92 - w, 24 + i * 8), y: Math.min(94 - h, 22 + i * 8), w, r: i % 2 ? 3 : -3, z: topZ() });
        page.blocks.push(b);
        drawing = false;
        editing = null;
        selected = b.id;
        changed();
      } catch (err) {
        say(problem(err));
      }
    }
  }

  /**
   * Photos as whole pages: on the page you're on if nothing of yours is on it
   * yet, otherwise on new pages after it. Says where the first is, and how many went in.
   */
  function placePages(photos: CroppedPhoto[], after: number): { first: number; put: number } {
    const empty = isUnused(pages[after]!, item);
    const first = empty ? after : after + 1;
    let put = 0;
    for (const photo of photos) {
      if (imagesIn(pages) >= PAGE_LIMITS.images) {
        say(tooManyPhotos);
        break;
      }
      const made = photoPage(photo.image, photo.tall);
      if (empty && !put) pages[after] = { ...made, id: pages[after]!.id };
      else if (pages.length >= PAGE_LIMITS.pages) {
        say(tooManyPages);
        break;
      } else pages.splice(first + put, 0, made);
      put += 1;
    }
    return { first, put };
  }

  async function addFull(e: Event) {
    const files = filesOf(e, 10);
    const on = page.id;
    const photos: CroppedPhoto[] = [];
    for (const file of files) {
      try {
        photos.push(...(await cropPhoto(file, [WHOLE], 1600)));
      } catch (err) {
        say(problem(err));
      }
    }
    const at = pages.findIndex((p) => p.id === on);
    if (photos.length && at >= 0) finishPages(photos, at);
  }

  function finishPages(photos: CroppedPhoto[], after: number, scanned = false) {
    drawing = false;
    selected = editing = null;
    const { first: at, put: n } = placePages(photos, after);
    if (!n) return;
    index = at;
    added(n, n === photos.length, scanned);
  }
  function added(n: number, all: boolean, scanned: boolean) {
    changed(undefined, true);
    const first = page.blocks[0];
    const text = n === 1 ? 'Added a page from your photo.' : `Added ${n} pages from your photos.`;
    if (scanned && first?.kind === 'image') say(text, 'Read the text', () => (reading = first.image));
    else if (all) say(text);
  }

  /**
   * Photos of an open notebook, side by side like the real one: on the two pages
   * on screen if nothing of yours is on them yet, otherwise on a new pair after them.
   */
  function placeSpreads(spreads: [CroppedPhoto, CroppedPhoto][]) {
    drawing = false;
    letGo();
    let at = index - (index % 2);
    let first = -1;
    let n = 0;
    for (const [l, r] of spreads) {
      const free = first < 0 && [pages[at], pages[at + 1]].every((p) => !p || isUnused(p, item));
      const gap = first < 0 && !free && !pages[at + 1] ? 1 : 0; // so the pair starts on a left page
      const more = free ? Math.max(0, at + 2 - pages.length) : 2 + gap;
      if (imagesIn(pages) + 2 > PAGE_LIMITS.images) { say(tooManyPhotos); break; }
      if (pages.length + more > PAGE_LIMITS.pages) { say(tooManyPages); break; }
      if (gap) pages.push(newPage());
      if (first < 0 && !free) at += 2;
      const made = facing(l, r).map((b) => ({ ...blankPage('plain'), blocks: [b] }));
      pages.splice(at, free ? 2 : 0, ...made);
      if (first < 0) first = at;
      at += 2;
      n += 2;
    }
    if (!n) return;
    index = first;
    added(n, n === spreads.length * 2, true);
  }

  // Page from photo: cropped to the page first, one photo at a time.
  let scans = $state.raw<File[]>([]);
  let scanAt = $state(0);
  let scanned: CroppedPhoto[][] = [];
  function pickScans(e: Event) {
    scanned = [];
    scanAt = 0;
    scans = filesOf(e, 10);
  }
  function nextScan() {
    if (scanAt + 1 < scans.length) return void (scanAt += 1);
    scans = [];
    if (!scanned.length) return;
    if (pairs && scanned.every((s) => s.length === 2)) placeSpreads(scanned as [CroppedPhoto, CroppedPhoto][]);
    else finishPages(scanned.flat(), index, true);
  }

  let cropping = $state<ImageBlock | null>(null);
  /** The photo is to go over two pages. */
  let spreading = $state(false);
  function cropped([photo, right]: CroppedPhoto[], part: Rect, quarters: number) {
    const id = cropping?.id;
    cropping = null;
    const at = page.blocks.findIndex((b) => b.id === id);
    const old = page.blocks[at];
    if (!photo || old?.kind !== 'image') return;
    if (right) return spreadOut(old.id, photo, right);
    const tall = (photo.tall * part.w) / part.h; // of the whole photo, as turned
    const from = quarters ? turnedPhoto(old, photo.image, quarters, quarters % 2 ? 1 / tall : tall) : old;
    page.blocks[at] = placeCropped(from, photo.image, part, tall);
    changed();
  }

  /** One photo over the two facing pages this page belongs to, under whatever else is on them. */
  function spreadOut(id: string, left: CroppedPhoto, right: CroppedPhoto) {
    const base = index - (index % 2);
    const other = pages[index === base ? base + 1 : base];
    if (imagesIn(pages) >= PAGE_LIMITS.images) return say(tooManyPhotos);
    if (!other && pages.length >= PAGE_LIMITS.pages) return say(tooManyPages);
    if (other && other.blocks.length >= PAGE_LIMITS.blocks) return say('The other page is full.');
    letGo();
    page.blocks = page.blocks.filter((b) => b.id !== id);
    if (!other) pages.push(newPage());
    for (const [i, photo] of facing(left, right).entries()) {
      const p = pages[base + i]!;
      // A page with only its title and cover makes way, as it does for a full-page photo.
      if (isUnused(p, item)) [p.blocks, p.paper] = [[], 'plain'];
      for (const b of p.blocks) b.z += 1;
      p.blocks.push(photo);
    }
    index = base;
    changed(undefined, true);
    say(`The photo is on pages ${base + 1} and ${base + 2}.`, 'Undo', undo);
  }

  /** Tilts a photo. Past 45° the picture itself is turned a quarter, so it can go all the way round. */
  let turns = Promise.resolve();
  function turnBy(by: number) {
    const [on, id] = [page.id, selected];
    const find = () => pages.find((p) => p.id === on)?.blocks.find((b): b is ImageBlock => b.id === id && b.kind === 'image');
    // One after another, so quick taps all count.
    turns = turns.then(async () => {
      const b = find();
      if (!b) return;
      const r = b.r + by;
      if (Math.abs(r) <= 45) b.r = r;
      else {
        const q = Math.sign(r);
        const was = b.image;
        const { image, tall } = await turnPhoto(was, q, 1600);
        const now = find();
        if (now?.image !== was) return; // undone or changed meanwhile
        Object.assign(now, quarterTurn(now, 1 / tall), { image, r: r - 90 * q });
      }
      changed(`turn:${id}`, page.id !== on);
    }).catch((err) => say(problem(err)));
  }

  let reading = $state<Blob | null>(null);
  /** What was read from a photo goes on new pages right after it. */
  function addRead(pieces: ReadPiece[]) {
    reading = null;
    const made = textPages(pieces, 'lines', page.bg).slice(0, PAGE_LIMITS.pages - pages.length);
    if (!made.length) return say(tooManyPages);
    pages.splice(index + 1, 0, ...made);
    index += 1;
    selected = null;
    changed(undefined, true);
    say(made.length === 1 ? 'Added the text on the next page.' : `Added the text on the next ${made.length} pages.`);
  }

  function addSticker(s: string) {
    if (page.blocks.length >= PAGE_LIMITS.blocks) return full();
    const b = newSticker(s, { x: 20 + Math.random() * 55, y: 10 + Math.random() * 70, r: Math.round(Math.random() * 30 - 15), z: topZ() });
    page.blocks.push(b);
    panel = null;
    selected = b.id;
    changed();
  }

  // --- The thing that's selected ---
  function update(change: (b: Block) => void, key?: string) {
    if (!block) return;
    change(block);
    if (block.kind === 'text') rememberTextStyle(block);
    changed(key && `${key}:${block.id}`);
  }
  function layer(to: 'front' | 'back') {
    if (!block) return;
    if (to === 'front') block.z = topZ();
    else {
      // Room below the lowest: everything else moves up one if it has to.
      const low = Math.min(...page.blocks.map((b) => b.z));
      if (low > 0) block.z = low - 1;
      else {
        for (const b of page.blocks) b.z += 1;
        block.z = 0;
      }
    }
    changed();
  }
  function duplicate() {
    if (!block) return;
    if (page.blocks.length >= PAGE_LIMITS.blocks) return full();
    if (block.kind === 'image' && imagesIn(pages) >= PAGE_LIMITS.images) return say(tooManyPhotos);
    const b = { ...copyBlock(block), id: newId(), x: Math.min(90, block.x + 5), y: Math.min(90, block.y + 5), z: topZ() };
    page.blocks.push(b);
    editing = null;
    selected = b.id;
    changed();
  }
  function remove() {
    if (!block) return;
    const what = { text: 'Text', image: 'Photo', sticker: 'Sticker' }[block.kind];
    page.blocks = page.blocks.filter((b) => b.id !== selected);
    selected = editing = null;
    changed();
    say(`${what} deleted.`, 'Undo', undo);
  }
  function letGo() {
    selected = editing = null;
    picking = false;
    picked = NONE;
  }

  // --- Several things at once ---
  const pickedLabel = $derived(countLabel(picked.blocks.length, picked.ink.length));
  const clipLabel = $derived(clip ? countLabel(clip.blocks.length, clip.strokes.length) : '');

  function startPicking() {
    letGo();
    panel = null;
    drawing = false;
    picking = true;
  }
  function pick(p: Picked) {
    // Tapping an empty spot with nothing picked is how you leave.
    if (picking && !howMany(p) && !howMany(picked)) return letGo();
    if (!picking) startPicking();
    picked = p;
    pickedOn = page.id;
  }
  function pickAll() {
    startPicking();
    void tick().then(() => pick(everything(page))); // after a box left empty is gone
  }
  function copyThem(from: Picked = picked) {
    if (!howMany(from)) return;
    clip = copyPicked($state.snapshot(page) as Page, from);
    holdClip(clip);
    letGo();
    offerPaste = true;
    say(`${clipLabel} copied. Turn to any page and paste.`);
  }
  /** Puts copies on the page you're on, and leaves them picked so they can be dragged into place. */
  function putDown(c: Clip): boolean {
    const no = whyNot(page, c, imagesIn(pages) + c.blocks.filter((b) => b.kind === 'image').length);
    if (no) {
      say(no);
      return false;
    }
    letGo();
    pick(paste(page, c));
    return true;
  }
  function pasteHere() {
    if (!clip || !putDown(clip)) return;
    offerPaste = false;
    panel = null;
    drawing = false;
    changed();
  }
  /** Takes what's picked off this page and puts it on another, as one undo step. */
  function moveTo(i: number) {
    moving = false;
    const from = page;
    if (pages[i] === from || !howMany(picked)) return;
    const c = copyPicked($state.snapshot(from) as Page, picked);
    const no = whyNot(pages[i]!, c, 0);
    if (no) return say(no);
    const label = pickedLabel;
    removePicked(from, picked);
    index = i;
    flushSync(); // turning the page lets go of everything first
    putDown(c);
    changed(undefined, true);
    say(`${label} moved to page ${i + 1}.`, 'Undo', undo);
  }
  function moveToNew() {
    if (pages.length >= PAGE_LIMITS.pages) {
      moving = false;
      return say(tooManyPages);
    }
    pages.splice(index + 1, 0, newPage());
    moveTo(index + 1);
  }
  function deletePicked() {
    const label = pickedLabel;
    removePicked(page, picked);
    letGo();
    changed();
    say(`${label} deleted.`, 'Undo', undo);
  }
  // With two pages side by side, touching the other one starts afresh there.
  $effect(() => {
    if (page?.id !== pickedOn) untrack(() => (picked = NONE));
  });

  // --- Pages ---
  const newPage = () => blankPage(settings.paper ?? page.paper, settings.bg ?? page.bg);
  /** Side by side, a new pair goes after the pair on screen; if the right side is still free, one page goes there. */
  const blanks = $derived(twoUp && viewBase + 1 < pages.length ? 2 : 1);
  function addBlank() {
    panel = null;
    const n = blanks;
    if (pages.length + n > PAGE_LIMITS.pages) return say(tooManyPages);
    const at = n === 2 ? Math.min(pages.length, viewBase + 2) : index + 1;
    pages.splice(at, 0, ...Array.from({ length: n }, newPage));
    index = at;
    letGo();
    changed(undefined, true);
  }

  let pageNote = $state('');
  function movePage(from: number, to: number) {
    const here = page.id;
    pages.splice(to, 0, ...pages.splice(from, 1));
    index = pages.findIndex((p) => p.id === here);
    changed(undefined, true);
    pageNote = `Page ${from + 1} is now page ${to + 1}.`;
  }
  function copyOfPage(i: number) {
    if (pages.length >= PAGE_LIMITS.pages) return void (pageNote = tooManyPages);
    if (imagesIn(pages) + imagesIn([pages[i]!]) > PAGE_LIMITS.images) return void (pageNote = tooManyPhotos);
    pages.splice(i + 1, 0, duplicatePage($state.snapshot(pages[i]!) as Page));
    if (index > i) index += 1;
    changed(undefined, true);
    pageNote = `Page ${i + 1} duplicated.`;
  }
  function deletePage(i: number) {
    letGo();
    if (pages.length === 1) pages[0] = newPage();
    else {
      pages.splice(i, 1);
      if (index > i || index >= pages.length) index = Math.max(0, index - 1);
    }
    changed(undefined, true);
    pageNote = `Page ${i + 1} deleted.`;
  }
  /** Empty pages on screen that can go; a notebook always keeps one page. */
  const emptyHere = $derived(pages.length > 1 ? pages.flatMap((p, i) => (onScreen(i) && isEmptyPage(p) ? [i] : [])).slice(0, pages.length - 1) : []);
  function deleteEmpty() {
    const gone = new Set(emptyHere);
    const n = gone.size;
    const all = n === (twoUp ? 2 : 1);
    const before = pages.filter((_, i) => i < viewBase && !gone.has(i)).length;
    letGo();
    pages = pages.filter((_, i) => !gone.has(i));
    // What came before it; or, at the start, what is now first.
    index = Math.min(pages.length - 1, Math.max(0, all ? before - 1 : before));
    changed(undefined, true);
    say(n === 1 ? 'Empty page deleted.' : 'Empty pages deleted.', 'Undo', undo);
  }
  function goTo(i: number) {
    index = i;
    overview = null;
  }
  function openOverview(how: 'pages' | 'search') {
    letGo();
    panel = null;
    pageNote = '';
    overview = how;
  }

  // --- Settings ---
  function setSettings(change: Partial<Omit<Settings, 'at'>>) {
    changeSettings(item.id, change);
    settings = settingsOf(item.id);
    // Two pages side by side need a right-hand page to write on.
    if (change.layout === 'two' && viewBase + 1 >= pages.length && pages.length < PAGE_LIMITS.pages) {
      pages.push(newPage());
      changed(undefined, true);
    }
    onsaved();
  }
  function setPaperColor(hex: string) {
    page.bg = hex === '#fbf7ee' ? undefined : hex;
    changed(`page-colour:${page.id}`);
  }
  function everyPage() {
    const { paper, bg } = page;
    for (const p of pages) [p.paper, p.bg] = [paper, bg];
    changed(undefined, true);
    settingsOpen = false;
    say('Every page has this paper now.', 'Undo', undo);
  }

  // Turning to another page lets go of what was selected.
  $effect(() => {
    void viewBase;
    untrack(letGo);
  });
  // Picking something puts the other panels away.
  $effect(() => {
    if (selected) untrack(() => (panel = null));
  });

  function draw(on: boolean) {
    letGo();
    panel = null;
    erasing = false;
    drawing = on;
  }

  function onKey(e: KeyboardEvent) {
    const el = e.target as HTMLElement | null;
    if (el?.closest('dialog, input:not([type="range"]), textarea, select')) return;
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (k === 'z' || k === 'y')) {
      e.preventDefault();
      if (k === 'y' || e.shiftKey) redo();
      else undo();
    } else if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && !editing && k === 'a') {
      e.preventDefault();
      pickAll();
    } else if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && !editing && k === 'c' && (howMany(picked) || selected)) {
      e.preventDefault();
      copyThem(howMany(picked) ? picked : { blocks: [selected!], ink: [] });
    } else if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && !editing && k === 'v' && clip) {
      e.preventDefault();
      pasteHere();
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && howMany(picked)) {
      e.preventDefault();
      deletePicked();
    } else if (e.key === 'Escape' && !e.defaultPrevented) {
      if (panel) panel = null;
      else if (drawing) draw(false);
      else letGo();
    }
  }

  // --- Keeping what you write above the phone's keyboard ---
  let shell = $state<HTMLDivElement>();
  let dock = $state<HTMLDivElement>();
  let keyboard = $state(0);
  function keepInView() {
    if (!editing) return;
    const box = shell?.querySelector('.text.editing');
    if (!box || !dock) return;
    const sel = document.getSelection();
    const caret = sel?.rangeCount && box.contains(sel.anchorNode) ? sel.getRangeAt(0).getBoundingClientRect() : null;
    const r = caret?.height ? caret : box.getBoundingClientRect();
    const floor = dock.getBoundingClientRect().top - 12;
    const roof = (shell?.querySelector('header')?.getBoundingClientRect().bottom ?? 0) + 8;
    if (r.bottom > floor) window.scrollBy(0, r.bottom - floor);
    else if (r.top < roof) window.scrollBy(0, r.top - roof);
  }
  onMount(() => {
    const v = window.visualViewport;
    if (!v) return;
    const fit = () => {
      // Zoomed in with two fingers is not a keyboard.
      keyboard = v.scale > 1.05 ? 0 : Math.max(0, Math.round(window.innerHeight - v.height - v.offsetTop));
      void tick().then(keepInView);
    };
    v.addEventListener('resize', fit);
    return () => v.removeEventListener('resize', fit);
  });

  /** Pressing a control doesn't end writing or lose the selected words. */
  function keepFocus(e: MouseEvent) {
    if (editing && (e.target as HTMLElement).closest('button')) e.preventDefault();
  }
</script>

<svelte:window onkeydown={onKey} bind:innerWidth={screenWidth} />

<div class="shell" bind:this={shell} style:--kb={`${keyboard}px`} class:typing={keyboard > 80}>
  <header class="nb-ui">
    <button type="button" class="plain back" onclick={onback}><span aria-hidden="true">‹</span> <span class="back-word">Back</span></button>
    <div class="title">
      <h1 id="page-heading" tabindex="-1">{item.title}</h1>
      <span class="saved" role="status">{saved}</span>
    </div>
    <button type="button" class="plain" disabled={!canUndo} onclick={undo} title="Undo (Ctrl+Z)"><span aria-hidden="true">↶</span><span class="visually-hidden">Undo</span></button>
    <button type="button" class="plain" disabled={!canRedo} onclick={redo} title="Redo (Ctrl+Shift+Z)"><span aria-hidden="true">↷</span><span class="visually-hidden">Redo</span></button>
    <button type="button" class="plain" onclick={() => openOverview('search')} title="Search this notebook">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5 21 21" /></svg><span class="visually-hidden">Search this notebook</span>
    </button>
    <button type="button" class="plain" onclick={() => { letGo(); settingsOpen = true; }} title="Notebook settings">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></svg><span class="visually-hidden">Notebook settings</span>
    </button>
  </header>

  <Book count={pages.length} bind:index spread={twoUp ? 'two' : 'one'} color={settings.cover} coverTitle={item.title} swipe={false} onoverview={() => openOverview('pages')}>
    {#snippet page(i)}
      <!-- With two pages side by side, touching one makes it the page you're on. -->
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div class="pg-wrap" data-n={i} onpointerdowncapture={() => { if (onScreen(i)) index = i; }} onfocusin={() => { if (onScreen(i)) index = i; }}>
        <PageCanvas
          bind:page={pages[i]!}
          editable={onScreen(i)}
          label={`${item.title}, page ${i + 1}`}
          tool={drawing ? (erasing ? 'eraser' : 'pen') : picking ? 'pick' : 'select'}
          {pen}
          {penSize}
          bind:selected
          bind:editing
          hint={isUnused(pages[i]!, item)}
          {version}
          onchange={(key) => changed(key)}
          onwrite={writeAt}
          onmarks={(m) => (marks = m)}
          picked={pages[i]!.id === pickedOn ? picked : NONE}
          onpick={pick}
        />
      </div>
    {/snippet}
  </Book>

  <input bind:this={hereInput} class="visually-hidden" type="file" accept="image/*" multiple tabindex="-1" aria-hidden="true" data-pick="here" onchange={addHere} />
  <input bind:this={fullInput} class="visually-hidden" type="file" accept="image/*" multiple tabindex="-1" aria-hidden="true" data-pick="full" onchange={addFull} />
  <input bind:this={scanInput} class="visually-hidden" type="file" accept="image/*" multiple tabindex="-1" aria-hidden="true" data-pick="scan" onchange={pickScans} />

  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="dock nb-ui" bind:this={dock} onmousedown={keepFocus}>
    <p class="notice" role="status">
      {#if notice}
        <span>{notice.text}</span>
        {#if notice.label}<button type="button" onclick={() => { const run = notice?.run; notice = null; run?.(); }}>{notice.label}</button>{/if}
      {/if}
    </p>

    {#if drawing}
      <div class="controls" role="group" aria-label="Drawing">
        <button type="button" aria-pressed={!erasing} onclick={() => (erasing = false)}>Pen</button>
        <button type="button" aria-pressed={erasing} onclick={() => (erasing = true)}>Erase</button>
        {#if !erasing}
          <label class="size">Size <input type="range" min="2" max="24" bind:value={penSize} /></label>
        {/if}
        <button type="button" class="primary" onclick={() => draw(false)}>Done</button>
      </div>
      {#if !erasing}
        <ColorDots label="Pen colour" colors={PENS.map((p) => ({ value: p, hex: penHex(p), label: PEN_LABELS[p] }))} value={pen} hex={penHex(pen)} anyLabel="Any pen colour" onpick={(v) => (pen = v as Pen)} />
      {/if}
    {:else if picking}
      {#if howMany(picked)}
        <div class="controls" role="group" aria-label="Selected things">
          <span class="count" role="status">{pickedLabel}</span>
          <button type="button" onclick={() => copyThem()}>Copy</button>
          <button type="button" onclick={() => (moving = true)}>Move to…</button>
          <button type="button" class="danger" onclick={deletePicked}>Delete</button>
          <button type="button" onclick={pickAll}>All</button>
          <button type="button" class="primary" onclick={letGo}>Done</button>
        </div>
      {:else}
        <p class="tip">Drag a box over things, or tap them.</p>
        <div class="controls" role="group" aria-label="Select">
          <button type="button" onclick={pickAll}>Select all</button>
          {#if clip}<button type="button" onclick={pasteHere}>Paste {clipLabel}</button>{/if}
          <button type="button" class="primary" onclick={letGo}>Done</button>
        </div>
      {/if}
    {:else if block}
      {#key block.id}
        <BlockTools
          {block}
          {marks}
          onupdate={update}
          onlayer={layer}
          onduplicate={duplicate}
          ondelete={remove}
          oncrop={() => { if (block.kind === 'image') [spreading, cropping] = [false, block]; }}
          onspread={() => { if (block.kind === 'image') [spreading, cropping] = [true, block]; }}
          onturn={turnBy}
          facing={pairs}
          onread={() => block.kind === 'image' && (reading = block.image)}
          onselectall={pickAll}
          ondone={letGo}
        />
      {/key}
    {:else}
      {#if panel === 'photo'}
        <div class="choices" role="group" aria-label="Photo">
          <button type="button" onclick={() => hereInput?.click()}><strong>On this page</strong><small>Next to what’s here</small></button>
          <button type="button" onclick={() => fullInput?.click()}><strong>Full page</strong><small>{isUnused(page, item) ? 'Fills this empty page' : 'On a new page after this one'}</small></button>
        </div>
      {:else if panel === 'add'}
        <div class="choices" role="group" aria-label="Add page">
          <button type="button" onclick={addBlank}><strong>{blanks === 2 ? 'Two blank pages' : 'Blank page'}</strong><small>After this one</small></button>
          <button type="button" onclick={() => scanInput?.click()}><strong>Page from photo</strong><small>Your paper notebook, cropped</small></button>
        </div>
      {:else if panel === 'sticker'}
        <div class="stickers" role="group" aria-label="Stickers">
          {#each STICKERS as s (s)}
            <button type="button" class="plain" onclick={() => addSticker(s)}><span aria-hidden="true">{s}</span><span class="visually-hidden">Add sticker {s}</span></button>
          {/each}
        </div>
      {/if}
      {#if emptyHere.length && !panel}
        <div class="controls"><button type="button" class="plain danger" onclick={deleteEmpty}>{emptyHere.length === 1 ? 'Delete empty page' : 'Delete empty pages'}</button></div>
      {/if}
      {#if clip && offerPaste && !panel}
        <div class="controls">
          <button type="button" class="primary" onclick={pasteHere}>Paste {clipLabel} here</button>
          <button type="button" class="plain" onclick={() => (offerPaste = false)}><span aria-hidden="true">✕</span><span class="visually-hidden">Don’t paste</span></button>
        </div>
      {/if}
      <div class="bar" role="toolbar" aria-label="Notebook tools">
        <button type="button" class="plain" onclick={write}><span class="icon" aria-hidden="true">T</span>Write</button>
        <button type="button" class="plain" aria-expanded={panel === 'photo'} onclick={() => (panel = panel === 'photo' ? null : 'photo')}><span class="icon" aria-hidden="true">🖼</span>Photo</button>
        <button type="button" class="plain" onclick={() => draw(true)}><span class="icon" aria-hidden="true">✎</span>Draw</button>
        <button type="button" class="plain" aria-expanded={panel === 'sticker'} onclick={() => (panel = panel === 'sticker' ? null : 'sticker')}><span class="icon" aria-hidden="true">★</span>Sticker</button>
        <button type="button" class="plain" onclick={startPicking}><span class="icon" aria-hidden="true">⬚</span>Select</button>
        <button type="button" class="plain" aria-expanded={panel === 'add'} onclick={() => (panel = panel === 'add' ? null : 'add')}><span class="icon" aria-hidden="true">＋</span>Add page</button>
      </div>
    {/if}
  </div>
</div>

{#if overview}
  <PageOverview
    entries={pages.map((p, i) => ({ page: p, label: `page ${i + 1}` }))}
    current={index}
    search={overview === 'search'}
    placeholder="Search this notebook"
    onopen={goTo}
    onmove={movePage}
    onduplicate={copyOfPage}
    ondelete={deletePage}
    canUndo={canUndo && !!pageNote}
    onundo={() => { undo(); pageNote = 'Undone.'; }}
    message={pageNote}
    onclose={() => (overview = null)}
  />
{/if}
{#if moving}
  <PageOverview
    entries={pages.map((p, i) => ({ page: p, label: `page ${i + 1}` }))}
    current={index}
    title="Move to which page?"
    placeholder="Search this notebook"
    onopen={moveTo}
    onnew={moveToNew}
    onclose={() => (moving = false)}
  />
{/if}
{#if settingsOpen}
  <NotebookSettings
    settings={{ ...settings, layout: twoUp ? 'two' : 'one' }}
    onchange={setSettings}
    {page}
    onpaper={(p) => { page.paper = p; changed(); }}
    onpapercolor={setPaperColor}
    oneverypage={everyPage}
    onclose={() => (settingsOpen = false)}
  />
{/if}
{#each scans.slice(scanAt, scanAt + 1) as file (scanAt)}
  <PhotoCrop {file} at={scanAt + 1} of={scans.length} onadd={(c) => { scanned.push(c); nextScan(); }} onskip={nextScan} />
{/each}
{#if cropping}<PhotoCrop file={cropping.image} placed pair={spreading} onadd={cropped} onskip={() => (cropping = null)} />{/if}
{#if reading}<ReadPage image={reading} onadd={addRead} onclose={() => (reading = null)} />{/if}

<style>
  .shell {
    /* As large as fits between the header and the bar, but never tiny. */
    --book-one: min(36rem, max(21rem, calc((100dvh - 15rem) * 0.75)));
    --book-two: min(72rem, max(40rem, calc((100dvh - 15rem) * 1.5)));
    min-height: calc(100dvh - var(--space-3));
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    padding-bottom: var(--kb);
  }

  header {
    position: sticky;
    top: 0;
    z-index: 60;
    display: flex;
    align-items: center;
    margin: 0 calc(-1 * var(--space-3));
    padding: calc(var(--space-1) + env(safe-area-inset-top)) var(--space-1) var(--space-1);
    background: var(--bg);
  }

  header button {
    padding: 0 var(--space-2);
    font-size: 1.25rem;
  }

  header .back {
    color: var(--accent);
    font-size: var(--text-md);
  }

  header svg {
    width: 1.35rem;
    height: 1.35rem;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
  }

  .title {
    flex: 1;
    min-width: 0;
    padding: 0 var(--space-1);
  }

  h1 {
    margin: 0;
    overflow: hidden;
    font: 700 var(--text-md) / 1.25 var(--font-display);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  h1:focus {
    outline: none;
  }

  .saved {
    display: block;
    min-height: 1.1em;
    color: var(--text-muted);
    font-size: 0.75rem;
    line-height: 1.1;
  }

  /* The bar stays at the bottom, above a phone's keyboard. */
  .dock {
    position: sticky;
    bottom: calc(var(--kb) + var(--space-2) + env(safe-area-inset-bottom));
    z-index: 60;
    display: grid;
    gap: var(--space-2);
    align-self: center;
    margin-top: auto;
    width: max-content;
    max-width: 100%;
    padding: var(--space-2);
    border: 1px solid var(--border);
    border-radius: 1.6rem;
    background: var(--surface);
    box-shadow: 0 6px 24px rgb(0 0 0 / 0.18);
  }

  .bar {
    display: flex;
    justify-content: center;
  }

  .bar button {
    flex-direction: column;
    gap: 0;
    min-width: 4rem;
    padding: var(--space-1) var(--space-1);
    border-radius: 1.1rem;
    font-size: 0.75rem;
  }

  .count {
    font-size: var(--text-sm);
    font-weight: 600;
  }

  .tip {
    margin: 0;
    color: var(--text-muted);
    font-size: var(--text-sm);
    text-align: center;
  }

  .icon {
    font-size: 1.2rem;
    line-height: 1.35;
  }

  .notice {
    display: flex;
    gap: var(--space-3);
    align-items: center;
    justify-content: center;
    max-width: 30rem;
    margin: 0 auto;
    padding: 0 var(--space-2);
    font-size: var(--text-sm);
  }

  .notice:empty,
  .notice:not(:has(span)) {
    position: absolute;
    overflow: hidden;
  }

  .choices {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-2);
  }

  .choices button {
    flex-direction: column;
    gap: 0;
    min-height: 3.75rem;
    border-radius: 1.1rem;
    white-space: normal;
  }

  .choices small {
    color: var(--text-muted);
    font-weight: 400;
  }

  .stickers {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(var(--target), 1fr));
    width: min(30rem, calc(100vw - 4rem));
    max-height: 12rem;
    overflow-y: auto;
  }

  .stickers button {
    padding: 0;
    font-size: 1.5rem;
  }

  .size {
    display: inline-flex;
    gap: var(--space-2);
    align-items: center;
    font-size: var(--text-sm);
    font-weight: 600;
  }

  .size input {
    width: 7rem;
    accent-color: var(--accent);
  }

  @media (max-width: 40rem) {
    .shell {
      --book-two: 100%;
    }

    .back-word {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }

    header .back {
      font-size: 1.6rem;
    }

    .dock {
      width: 100%;
    }

    .bar button {
      flex: 1 1 0;
      min-width: 0;
    }
  }
</style>
