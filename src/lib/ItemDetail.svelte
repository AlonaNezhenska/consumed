<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { updateItem, ValidationError } from './db';
  import { KIND_LABELS, kindOf, STATUS_LABELS, validateItem, type FieldError, type Item } from './model';
  import { draftFromItem, draftToInput, type Draft } from './draft';
  import { genreColor, genreLabel } from './genres';
  import ItemFields from './ItemFields.svelte';
  import MediaObject from './MediaObject.svelte';
  import { setCover } from './db';
  import { navigate, routeHash } from './router.svelte';
  import { quotesOf } from './notebook/page';
  import { WORDS_PER_PAGE, minutesWatched } from './model';
  import { hoursText } from './insights';
  import { findUniverses, readNames } from './universes';
  import type { Group } from './groups';
  import Connections from './Connections.svelte';
  import Episodes from './Episodes.svelte';
  import QuickStatus from './QuickStatus.svelte';
  import { MOOD_ICONS, EPISODIC } from './model';

  interface Props {
    item: Item;
    editing: boolean;
    onedit: () => void;
    /** Leave edit mode (Cancel, or after saving). */
    ondone: () => void;
    onsaved: (item: Item) => void;
    ondelete: (item: Item) => void;
    /** Everything in the library, for links between items. */
    library?: Item[];
    /** Your collections, to say which one it's in. */
    groups?: Group[];
    /** After links change. */
    onchanged?: () => void;
    /** After episodes are ticked: quietly, without leaving the page. */
    onepisodes?: (item: Item) => void;
  }
  let { item, editing, onedit, ondone, onsaved, ondelete, library = [], groups = [], onchanged = () => {}, onepisodes = () => onchanged() }: Props = $props();

  const SOURCE_NAMES: Record<string, string> = {
    tmdb: 'TMDB', igdb: 'IGDB', googlebooks: 'Google Books', openlibrary: 'Open Library', listennotes: 'Listen Notes',
    crossref: 'Crossref', openalex: 'OpenAlex', itunes: 'iTunes', wikidata: 'Wikidata', url: 'its page',
  };
  const renamed = $derived(!!item.meta?.original && (item.meta.original.title !== item.title || (!!item.meta.original.creator && item.meta.original.creator !== item.creator)));

  const DATE_LABELS: Record<Item['status'], string> = {
    finished: 'Finished',
    in_progress: 'Started',
    abandoned: 'Stopped',
    want: 'Added',
    revisiting: 'Finished',
  };

  const collection = $derived(groups.find((g) => !g.deletedAt && g.itemIds.includes(item.id)));
  const universe = $derived(item.links?.length ? findUniverses(library, readNames()).find((u) => u.items.some((i) => i.id === item.id)) : undefined);

  let root: HTMLElement;
  let form = $state<Draft>(draftFromItem(untrack(() => item)));
  let errors = $state<FieldError[]>([]);
  let cover = $state<Blob | null>(untrack(() => item.cover ?? null));
  let saving = $state(false);

  const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'long', timeZone: 'UTC' });
  const longDate = (ymd: string) => {
    const [y, m, d] = ymd.split('-').map(Number) as [number, number, number];
    return dateFormat.format(new Date(Date.UTC(y, m - 1, d)));
  };

  // Entering edit mode starts from the saved values and focuses the title.
  $effect(() => {
    if (!editing) return;
    form = draftFromItem(item);
    cover = untrack(() => item.cover ?? null);
    errors = [];
    void tick().then(() => root.querySelector<HTMLElement>('[data-field="title"]')?.focus());
  });

  const quotes = $derived(quotesOf(item.notebook));

  const length = $derived.by(() => {
    const parts: string[] = [];
    if (item.pages) parts.push(`${item.pages.toLocaleString()} pages`);
    if (item.words) parts.push(`${item.words.toLocaleString()} words`);
    else if (item.pages) parts.push(`about ${(item.pages * WORDS_PER_PAGE).toLocaleString()} words`);
    if (item.type === 'series' || item.type === 'podcast') {
      if (item.episodes) parts.push(`${item.episodes} episodes`);
      if (item.minutes) parts.push(`${item.minutes} min each`);
      const total = minutesWatched(item);
      if (total) parts.push(`${hoursText(total)} in all`);
    } else if (item.minutes) {
      parts.push(hoursText(item.minutes));
    }
    return parts.join(' · ');
  });

  async function save(e?: SubmitEvent) {
    e?.preventDefault();
    if (saving) return;
    const check = validateItem(draftToInput(form));
    if (!check.ok) {
      errors = check.errors;
      await tick();
      root.querySelector<HTMLElement>(`[data-field="${errors[0]?.field}"]`)?.focus();
      return;
    }
    saving = true;
    try {
      let saved = await updateItem(item.id, draftToInput(form));
      if (cover !== (item.cover ?? null)) {
        await setCover(item.id, cover);
        saved = { ...saved };
        if (cover) saved.cover = cover;
        else delete saved.cover;
      }
      errors = [];
      onsaved(saved);
      ondone();
    } catch (err) {
      errors = err instanceof ValidationError ? err.errors : [{ field: 'title', message: "Couldn't save. Try again." }];
    } finally {
      saving = false;
    }
  }

  function onKeydown(e: KeyboardEvent) {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      void save();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      ondone();
    }
  }
</script>

<article class="detail" bind:this={root}>
  {#if editing}
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <form onsubmit={save} onkeydown={onKeydown} novalidate aria-labelledby="edit-heading">
      <div class="bar">
        <h2 id="edit-heading">Edit</h2>
        <div class="actions">
          <button type="button" class="ghost" onclick={ondone}>Cancel</button>
          <button type="submit" class="primary" disabled={saving}>Save</button>
        </div>
      </div>
      <ItemFields bind:form bind:cover {errors} idPrefix="edit" collapsible={false} />
    </form>
  {:else}
    <div class="hero" style:--c={`var(--type-${item.type})`}>
      <span class="icon" role="img" aria-label={item.cover ? `Cover of ${item.title}` : KIND_LABELS[kindOf(item)]}><MediaObject of={item} type={item.type} title={item.title} cover={item.cover} audiobook={item.audiobook} flat /></span>
      <div>
        <p class="kind">{KIND_LABELS[kindOf(item)]}{#if item.status !== 'finished'}{' · '}{STATUS_LABELS[item.status]}{/if}</p>
        <h2 class="title" tabindex="-1">{item.title}</h2>
        {#if item.creator}<p class="creator">{item.creator}</p>{/if}
      </div>
    </div>

    <QuickStatus {item} onchanged={(saved) => onepisodes(saved)} />

    <dl class="facts">
      <div>
        <dt>{DATE_LABELS[item.status]}</dt>
        <dd>{longDate(item.dateFinished)}</dd>
      </div>
      {#if item.rating}
        <div>
          <dt>Rating</dt>
          <dd><span class="stars" aria-hidden="true">{'★'.repeat(item.rating)}<span class="off">{'★'.repeat(5 - item.rating)}</span></span><span class="visually-hidden">{item.rating} of 5 stars</span></dd>
        </div>
      {/if}
      {#if item.genre}
        <div>
          <dt>Genre</dt>
          <dd><span class="g-dot" style:background={genreColor(item.genre)} aria-hidden="true"></span>{genreLabel(item.genre)}</dd>
        </div>
      {/if}
      {#if collection}
        <div>
          <dt>Collection</dt>
          <dd><a href={routeHash.collections} onclick={(e) => { e.preventDefault(); navigate(routeHash.collections); }}>{collection.name}</a></dd>
        </div>
      {/if}
      {#if universe}
        <div>
          <dt>Universe</dt>
          <dd><a href={routeHash.universes} onclick={(e) => { e.preventDefault(); navigate(routeHash.universes); }}>{universe.name}</a></dd>
        </div>
      {/if}
      {#if item.audiobook || item.animated}
        <div>
          <dt>Format</dt>
          <dd>{item.audiobook ? 'Audiobook' : 'Animated'}</dd>
        </div>
      {/if}
      {#if length}
        <div>
          <dt>Length</dt>
          <dd>{length}</dd>
        </div>
      {/if}
      {#if item.moods?.length}
        <div>
          <dt>Mood</dt>
          <dd class="tags">{#each item.moods as m (m)}<span class="tag mood"><span aria-hidden="true">{MOOD_ICONS[m]}</span> {m}</span>{/each}</dd>
        </div>
      {/if}
    </dl>

    {#if item.meta?.description || item.meta?.source}
      <section class="about" aria-label="About">
        {#if item.meta.description}<p class="desc">{item.meta.description}</p>{/if}
        <p class="source">
          {#if item.meta.released}Released {item.meta.released.slice(0, 4)}.{/if}
          {#if item.meta.source}
            Details from
            {#if item.meta.source.url}<a href={item.meta.source.url} target="_blank" rel="noopener noreferrer">{SOURCE_NAMES[item.meta.source.provider] ?? item.meta.source.provider}</a>{:else}{SOURCE_NAMES[item.meta.source.provider] ?? item.meta.source.provider}{/if}.
          {/if}
          {#if renamed}Originally “{item.meta.original?.title}”{item.meta.original?.creator ? ` by ${item.meta.original.creator}` : ''}.{/if}
        </p>
      </section>
    {/if}

    {#if item.note}
      <section class="note" aria-label="Note">
        <p>{item.note}</p>
      </section>
    {/if}

    <div class="buttons">
      <button type="button" class="primary" onclick={onedit}>Edit</button>
      <button type="button" class="danger" onclick={() => ondelete(item)}>Delete</button>
    </div>

    {#if EPISODIC.includes(item.type)}
      <Episodes {item} onchanged={(saved) => { onepisodes(saved); }} />
    {/if}

    <Connections {item} {library} {onchanged} />

    <section class="notebook" aria-labelledby="nb-title">
      <h2 id="nb-title">Notebook</h2>
      <p class="nb-what">
        {#if item.notebook?.length}
          {item.notebook.length} {item.notebook.length === 1 ? 'page' : 'pages'} of notes, photos and drawings.
        {:else}
          Write, stick photos and draw, anywhere on the page.
        {/if}
      </p>
      <a class="open-nb" href={routeHash.notebook(item.id)} onclick={(e) => { e.preventDefault(); navigate(routeHash.notebook(item.id)); }}>
        <span aria-hidden="true">📔</span> Open notebook
      </a>
      {#if quotes.length}
        <h3>Quotes</h3>
        <ul class="quotes">
          {#each quotes as q, i (i)}<li><blockquote>{q}</blockquote></li>{/each}
        </ul>
      {/if}
    </section>
  {/if}
</article>

<style>
  .about {
    margin-top: var(--space-4);
  }

  .about .desc {
    margin: 0 0 var(--space-2);
    line-height: 1.5;
    white-space: pre-line;
  }

  .about .source {
    margin: 0;
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .about a {
    color: var(--accent);
  }

  .notebook {
    margin: var(--space-6) 0;
  }

  .notebook h2 {
    margin-bottom: var(--space-2);
    font-size: var(--text-lg);
  }

  .notebook h3 {
    margin: var(--space-5) 0 var(--space-2);
    font-size: var(--text-base, 1rem);
  }

  .nb-what {
    margin: 0 0 var(--space-3);
    color: var(--text-muted);
  }

  .open-nb {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--target);
    padding: 0 var(--space-5);
    border-radius: var(--radius-pill);
    background: var(--accent);
    color: var(--accent-text);
    font-weight: 700;
    text-decoration: none;
  }

  .quotes {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .quotes li + li {
    margin-top: var(--space-2);
  }

  .quotes blockquote {
    margin: 0;
    padding: var(--space-2) var(--space-3);
    border-left: 3px solid #b49ad9;
    font-family: Georgia, serif;
    font-style: italic;
    white-space: pre-wrap;
  }

  button {
    min-height: var(--target);
    padding: 0 var(--space-5);
    border-radius: var(--radius-pill);
    font-weight: 700;
    cursor: pointer;
  }

  .primary {
    border: 0;
    background: var(--accent);
    color: var(--accent-text);
  }

  .primary:disabled {
    opacity: 0.6;
  }

  .ghost {
    border: 0;
    background: transparent;
    color: var(--accent);
  }

  .danger {
    border: 1px solid var(--danger);
    background: transparent;
    color: var(--danger);
  }

  .bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: var(--space-4);
  }

  .bar h2 {
    font-size: var(--text-lg);
  }

  .actions {
    display: flex;
    gap: var(--space-2);
  }

  /* With large text, the details move below the icon instead of squeezing. */
  .hero {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-4);
    align-items: flex-start;
    margin-bottom: var(--space-5);
  }

  /* The same object that stands on the shelf: a tape, a box set, a book… */
  .icon {
    flex: none;
    display: flex;
    align-items: flex-end;
    width: 6rem;
  }

  .hero > div {
    flex: 1 1 12rem;
    min-width: 0;
  }

  .kind {
    margin: 0;
    color: var(--text-muted);
    font-size: var(--text-xs);
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .title {
    margin: var(--space-1) 0;
    font-family: var(--font-display);
    /* Shrinks on narrow screens so long words fit, but never below the large heading size. */
    font-size: clamp(var(--text-lg), 9vw, var(--text-2xl));
    line-height: 1.15;
    overflow-wrap: break-word;
  }

  .title:focus {
    outline: none;
  }

  .creator {
    margin: 0;
    color: var(--text-muted);
  }

  .facts {
    margin: 0 0 var(--space-5);
  }

  .facts div {
    display: grid;
    grid-template-columns: minmax(0, 6rem) minmax(0, 1fr);
    gap: var(--space-3);
    padding: var(--space-2) 0;
    border-top: 1px solid var(--border);
  }

  dt {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  dd {
    margin: 0;
  }

  dd a {
    color: var(--accent);
  }

  .g-dot {
    display: inline-block;
    width: 0.75rem;
    height: 0.75rem;
    margin-right: 0.4rem;
    border-radius: 50%;
    box-shadow: 0 0 0 1px rgb(0 0 0 / 0.2);
  }

  .stars {
    color: var(--type-album);
    letter-spacing: 0.05em;
  }

  .stars .off {
    color: var(--border);
  }

  .tags {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
  }

  .tag {
    padding: 0 var(--space-2);
    border-radius: var(--radius-pill);
    background: var(--surface-2);
    font-size: var(--text-sm);
  }

  .note {
    margin-bottom: var(--space-5);
    padding: var(--space-4);
    border-radius: var(--radius-md);
    background: var(--surface);
  }

  .note p {
    margin: 0;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  .buttons {
    display: flex;
    gap: var(--space-3);
  }
</style>
