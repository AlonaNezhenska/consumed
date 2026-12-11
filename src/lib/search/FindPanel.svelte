<script lang="ts">
  import { onDestroy, tick } from 'svelte';
  import { KINDS, KIND_LABELS, TYPE_LABELS, type ItemType, type Kind } from '../model';
  import MediaObject from '../MediaObject.svelte';
  import { coverFor, importFromLink, linkImportAvailable, searchAll } from './client';
  import { SearchError, type MediaResult } from './types';

  /**
   * The one search behind Add: every kind of thing at once, or one kind.
   * Results update as you type and show as the object they'll be on your
   * shelf. Picking one goes on to a preview you can edit before saving;
   * nothing is ever added straight from here.
   */
  interface Props {
    /** Text to start with (e.g. what was typed in the form). */
    initial?: string;
    onpick: (r: MediaResult) => void;
    onmanual: (text: string, category: ItemType | null) => void;
  }
  let { initial = '', onpick, onmanual }: Props = $props();

  const SOURCE_NAMES: Record<string, string> = {
    tmdb: 'TMDB', igdb: 'IGDB', googlebooks: 'Google Books', openlibrary: 'Open Library', listennotes: 'Listen Notes',
    crossref: 'Crossref', openalex: 'OpenAlex', itunes: 'iTunes', wikidata: 'Wikidata', url: 'the page',
  };

  // svelte-ignore state_referenced_locally
  let text = $state(initial);
  let scope = $state<Kind | null>(null);
  let results = $state<MediaResult[]>([]);
  let used = $state<{ id: string; name: string; attribution?: string }[]>([]);
  let unavailable = $state<string[]>([]);
  let busy = $state(false);
  let message = $state('');
  let searched = $state('');
  let thumbs = $state<Record<string, string>>({});
  let input = $state<HTMLInputElement>();
  let controller: AbortController | null = null;
  let token = 0;

  const looksLikeLink = $derived(/^https?:\/\/\S+\.\S+/i.test(text.trim()));

  export async function focus() {
    await tick();
    input?.focus();
    input?.select();
  }

  $effect(() => {
    const q = text.trim();
    const cat = scope;
    controller?.abort();
    if (q.length < 2 || looksLikeLink) {
      results = [];
      busy = false;
      message = '';
      searched = '';
      return;
    }
    const mine = ++token;
    const timer = setTimeout(async () => {
      controller = new AbortController();
      busy = true;
      message = '';
      try {
        const answer = await searchAll(q, cat, controller.signal);
        if (mine !== token) return;
        results = answer.results;
        used = answer.sources ?? [];
        unavailable = answer.unavailable ?? [];
        searched = q;
        if (!answer.results.length) message = unavailable.length ? "Some sources didn't answer. Try again, or add it yourself." : '';
        void loadThumbs(answer.results, mine);
      } catch (e) {
        if (mine !== token || controller?.signal.aborted) return;
        results = [];
        message = e instanceof SearchError ? e.message : "Search isn't reachable right now. You can add it yourself.";
      } finally {
        if (mine === token) busy = false;
      }
    }, 350);
    return () => clearTimeout(timer);
  });

  async function loadThumbs(list: MediaResult[], mine: number) {
    // A few at a time, top results first.
    const queue = list.filter((r) => (r.coverUrl || r.coverData) && !thumbs[r.key]);
    const worker = async () => {
      for (let r = queue.shift(); r; r = queue.shift()) {
        const blob = await coverFor(r, true).catch(() => null);
        if (mine !== token) return;
        if (blob) thumbs = { ...thumbs, [r.key]: URL.createObjectURL(blob) };
      }
    };
    await Promise.all([worker(), worker(), worker()]);
  }

  onDestroy(() => {
    controller?.abort();
    for (const u of Object.values(thumbs)) URL.revokeObjectURL(u);
  });

  let linkBusy = $state(false);
  async function fromLink() {
    linkBusy = true;
    message = '';
    try {
      onpick(await importFromLink(text.trim()));
    } catch (e) {
      message = e instanceof SearchError ? e.message : "Couldn't read that page. You can add it yourself.";
    } finally {
      linkBusy = false;
    }
  }

  const year = (r: MediaResult) => r.released?.slice(0, 4);
  const sourceOf = (r: MediaResult) => [r.provider, ...(r.also ?? []).map((a) => a.provider)].map((p) => SOURCE_NAMES[p] ?? p);

  function onKeydown(e: KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      const first = document.querySelector<HTMLElement>('.find .result');
      if (first) {
        e.preventDefault();
        first.focus();
      }
    }
  }

  function moveFocus(e: KeyboardEvent) {
    const all = [...document.querySelectorAll<HTMLElement>('.find .result')];
    const i = all.indexOf(e.currentTarget as HTMLElement);
    const cols = Math.max(1, Math.round((all[0]?.parentElement?.clientWidth ?? 1) / (all[0]?.clientWidth || 1)));
    const next = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'ArrowDown' ? i + cols : e.key === 'ArrowUp' ? i - cols : null;
    if (next === null) return;
    e.preventDefault();
    if (next < 0) input?.focus();
    else all[Math.min(next, all.length - 1)]?.focus();
  }
</script>

<div class="find">
  <div class="bar">
    <span class="glass" aria-hidden="true">⌕</span>
    <input
      bind:this={input}
      bind:value={text}
      type="search"
      aria-label="Search for something to add"
      placeholder="A book, film, show, game, podcast, paper… or paste a link"
      autocomplete="off"
      spellcheck="false"
      maxlength="200"
      onkeydown={onKeydown}
      aria-controls="find-results"
    />
    {#if busy}<span class="spinner" aria-hidden="true"></span>{/if}
  </div>

  <div class="chips" role="group" aria-label="What kind">
    <button type="button" class="chip" aria-pressed={scope === null} onclick={() => (scope = null)}>Everything</button>
    {#each KINDS as t (t)}
      <button type="button" class="chip" aria-pressed={scope === t} onclick={() => (scope = scope === t ? null : t)}>{KIND_LABELS[t]}</button>
    {/each}
  </div>

  {#if looksLikeLink}
    <div class="link-box">
      <p>Add fan fiction, a course, an article or any page from its link: the title, author and summary are read from the page.</p>
      {#if linkImportAvailable()}
        <button type="button" class="primary" onclick={fromLink} disabled={linkBusy}>{linkBusy ? 'Reading the page…' : 'Add from this link'}</button>
      {:else}
        <p class="muted">Reading links needs the search service, which isn't running here.</p>
      {/if}
    </div>
  {/if}

  <p class="status" role="status" aria-live="polite">
    {#if busy && !results.length}Searching…{:else if message}{message}{:else if searched && !results.length}Nothing found for “{searched}”.{:else if results.length}{results.length} found{/if}
  </p>

  {#if results.length}
    <ul id="find-results" class="results" aria-label="Results">
      {#each results as r (r.key)}
        <li>
          <button type="button" class="result" onclick={() => onpick(r)} onkeydown={moveFocus}>
            <span class="thing">
              <MediaObject type={r.category} title={r.title} src={thumbs[r.key]} audiobook={r.audiobook} seed={r.key} />
            </span>
            <span class="what">
              <span class="r-title">{r.title}</span>
              {#if r.creator}<span class="r-by">{r.creator}</span>{/if}
              <span class="r-meta">{[r.subcategory ?? TYPE_LABELS[r.category], year(r)].filter(Boolean).join(' · ')}</span>
              {#if r.description}<span class="r-desc">{r.description}</span>{/if}
              <span class="r-src">From {sourceOf(r).join(', ')}</span>
            </span>
          </button>
        </li>
      {/each}
    </ul>
  {/if}

  <div class="manual">
    <p>{results.length ? "Not what you're looking for?" : 'Nothing to search? Not online?'}</p>
    <button type="button" class="soft" onclick={() => onmanual(looksLikeLink ? '' : text.trim(), scope === 'manga' ? 'book' : scope === 'anime' ? 'series' : scope)}>Add it yourself</button>
  </div>

  {#if used.length}
    <p class="credit">
      Results from {used.map((s) => s.name).join(', ')}.
      {#if used.some((s) => s.id === 'tmdb')}This product uses the TMDB API but is not endorsed or certified by TMDB.{/if}
      Only what you type is sent.
    </p>
  {/if}
</div>

<style>
  .find {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }

  .bar {
    position: relative;
    display: flex;
    align-items: center;
  }

  .glass {
    position: absolute;
    left: 0.85rem;
    color: var(--text-muted);
    font-size: 1.2rem;
    pointer-events: none;
  }

  .bar input {
    width: 100%;
    min-height: 3rem;
    padding: 0 2.6rem;
    border: 2px solid var(--border);
    border-radius: var(--radius-pill);
    background: var(--surface-2);
    color: var(--text);
    font-size: 1.05rem;
  }

  .bar input:focus-visible {
    outline: none;
    border-color: var(--accent);
  }

  .spinner {
    position: absolute;
    right: 0.9rem;
    width: 1rem;
    height: 1rem;
    border: 2px solid var(--border);
    border-top-color: var(--accent);
    border-radius: 50%;
    animation: spin 0.8s linear infinite;
  }

  @keyframes spin {
    to { transform: rotate(1turn); }
  }

  .chips {
    display: flex;
    gap: var(--space-1);
    overflow-x: auto;
    padding-bottom: 2px;
    scrollbar-width: thin;
  }

  .chip {
    flex: none;
    min-height: 2.25rem;
    padding: 0 0.8rem;
    border: 1px solid var(--border);
    border-radius: var(--radius-pill);
    background: var(--surface);
    color: var(--text);
    font-size: var(--text-sm);
    cursor: pointer;
  }

  .chip[aria-pressed='true'] {
    border-color: var(--accent);
    background: var(--accent);
    color: var(--accent-text);
  }

  .status {
    min-height: 1.2em;
    margin: 0;
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .results {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 15rem), 1fr));
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .result {
    display: flex;
    gap: var(--space-3);
    width: 100%;
    height: 100%;
    padding: var(--space-2);
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    background: transparent;
    color: inherit;
    text-align: left;
    cursor: pointer;
  }

  .result:hover,
  .result:focus-visible {
    border-color: var(--border);
    background: var(--surface-2);
  }

  .result:hover .thing,
  .result:focus-visible .thing {
    transform: translateY(-3px);
  }

  .thing {
    flex: none;
    display: flex;
    align-items: flex-end;
    width: 4.6rem;
    padding-bottom: 4px;
    border-bottom: 4px solid color-mix(in srgb, var(--text) 25%, transparent);
    transition: transform var(--duration) var(--ease);
  }

  .what {
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    min-width: 0;
  }

  .r-title {
    font-weight: 700;
    line-height: 1.2;
  }

  .r-by,
  .r-meta,
  .r-src {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .r-src {
    font-size: 0.72rem;
  }

  .r-desc {
    display: -webkit-box;
    margin-top: 0.15rem;
    overflow: hidden;
    font-size: 0.8rem;
    line-height: 1.3;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
  }

  .link-box,
  .manual {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    padding: var(--space-3);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
  }

  .link-box p,
  .manual p {
    flex: 1 1 14rem;
    margin: 0;
    font-size: var(--text-sm);
  }

  .muted,
  .credit {
    color: var(--text-muted);
    font-size: 0.75rem;
  }

  .credit {
    margin: 0;
  }

  .primary,
  .soft {
    min-height: var(--target);
    padding: 0 var(--space-4);
    border-radius: var(--radius-pill);
    font-weight: 700;
    cursor: pointer;
  }

  .primary {
    border: 0;
    background: var(--accent);
    color: var(--accent-text);
  }

  .soft {
    border: 1px solid var(--accent);
    background: transparent;
    color: var(--accent);
  }
</style>
