<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { db, getItem, listDeleted, listItems, listShownGroups, purgeExpired, purgeItem, restore, softDelete } from './lib/db';
  import type { Group } from './lib/groups';
  import type { Item } from './lib/model';
  import { emptyFilters, type Filters } from './lib/library';
  import { goBack, navigate, routeHash, router, startRouter } from './lib/router.svelte';
  import AddSheet from './lib/AddSheet.svelte';
  import MainBar from './lib/MainBar.svelte';
  import TopMenu from './lib/TopMenu.svelte';
  import Library from './lib/Library.svelte';
  import HomeWall from './lib/HomeWall.svelte';
  import FilterBall from './lib/FilterBall.svelte';
  import Opening from './lib/Opening.svelte';
  import { filterHomeItems } from './lib/filterBall';
  import ItemDetail from './lib/ItemDetail.svelte';
  import RecentlyDeleted from './lib/RecentlyDeleted.svelte';
  import Settings from './lib/Settings.svelte';
  import MissingDetails from './lib/MissingDetails.svelte';
  import YearView from './lib/YearView.svelte';
  import Shelf from './lib/Shelf.svelte';
  import Collections from './lib/Collections.svelte';
  import Pile from './lib/Pile.svelte';
  import Universes from './lib/Universes.svelte';
  import BookNotebook from './lib/notebook/BookNotebook.svelte';
  import AllNotebook from './lib/notebook/AllNotebook.svelte';
  import ShortcutsHelp from './lib/ShortcutsHelp.svelte';
  import { onThisDay } from './lib/insights';
  import { parseLaunch } from './lib/launch';
  import { today } from './lib/model';
  import OnlineNotice from './lib/OnlineNotice.svelte';
  import Doubles from './lib/Doubles.svelte';
  import Toast from './lib/Toast.svelte';
  import { showToast } from './lib/toasts.svelte';
  import { loadBackupPrefs, saveBackupPrefs, shouldRemind, snoozeMonth } from './lib/backup';
  import { postWidgetSnapshot } from './lib/widget';
  import { getSavedSyncHandle, loadSyncPrefs, syncWithHandle } from './lib/fileSync';
  import { account, cloudStatus, startAccounts } from './lib/cloud/account.svelte';
  import { cloudSync } from './lib/cloud/cloudSync';
  import { DECOR_CHANGED } from './lib/decor/store';

  let items = $state<Item[] | null>(null);
  let stacks = $state<Group[]>([]);
  let deleted = $state<Item[]>([]);
  let failed = $state(false);
  let showOpening = $state(false);
  // Lives here, not in the list, so it survives visiting an item and coming back.
  let filters = $state<Filters>(emptyFilters());
  let sheet: AddSheet;
  let headerHeight = $state(0);
  /** Home: plain list instead of the curved wall (switch in the top panel). */
  let homeListMode = $state(false);
  /** Home: the filter ball is open (it folds into a small ball in the corner). */
  let filterOpen = $state(false);
  /** The item last opened from the list, so focus can return to its row. */
  let lastOpened: string | null = null;
  const memories = $derived(items ? onThisDay(items, today()) : []);

  // Checked when the library loads; dismissing it hides it until next month.
  let remindDismissed = $state(false);
  const remind = $derived(
    !remindDismissed &&
      items !== null &&
      shouldRemind(loadBackupPrefs(), items.length, items.reduce<number | undefined>((m, i) => (m === undefined || i.createdAt < m ? i.createdAt : m), undefined)),
  );

  function snoozeReminder() {
    saveBackupPrefs({ ...loadBackupPrefs(), snoozedUntil: snoozeMonth() });
    remindDismissed = true;
  }

  function stopReminders() {
    saveBackupPrefs({ ...loadBackupPrefs(), off: true });
    remindDismissed = true;
    showToast('Backup reminders are off. You can turn them on in Settings');
  }

  let autoSyncTimer: ReturnType<typeof setTimeout> | null = null;
  let syncingNow = false;

  function scheduleAutoSync(allItems: Item[]) {
    if (syncingNow || !loadSyncPrefs().autoSync) return;
    if (autoSyncTimer) clearTimeout(autoSyncTimer);
    autoSyncTimer = setTimeout(async () => {
      const handle = await getSavedSyncHandle();
      if (!handle) return;
      syncingNow = true;
      try {
        const outcome = await syncWithHandle(handle, allItems, { promptPermission: false });
        if (outcome.ok && outcome.result.toSave.length > 0) {
          [items, deleted, stacks] = await Promise.all([listItems(), listDeleted(), listShownGroups()]);
          postWidgetSnapshot(items);
        }
      } finally {
        syncingNow = false;
      }
    }, 1500);
  }

  // --- Online copy (optional account) ---
  let cloudTimer: ReturnType<typeof setTimeout> | null = null;
  /** Something changed here that hasn't started going online yet. */
  let unsent = false;
  function scheduleCloudSync(delay = 2000) {
    if (!account.userId) return;
    unsent = true;
    if (cloudTimer) clearTimeout(cloudTimer);
    cloudTimer = setTimeout(async () => {
      unsent = false;
      const r = await cloudSync();
      if (r.ok && r.result.toSave.length > 0) {
        [items, deleted, stacks] = await Promise.all([listItems(), listDeleted(), listShownGroups()]);
        postWidgetSnapshot(items);
      }
    }, delay);
  }
  function goToAccount() {
    navigate(routeHash.settings);
    // After the page change has put the focus and scroll in place.
    setTimeout(() => {
      document.getElementById('s-account')?.scrollIntoView({ block: 'center' });
      document.getElementById('acct-email')?.focus({ preventScroll: true });
    }, 150);
  }
  startAccounts();
  // Show what a sync brings as it comes, without waiting for all the covers.
  $effect(() => {
    if (cloudStatus.arrived) void refresh();
  });
  // Sync as soon as we know who's signed in, and again when coming back online or to the app.
  $effect(() => {
    if (account.userId) scheduleCloudSync(300);
  });
  $effect(() => {
    // Leaving the app right after a change sends it now: a phone may not run the app again for days.
    const again = () => (document.visibilityState === 'visible' ? scheduleCloudSync(500) : unsent && scheduleCloudSync(0));
    const decorated = () => scheduleCloudSync();
    window.addEventListener(DECOR_CHANGED, decorated);
    window.addEventListener('online', again);
    document.addEventListener('visibilitychange', again);
    return () => {
      window.removeEventListener('online', again);
      window.removeEventListener(DECOR_CHANGED, decorated);
      document.removeEventListener('visibilitychange', again);
    };
  });

  async function refresh(triggerSync = false) {
    try {
      [items, deleted, stacks] = await Promise.all([listItems(), listDeleted(), listShownGroups()]);
      postWidgetSnapshot(items);
      if (triggerSync) {
        scheduleAutoSync([...items, ...deleted]);
        scheduleCloudSync();
      }
    } catch {
      failed = true;
    }
  }

  async function testImport() {
    try {
      const [{ previewImport }, { importItems, listItems, setGenres }] = await Promise.all([import('./lib/portability'), import('./lib/db')]);
      const res = await fetch('/my-books.json', { cache: 'no-store' });
      const text = await res.text();
      const existing = await listItems();
      const preview = previewImport(text, existing);
      if (!preview.ok) return showToast(preview.message);
      const n = await importItems(preview.fresh);
      // Books already here get the list's genre too (e.g. Romantasy, Dark romance).
      const fileGenres = new Map<string, string>();
      for (const it of (JSON.parse(text) as { items: { id: string; genre?: string }[] }).items) {
        if (it.genre) fileGenres.set(it.id, it.genre);
      }
      const changed = new Map<string, string>();
      for (const item of existing) {
        const g = fileGenres.get(item.id);
        if (g && item.genre !== g) changed.set(item.id, g);
      }
      if (changed.size) await setGenres(changed);
      await refresh();
      showToast(
        n ? `Imported ${n} books.` : changed.size ? `Updated the genre on ${changed.size} books.` : 'Your books are already here.',
      );
    } catch {
      showToast("Couldn't load the test books.");
    }
  }

  onMount(() => {
    // Opened from a home-screen shortcut or a shared link?
    // Test server only (never in the built app): /?test-import loads public/my-books.json.
    if (import.meta.env.DEV && new URLSearchParams(location.search).has('test-import')) void testImport();
    const launch = parseLaunch(location.search);
    // A sign-in link's ?code= is left for the account code, which removes it once signed in.
    if (location.search && !new URLSearchParams(location.search).has('code')) history.replaceState(history.state, '', location.pathname + location.hash);
    if (launch) {
      void tick().then(() => sheet.open({
        ...(launch.type ? { type: launch.type } : {}),
        ...(launch.title !== undefined ? { title: launch.title } : {}),
        ...(launch.note ? { note: launch.note } : {}),
      }));
    }
    const stop = startRouter();
    // Play the CNSMD opening animation when landing on home (not on deep links).
    if (router.route.name === 'home' && !launch) {
      showOpening = true;
    }
    void purgeExpired().catch(() => 0).then(() => refresh());
    return stop;
  });

  // The item the current route points at: undefined while loading, null if missing.
  let current = $state<Item | null | undefined>(undefined);
  $effect(() => {
    const route = router.route;
    if (route.name !== 'item' && route.name !== 'notebook') return;
    const found = items?.find((i) => i.id === route.id) ?? deleted.find((i) => i.id === route.id);
    if (found) {
      current = found;
      return;
    }
    if (items === null) return;
    void getItem(route.id).then((i) => (current = i ?? null));
  });

  // After each page change: restore scroll, then move focus to something sensible.
  $effect(() => {
    const route = router.route;
    const y = router.scrollTo;
    void tick().then(async () => {
      await tick();
      window.scrollTo(0, y);
      if (route.name === 'list') {
        const row = lastOpened ? document.querySelector<HTMLElement>(`[data-item="${lastOpened}"]`) : null;
        row?.focus({ preventScroll: true });
      } else if (route.name === 'item' && !route.edit) {
        document.querySelector<HTMLElement>('.detail .title')?.focus({ preventScroll: true });
      } else if (route.name === 'deleted' || route.name === 'settings' || route.name === 'missing' || route.name === 'year') {
        document.getElementById('page-heading')?.focus({ preventScroll: true });
      }
    });
  });

  const title = $derived(
    router.route.name === 'list' ? 'Library' : router.route.name === 'deleted' ? 'Recently deleted' : router.route.name === 'settings' ? 'Settings' : router.route.name === 'missing' ? 'Missing details' : router.route.name === 'year' ? 'Your year' : router.route.name === 'shelf' ? 'Shelf' : router.route.name === 'pile' || router.route.name === 'collections' || router.route.name === 'universes' ? 'Library' : router.route.name === 'notebook' || router.route.name === 'notebooks' ? 'Notebook' : router.route.name === 'item' ? (router.route.edit ? 'Edit' : 'Details') : 'consumed',
  );

  /** The places in the bottom bar (and the Library's tabs): no Back button, the same top bar. */
  const MAIN_PAGES = ['home', 'list', 'shelf', 'pile', 'collections', 'universes', 'notebooks'];
  const isMain = $derived(MAIN_PAGES.includes(router.route.name));
  /** Forms and the page editor need the room (and their own buttons) at the bottom. */
  const showBar = $derived(!(router.route.name === 'item' && router.route.edit) && router.route.name !== 'notebook');

  const openNotebook = $derived(router.route.name === 'notebook' && items !== null && !!current && current.id === router.route.id);

  function open(item: Item) {
    lastOpened = item.id;
    navigate(routeHash.item(item.id));
  }

  function edit(item: Item) {
    lastOpened = item.id;
    navigate(routeHash.edit(item.id));
  }

  async function remove(item: Item) {
    // Remember the row's place, so keyboard focus can move to its neighbour.
    const rows = () => [...document.querySelectorAll<HTMLElement>('a[data-item]')];
    const index = rows().findIndex((a) => a.dataset.item === item.id);
    await softDelete(item.id);
    await refresh(true);
    if (router.route.name === 'item') goBack();
    else if (index >= 0) {
      await tick();
      const left = rows();
      (left[Math.min(index, left.length - 1)] ?? document.getElementById('q'))?.focus();
    }
    showToast(`Deleted “${item.title}”`, {
      label: 'Undo',
      run: async () => {
        await restore(item.id);
        await refresh(true);
        showToast(`Restored “${item.title}”`);
      },
    });
  }

  async function undelete(item: Item) {
    await restore(item.id);
    await refresh(true);
    showToast(`Restored “${item.title}”`);
  }

  async function purge(item: Item) {
    await purgeItem(item.id);
    await refresh(true);
    showToast(`Deleted “${item.title}” for good`);
  }

  /** The item just marked finished, for a small one-off celebration in its row. */
  let celebrate = $state<string | null>(null);
  function cheer(id: string) {
    celebrate = id;
    setTimeout(() => {
      if (celebrate === id) celebrate = null;
    }, 1600);
  }

  function onadded(item: Item) {
    void refresh(true);
    if (item.status === 'finished') cheer(item.id);
    showToast(`Added “${item.title}”`, {
      label: 'Undo',
      run: async () => {
        await db.items.delete(item.id);
        await refresh(true);
        showToast(`Removed “${item.title}”`);
      },
    });
  }

  function onedited(item: Item) {
    if (item.status === 'finished' && current?.status !== 'finished') cheer(item.id);
    void refresh(true);
    current = item;
    showToast('Saved');
  }

  // "N" opens the add sheet, unless the user is typing somewhere.
  function onKeydown(e: KeyboardEvent) {
    if (e.key !== 'n' && e.key !== 'N') return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const el = e.target as HTMLElement | null;
    if (el?.closest('input, textarea, select, [contenteditable="true"], dialog[open]')) return;
    if (router.route.name === 'item' && router.route.edit) return;
    e.preventDefault();
    sheet.open();
  }
</script>

<svelte:window onkeydown={onKeydown} />

<!-- An open notebook has its own, with the title and undo in it. -->
{#if !openNotebook}
<header class="top" class:sub={!isMain} bind:clientHeight={headerHeight}>
  {#if isMain}
    <h1 id="page-heading" tabindex="-1">{title}</h1>
    {#if router.route.name === 'home' && items && items.length > 0}
      <button type="button" class="icon-btn" aria-pressed={homeListMode} onclick={() => (homeListMode = !homeListMode)}>
        <span aria-hidden="true">{homeListMode ? '◎' : '▤'}</span><span class="visually-hidden">Plain list</span>
      </button>
    {/if}
    <TopMenu />
  {:else}
    <button type="button" class="back" onclick={() => goBack()}>
      <span aria-hidden="true">‹</span> Back
    </button>
    <h1 id="page-heading" tabindex="-1">{title}</h1>
    <span aria-hidden="true"></span>
  {/if}
</header>
{/if}

<main class="content" class:wide={router.route.name === 'notebooks' || router.route.name === 'home'} class:home={router.route.name === 'home'} class:shelf-page={router.route.name === 'shelf'} class:writing={openNotebook} style:--header-h={`${headerHeight}px`}>
  {#if isMain && !failed}
    <OnlineNotice count={items && items.length + deleted.length} onsignin={goToAccount} onretry={() => scheduleCloudSync(0)} />
  {/if}
  {#if isMain && items?.length === 0 && account.userId && cloudStatus.state === 'syncing'}
    <p class="message" role="status">Getting your library…</p>
  {/if}
  {#if failed}
    <p class="message" role="alert">
      Your library couldn't be opened. Private browsing can block storage; try a normal window.
    </p>
  {:else if items === null}
    <p class="message" aria-live="polite">Opening your library…</p>
  {:else if router.route.name === 'home'}
    {@const homeRoute = router.route}
    <!-- Things you only want to try live in the Pile, not here. -->
    {@const consumed = items.filter((i) => i.status !== 'want')}
    {@const homeFiltered = filterHomeItems(consumed, homeRoute.types, homeRoute.genre, homeRoute.tag ?? null)}
    <HomeWall
      allItems={consumed}
      items={homeFiltered}
      filtered={homeRoute.types.length > 0 || homeRoute.genre !== null || !!homeRoute.tag}
      onopen={open}
      onadd={() => sheet.open()}
      ontestbooks={import.meta.env.DEV ? testImport : undefined}
      bind:listMode={homeListMode}
      onclearfilters={() => navigate(routeHash.home())}
    />
    {#if consumed.length > 0}
      <FilterBall
        bind:open={filterOpen}
        items={consumed}
        selectedTypes={homeRoute.types}
        selectedGenre={homeRoute.genre}
        selectedTag={homeRoute.tag ?? null}
        onchange={(types, genre, tag) => navigate(routeHash.home(types, genre, tag === undefined ? (homeRoute.tag ?? null) : tag))}
      />
    {/if}
  {:else if router.route.name === 'list'}
    {#if remind}
      <aside class="reminder" aria-labelledby="remind-title">
        <p id="remind-title"><strong>Time for a backup?</strong> It's been a month. A copy keeps your library safe if this browser's data is cleared.</p>
        <div class="reminder-actions">
          <button type="button" class="restore" onclick={() => { remindDismissed = true; navigate(routeHash.settings); }}>Back up now</button>
          <button type="button" class="plain" onclick={snoozeReminder}>Not now</button>
          <button type="button" class="plain" onclick={stopReminders}>Don't remind me</button>
        </div>
      </aside>
    {/if}
    {#if memories.length > 0}
      {@const m = memories[0]!}
      <aside class="memory" aria-label="On this day">
        <span aria-hidden="true">🕰️</span>
        <p>
          {m.yearsAgo === 1 ? 'A year ago today' : `${m.yearsAgo} years ago today`} you finished
          <a href={routeHash.item(m.item.id)} onclick={(e) => { e.preventDefault(); open(m.item); }}>{m.item.title}</a>{memories.length > 1 ? ` and ${memories.length - 1} more` : ''}.
        </p>
      </aside>
    {/if}
    <h2 class="visually-hidden">Your library</h2>
    <Doubles items={items ?? []} groups={stacks} onchanged={() => refresh(true)} />
    <Library
      {items}
      groups={stacks}
      bind:filters
      deletedCount={deleted.length}
      {celebrate}
      onopen={open}
      onedit={edit}
      ondelete={remove}
      onshowdeleted={() => navigate(routeHash.deleted)}
    />
  {:else if router.route.name === 'item'}
    {@const route = router.route}
    {#if current === undefined}
      <p class="message">Opening…</p>
    {:else if current === null || current.id !== route.id}
      {#if current === null}
        <p class="message">This one isn't in your library anymore.</p>
        <button type="button" class="restore" onclick={() => goBack()}>Back to your library</button>
      {/if}
    {:else if current.deletedAt !== undefined}
      <p class="message">“{current.title}” is in Recently deleted.</p>
      <button type="button" class="restore" onclick={() => current && undelete(current)}>Restore it</button>
    {:else}
      {#key current.id}
        <ItemDetail
          item={current}
          editing={route.edit}
          onedit={() => current && navigate(routeHash.edit(current.id), { replace: false })}
          ondone={() => goBack(routeHash.item(route.id))}
          onsaved={onedited}
          ondelete={remove}
          library={items ?? []}
          groups={stacks}
          onchanged={() => void refresh(true)}
        />
      {/key}
    {/if}
  {:else if router.route.name === 'deleted'}
    <RecentlyDeleted items={deleted} onrestore={undelete} onpurge={purge} />
  {:else if router.route.name === 'year'}
    <YearView {items} onopen={open} />
  {:else if router.route.name === 'shelf'}
    <Shelf {items} {stacks} onopen={open} onchanged={() => refresh(true)} />
  {:else if router.route.name === 'pile'}
    <Pile {items} onopen={open} onchanged={() => refresh(true)} />
  {:else if router.route.name === 'collections'}
    <Collections {items} groups={stacks} onopen={open} onchanged={() => refresh(true)} />
  {:else if router.route.name === 'universes'}
    <Doubles items={items ?? []} groups={stacks} onchanged={() => refresh(true)} />
    <Universes {items} groups={stacks} onopen={open} onchanged={() => refresh(true)} />
  {:else if router.route.name === 'notebooks'}
    <AllNotebook {items} onchanged={() => refresh(true)} />
  {:else if router.route.name === 'notebook'}
    {@const route = router.route}
    {#if current && current.id === route.id}
      {#key current.id}
        <BookNotebook item={current} start={route.page} onsaved={() => refresh(true)} onback={() => goBack()} />
      {/key}
    {:else if current === null}
      <p class="message">This one isn't in your library anymore.</p>
    {:else}
      <p class="message">Opening…</p>
    {/if}
  {:else if router.route.name === 'missing'}
    <MissingDetails {items} onopen={open} onchanged={() => refresh(true)} />
  {:else if router.route.name === 'settings'}
    <Settings all={[...items, ...deleted]} onimported={refresh} />
  {/if}
</main>

{#if showBar}
  <MainBar onadd={() => sheet.open()} hidden={router.route.name === 'home' && filterOpen} />
{/if}

{#if showOpening && items !== null}
  <Opening {items} ondone={() => (showOpening = false)} />
{/if}

<AddSheet bind:this={sheet} onsaved={onadded} />
<ShortcutsHelp />
<Toast raised={router.route.name === 'home' && filterOpen} overBar={openNotebook} />

<style>
  .top {
    position: sticky;
    top: 0;
    z-index: 10;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    min-height: calc(var(--target) + var(--space-4));
    padding: calc(var(--space-2) + env(safe-area-inset-top)) var(--space-4) var(--space-2);
    background: var(--bg);
    border-bottom: 1px solid var(--border);
  }

  h1 {
    min-width: 0;
    overflow-wrap: break-word; /* only splits a word that can't fit on any line */
    font-size: var(--text-xl);
    letter-spacing: -0.01em;
  }

  /* Home and Library: the logo stays on one line next to the icons. */
  .top:not(.sub) h1 {
    margin-right: auto;
    white-space: nowrap;
    font-size: clamp(1.2rem, 6.2vw, var(--text-xl));
  }

  h1:focus {
    outline: none;
  }

  .back {
    justify-self: start;
    white-space: nowrap;
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    min-height: var(--target);
    margin-left: calc(-1 * var(--space-2));
    padding: 0 var(--space-2);
    border: 0;
    background: transparent;
    color: var(--accent);
    font-weight: 600;
    cursor: pointer;
  }

  .back span {
    font-size: 1.75rem;
    line-height: 1;
  }

  /* Back | title | balance: the title stays centred and wraps instead of
     overlapping when text is large. */
  .top.sub {
    display: grid;
    grid-template-columns: 1fr auto 1fr;
  }

  .top.sub h1 {
    font-size: var(--text-md);
    text-align: center;
  }

  .memory {
    display: flex;
    gap: var(--space-3);
    align-items: flex-start;
    margin-bottom: var(--space-4);
    padding: var(--space-3) var(--space-4);
    border-left: 4px solid var(--accent);
    border-radius: var(--radius-sm);
    background: var(--surface);
  }

  .memory p {
    margin: 0;
  }

  .memory a {
    color: var(--accent);
    font-weight: 700;
  }

  .icon-btn {
    flex: none;
    display: grid;
    place-items: center;
    width: var(--target);
    height: var(--target);
    border-radius: var(--radius-pill);
    color: var(--text-muted);
    font-size: 1.4rem;
    text-decoration: none;
  }

  button.icon-btn {
    padding: 0;
    border: 0;
    background: none;
    font: inherit;
    font-size: 1.4rem;
    cursor: pointer;
  }

  .icon-btn[aria-pressed='true'] {
    background: var(--surface-2);
    color: var(--text);
  }

  .icon-btn:hover {
    background: var(--surface-2);
  }

  .content {
    max-width: 40rem;
    margin: 0 auto;
    padding: var(--space-4) var(--space-4) calc(var(--space-7) * 2.5);
  }
  .content.wide {
    max-width: 72rem;
  }
  /* The shelves run edge to edge, like a cupboard along the wall. */
  .content.shelf-page {
    max-width: none;
  }
  /* A notebook gets all the room there is. */
  .content.writing {
    max-width: 78rem;
    padding: 0 var(--space-3) var(--space-3);
  }
  /* The home wall runs edge to edge. */
  .content.home {
    max-width: none;
    /* The wall's own track sets the scroll length; extra room below would let it slide away. */
    padding-bottom: 0;
  }


  .message {
    color: var(--text-muted);
  }

  .restore {
    min-height: var(--target);
    padding: 0 var(--space-5);
    border: 1px solid var(--border);
    border-radius: var(--radius-pill);
    background: var(--surface);
    color: var(--accent);
    font-weight: 700;
    cursor: pointer;
  }

  .reminder {
    margin-bottom: var(--space-4);
    padding: var(--space-3) var(--space-4);
    border-radius: var(--radius-md);
    background: var(--surface-2);
    font-size: var(--text-sm);
  }

  .reminder p {
    margin: 0;
  }

  .reminder-actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-2);
    margin-top: var(--space-2);
  }

  .plain {
    min-height: var(--target);
    padding: 0 var(--space-2);
    border: 0;
    background: none;
    color: var(--accent);
    font-weight: 600;
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
  }

</style>
