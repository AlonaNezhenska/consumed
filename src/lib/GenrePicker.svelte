<script lang="ts">
  import { tick } from 'svelte';
  import {
    ALL_GENRES, GENRES, OWN_GENRE_SWATCHES, addCustomGenre, canonicalGenre, genreColor, genrePillsFor,
    loadCustomGenreList, mainGenre, searchGenres, subgenreOf, subgenresFor,
  } from './genres';

  /**
   * One place to pick a genre or a subgenre. Picking Cyberpunk is enough:
   * Science fiction comes with it. Your own can have a shelf of its own or
   * stand on another genre's shelf.
   */
  interface Props {
    /** The chosen name: a genre, or a subgenre. Empty for none. */
    value: string;
    /** Type (or manga, anime), for which genres to suggest. */
    kind: string;
    id: string;
    error?: string | undefined;
  }
  let { value = $bindable(), kind, id, error }: Props = $props();

  let custom = $state.raw(loadCustomGenreList());
  let query = $state('');
  let input = $state<HTMLInputElement>();

  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const color = (g: string) => genreColor(g, custom);
  const main = $derived(value.trim() ? mainGenre(value, custom) : '');
  const sub = $derived(value.trim() ? subgenreOf(value, custom) : undefined);
  const subs = $derived(main ? subgenresFor(main, custom) : []);
  const found = $derived(searchGenres(query, custom));
  const known = $derived([...ALL_GENRES, ...custom.map((g) => g.name)]);
  const isNew = $derived(!!query.trim() && !known.some((g) => same(g, query)));

  /** Likely ones for this type, then yours. */
  const suggestions = $derived([...new Set([...genrePillsFor(kind), ...custom.filter((g) => !g.parent).map((g) => g.name)])]);

  async function pick(g: string) {
    value = g;
    query = '';
    making = false;
    await tick();
  }

  async function clear() {
    value = '';
    await tick();
    input?.focus();
  }

  // --- Your own ---
  let making = $state(false);
  let parent = $state('');
  let ownColor = $state(OWN_GENRE_SWATCHES[0]!);

  function startOwn() {
    making = true;
    parent = main;
  }

  function saveOwn() {
    const name = query.trim().slice(0, 40);
    if (!name) return;
    addCustomGenre(name, ownColor, parent || undefined);
    custom = loadCustomGenreList();
    void pick(name);
  }

  function onkeydown(e: KeyboardEvent) {
    if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      const exact = canonicalGenre(query, custom.map((g) => g.name));
      if (exact && known.some((g) => same(g, query))) void pick(exact);
      else if (found[0]) void pick(found[0]);
      else if (query.trim()) startOwn();
    } else if (e.key === 'Escape' && query) {
      e.preventDefault();
      e.stopPropagation();
      query = '';
      making = false;
    }
  }
</script>

<fieldset class="field" data-field="genre" tabindex="-1" aria-describedby={error ? `${id}-e` : undefined}>
  <legend>Genre <span class="opt">optional</span></legend>

  {#if value.trim()}
    <p class="chosen">
      <span class="dot" style:background={color(value)} aria-hidden="true"></span>
      <span class="name">{main}{#if sub}<span class="sep" aria-hidden="true">›</span><span class="visually-hidden">, </span>{sub}{/if}</span>
      <button type="button" class="clear" aria-label={`Remove genre ${value}`} onclick={clear}>✕</button>
    </p>
    {#if subs.length}
      <div class="pills" role="group" aria-label={`Subgenres of ${main}`}>
        {#each subs as s (s)}
          <button type="button" class="pill" aria-pressed={!!sub && same(sub, s)} onclick={() => pick(sub && same(sub, s) ? main : s)}>
            <span class="dot" style:background={color(s)} aria-hidden="true"></span>{s}
          </button>
        {/each}
      </div>
    {/if}
  {/if}

  <input
    bind:this={input}
    bind:value={query}
    {id}
    type="search"
    maxlength="40"
    autocomplete="off"
    enterkeyhint="done"
    aria-label={value.trim() ? 'Change the genre' : 'Find a genre or subgenre'}
    placeholder={value.trim() ? 'Change it: type any genre' : 'Type any genre, like cyberpunk'}
    {onkeydown}
  />

  {#if query.trim()}
    <div class="pills" role="group" aria-label="Genres found">
      {#each found as g (g)}
        {@const in_ = subgenreOf(g, custom) ? mainGenre(g, custom) : ''}
        <button type="button" class="pill" onclick={() => pick(g)}>
          <span class="dot" style:background={color(g)} aria-hidden="true"></span>{g}{#if in_}<span class="in"> in {in_}</span>{/if}
        </button>
      {/each}
      {#if isNew && !making}
        <button type="button" class="pill own" onclick={startOwn}>＋ Add “{query.trim()}”</button>
      {/if}
    </div>
    {#if making && isNew}
      <div class="make">
        <label for={`${id}-parent`}>Where does “{query.trim()}” go?</label>
        <select id={`${id}-parent`} bind:value={parent}>
          <option value="">A shelf of its own</option>
          {#each [...GENRES.filter((g) => g !== 'Manga'), ...custom.filter((g) => !g.parent).map((g) => g.name)] as g (g)}<option value={g}>On the {g} shelf</option>{/each}
        </select>
        {#if !parent}
          <div class="colors" role="radiogroup" aria-label="Colour for your genre">
            {#each OWN_GENRE_SWATCHES as c, n (c)}
              <button type="button" class="swatch" role="radio" aria-checked={ownColor === c} aria-label={`Colour ${n + 1}`} style:background={c} onclick={() => (ownColor = c)}></button>
            {/each}
            <label class="swatch any">
              <span class="visually-hidden">Any colour</span>
              <input type="color" bind:value={ownColor} />
            </label>
          </div>
        {/if}
        <button type="button" class="save" onclick={saveOwn}>Add genre</button>
      </div>
    {/if}
  {:else if !value.trim()}
    <div class="pills" role="group" aria-label="Genre suggestions">
      {#each suggestions as g (g)}
        <button type="button" class="pill" onclick={() => pick(g)}><span class="dot" style:background={color(g)} aria-hidden="true"></span>{g}</button>
      {/each}
    </div>
  {/if}
  {#if error}<p class="error" id={`${id}-e`}>{error}</p>{/if}
</fieldset>

<style>
  .field {
    margin: 0 0 var(--space-4);
    padding: 0;
    border: 0;
    min-width: 0;
  }

  legend,
  label {
    display: block;
    margin-bottom: var(--space-1);
    font-size: var(--text-sm);
    font-weight: 600;
  }

  .opt {
    color: var(--text-muted);
    font-weight: 400;
  }

  input[type='search'],
  select {
    width: 100%;
    min-height: var(--target);
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--bg);
  }

  .chosen {
    display: inline-flex;
    align-items: center;
    max-width: 100%;
    min-height: var(--target);
    margin: 0 0 var(--space-2);
    padding-left: var(--space-3);
    border: 2px solid var(--accent);
    border-radius: var(--radius-pill);
    font-weight: 700;
  }

  .name {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .sep {
    margin: 0 0.35rem;
  }

  .clear {
    flex: none;
    width: var(--target);
    min-height: var(--target);
    border: 0;
    border-radius: 50%;
    background: none;
    color: var(--text-muted);
    cursor: pointer;
  }

  .pills {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin: var(--space-2) 0;
  }

  .pill {
    display: inline-flex;
    align-items: center;
    min-height: var(--target);
    padding: 0 var(--space-3);
    border: 2px solid transparent;
    border-radius: var(--radius-pill);
    background: var(--surface-2);
    font-size: var(--text-sm);
    text-align: left;
    cursor: pointer;
  }

  .pill[aria-pressed='true'] {
    border-color: var(--accent);
    background: var(--surface);
    font-weight: 700;
  }

  .pill.own {
    border: 1px dashed var(--text-muted);
    background: none;
  }

  .in {
    margin-left: 0.3rem;
    color: var(--text-muted);
  }

  .dot {
    flex: none;
    width: 0.75rem;
    height: 0.75rem;
    margin-right: 0.45rem;
    border-radius: 50%;
    box-shadow: 0 0 0 1px rgb(0 0 0 / 0.2);
  }

  .make {
    padding: var(--space-3);
    border-radius: var(--radius-md);
    background: var(--surface-2);
  }

  .colors {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-top: var(--space-3);
  }

  .swatch {
    position: relative;
    width: 2.25rem;
    height: 2.25rem;
    margin: 0;
    padding: 0;
    border: 2px solid var(--surface);
    border-radius: 50%;
    box-shadow: 0 0 0 1px var(--border);
    cursor: pointer;
  }

  .swatch[aria-checked='true'] {
    box-shadow: 0 0 0 3px var(--text);
  }

  .any {
    background: conic-gradient(red, yellow, lime, aqua, blue, magenta, red);
  }

  .any input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    opacity: 0;
    cursor: pointer;
  }

  .save {
    min-height: var(--target);
    margin-top: var(--space-3);
    padding: 0 var(--space-5);
    border: 0;
    border-radius: var(--radius-pill);
    background: var(--accent);
    color: var(--accent-text);
    font-weight: 700;
    cursor: pointer;
  }

  .error {
    margin: var(--space-1) 0 0;
    color: var(--danger);
    font-size: var(--text-sm);
    font-weight: 600;
  }
</style>
