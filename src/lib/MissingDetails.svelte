<script lang="ts">
  /**
   * Everything missing a detail, on one page: what each thing lacks, what the
   * databases know, what Gemma suggests, and what to leave alone. Gemma's
   * suggestions are only saved when you say so, and only empty fields are filled.
   */
  import { AIError, DEFAULT_MODELS, isReady, loadAI } from './ai';
  import { FIELD_LABELS, maxFor, suggestDetails, wantedFields, type DetailField, type DetailValues, type Suggestion } from './aiDetails';
  import { fillBlanks, listItems } from './db';
  import { fillDetails, missingDetails, vagueGenre } from './findCover';
  import { ALL_GENRES, canonicalGenre, genreLabel, loadCustomGenres } from './genres';
  import { lookupSetting } from './lookupSetting.svelte';
  import { missingSummary, type MissingKey } from './missing';
  import { missingIgnore, setIgnored, setItemIgnored } from './missingIgnore.svelte';
  import { KIND_ICONS, KIND_LABELS, kindOf, type Item } from './model';
  import { navigate, routeHash } from './router.svelte';

  interface Props {
    items: Item[];
    onopen: (item: Item) => void;
    onchanged: () => void;
  }
  let { items, onopen, onchanged }: Props = $props();

  const missing = $derived(missingSummary(items, missingIgnore.keys, missingIgnore.items));
  const byId = $derived(new Map(items.map((i) => [i.id, i])));
  const counted = $derived(missing.lines.filter((l) => !l.ignored));
  const ignoredLines = $derived(missing.lines.filter((l) => l.ignored));

  const SHORT: Record<MissingKey, string> = {
    'book-length': 'word count', words: 'word count', 'film-length': 'running time', episodes: 'number of episodes',
    'episode-length': 'episode length', animated: 'animated or not', category: 'genre', cover: 'cover',
  };

  /** Just one kind of gap, or everything. */
  let only = $state<MissingKey | ''>('');
  const current = $derived(counted.find((l) => l.key === only));
  let shown = $state(20);

  let found = $state.raw<Suggestion[]>([]);
  const suggestionFor = $derived(new Map(found.map((s) => [s.item.id, s])));

  /** Each thing with what it lacks; those with a suggestion to look at come first. */
  const things = $derived.by(() => {
    const m = new Map<string, string[]>();
    for (const l of counted) for (const id of l.ids) m.set(id, [...(m.get(id) ?? []), SHORT[l.key]]);
    const ids = current ? current.ids : [...m.keys()];
    return ids
      .filter((id) => byId.has(id))
      .map((id) => ({ item: byId.get(id)!, what: [...new Set(m.get(id) ?? [])] }))
      .sort((a, b) => Number(suggestionFor.has(b.item.id)) - Number(suggestionFor.has(a.item.id)));
  });

  let progress = $state('');
  let stop = $state.raw<AbortController | null>(null);

  // --- The databases: exact answers, saved straight away, only into empty fields ---
  let lookingUp = $state(false);
  async function lookUp() {
    const library = await listItems();
    const skip = new Set(missingIgnore.items);
    const todo = missingDetails(library).filter((i) => !skip.has(i.id));
    if (!todo.length) return;
    lookingUp = true;
    stop = new AbortController();
    const got = await fillDetails(todo, (d) => (progress = `Looked at ${d} of ${todo.length}…`), stop.signal, library);
    lookingUp = false;
    const n = (k: number, one: string, many: string) => (k ? [`${k} ${k === 1 ? one : many}`] : []);
    const list = [...n(got.covers, 'cover', 'covers'), ...n(got.genres, 'genre', 'genres'), ...n(got.lengths, 'length', 'lengths')];
    progress = list.length ? `Found and saved ${list.join(', ')}.` : "The databases didn't know any of these.";
    if (list.length) onchanged();
  }

  // --- Gemma: suggestions, saved only once you approve them ---
  const ai = loadAI();
  const aiReady = isReady(ai);
  const aiName = ai.model || (ai.provider === 'ollama' ? DEFAULT_MODELS.ollama : DEFAULT_MODELS.google);
  const wanted = (i: Item) => wantedFields(i, missingIgnore.keys, missingIgnore.items);
  const askable = $derived(items.filter((i) => !i.deletedAt && wanted(i).length > 0));
  let asking = $state(false);

  /** "itemId:field": what you've ticked, and what you've changed it to. */
  let ticked = $state<Record<string, boolean>>({});
  let values = $state<Record<string, string>>({});
  const keyOf = (id: string, f: DetailField) => `${id}:${f}`;
  const fieldsOf = (s: Suggestion) => Object.keys(s.values) as DetailField[];
  const total = $derived(found.reduce((n, s) => n + fieldsOf(s).length, 0));
  const chosen = $derived(Object.values(ticked).filter(Boolean).length);

  async function askGemma() {
    if (!askable.length) return;
    asking = true;
    stop = new AbortController();
    const all = askable;
    progress = `Asking Gemma about ${all.length} ${all.length === 1 ? 'thing' : 'things'}. This can take a minute.`;
    try {
      const got = await suggestDetails(ai, all, loadCustomGenres(), (d, t) => (progress = `Asked Gemma about ${d} of ${t}…`), stop.signal, fetch, wanted);
      const t: Record<string, boolean> = {};
      const v: Record<string, string> = {};
      for (const s of got) for (const f of fieldsOf(s)) {
        t[keyOf(s.item.id, f)] = true;
        v[keyOf(s.item.id, f)] = f === 'animated' ? (s.values.animated ? 'yes' : 'no') : String(s.values[f]);
      }
      ticked = t;
      values = v;
      found = got;
      only = '';
      progress = got.length ? `Gemma has ${total} ${total === 1 ? 'suggestion' : 'suggestions'}. Change or untick anything that looks wrong, then save.` : "Gemma wasn't sure about any of them.";
    } catch (e) {
      progress = e instanceof AIError ? e.message : 'Gemma couldn’t help this time. Try again later.';
    } finally {
      asking = false;
    }
  }

  /** What you typed, checked; null when it can't be used. */
  function read(s: Suggestion, f: DetailField): DetailValues | null {
    const v = (values[keyOf(s.item.id, f)] ?? '').trim();
    if (!v) return null;
    if (f === 'animated') return { animated: v === 'yes' };
    if (f === 'genre') return v.length <= 40 ? { genre: canonicalGenre(v, loadCustomGenres()) ?? v } : null;
    const n = Number(v.replace(/[ ,]/g, ''));
    return Number.isInteger(n) && n >= 1 && n <= maxFor(f, s.item.type) ? { [f]: n } : null;
  }
  let bad = $state<string[]>([]);

  async function save() {
    const wrong: string[] = [];
    const todo: [Suggestion, DetailValues, number][] = [];
    for (const s of found) {
      let v: DetailValues = {};
      let n = 0;
      for (const f of fieldsOf(s)) {
        if (!ticked[keyOf(s.item.id, f)]) continue;
        const one = read(s, f);
        if (!one) wrong.push(keyOf(s.item.id, f));
        else {
          v = { ...v, ...one };
          n++;
        }
      }
      if (n) todo.push([s, v, n]);
    }
    bad = wrong;
    if (wrong.length) return void (progress = `${wrong.length === 1 ? 'One answer doesn’t' : `${wrong.length} answers don’t`} look right. Change or untick ${wrong.length === 1 ? 'it' : 'them'}.`);
    let saved = 0;
    for (const [s, v, n] of todo) {
      await fillBlanks(s.item.id, v, vagueGenre(s.item));
      saved += n;
    }
    discard();
    progress = `Saved ${saved} ${saved === 1 ? 'detail' : 'details'}.`;
    onchanged();
  }

  function discard() {
    found = [];
    ticked = {};
    values = {};
    bad = [];
    progress = '';
  }

  function ignore(i: Item) {
    setItemIgnored(i.id, true);
    for (const f of Object.keys(FIELD_LABELS) as DetailField[]) delete ticked[keyOf(i.id, f)];
    found = found.filter((s) => s.item.id !== i.id);
  }
  const settings = (e: MouseEvent) => {
    e.preventDefault();
    navigate(routeHash.settings);
  };
</script>

<div class="page">
  {#if missing.total === 0}
    <p class="lead">✓ {ignoredLines.length || missing.ignoredItems.length ? 'Nothing missing that you care about.' : 'Nothing is missing.'}</p>
  {:else}
    <p class="lead">{missing.total} {missing.total === 1 ? 'thing is' : 'things are'} missing something. None of it has to be filled in. Only empty details are ever filled; anything you've set stays.</p>

    {#if !found.length}
      <section class="helpers" aria-label="Fill them in">
        <div class="helper">
          {#if lookupSetting.on}
            <button type="button" class="primary" disabled={asking || lookingUp} onclick={lookUp}>Look them up</button>
            <p>Covers, genres and lengths from the media databases. Only titles are sent.</p>
          {:else}
            <a class="ghost" href={routeHash.settings} onclick={settings}>Turn on lookup</a>
            <p>The media databases know most covers, genres and lengths.</p>
          {/if}
        </div>
        <div class="helper">
          {#if aiReady}
            <button type="button" class="ghost" disabled={asking || lookingUp || !askable.length} onclick={askGemma}>Ask Gemma</button>
            <p>Suggests what the databases don't know; you approve each one. Title, type and creator go to {ai.provider === 'ollama' ? `${aiName} on your own computer` : `Google (${aiName})`}. Never notes or ratings.</p>
          {:else}
            <a class="ghost" href={routeHash.settings} onclick={settings}>Set up Gemma</a>
            <p>Optional. Suggests what the databases don't know, and you approve each one.</p>
          {/if}
        </div>
      </section>
    {/if}
  {/if}

  <p class="progress" role="status">{progress}</p>
  {#if asking || lookingUp}<button type="button" class="ghost" onclick={() => stop?.abort()}>Stop</button>{/if}

  {#if counted.length > 1 && !found.length}
    <div class="chips" role="group" aria-label="Show">
      <button type="button" class="chip" aria-pressed={only === ''} onclick={() => (only = '')}>All {missing.total}</button>
      {#each counted as l (l.key)}
        <button type="button" class="chip" aria-pressed={only === l.key} onclick={() => { only = only === l.key ? '' : l.key; shown = 20; }}>No {SHORT[l.key]}{l.key === 'words' ? ' (stories)' : l.key === 'book-length' ? ' (books)' : ''} {l.count}</button>
      {/each}
    </div>
    {#if current}
      <p class="hint">{current.text}. <button type="button" class="link" onclick={() => { setIgnored(current!.key, true); only = ''; }}>Ignore all {current.count}</button></p>
    {/if}
  {/if}

  {#if things.length}
    <ul class="things" aria-label={found.length ? 'Suggestions to approve' : 'Things missing details'}>
      {#each things.slice(0, Math.max(shown, found.length)) as t (t.item.id)}
        {@const s = suggestionFor.get(t.item.id)}
        {#if !found.length || s}
          <li>
            <div class="head">
              <a href={routeHash.item(t.item.id)} onclick={(e) => { e.preventDefault(); onopen(t.item); }}>{t.item.title}</a>
              <span class="kind"><span aria-hidden="true">{KIND_ICONS[kindOf(t.item)]}</span> {KIND_LABELS[kindOf(t.item)]}</span>
              <button type="button" class="link" aria-label={`Ignore ${t.item.title}`} onclick={() => ignore(t.item)}>Ignore</button>
            </div>
            {#if s}
              <div class="vals">
                {#each fieldsOf(s) as f (f)}
                  {@const k = keyOf(t.item.id, f)}
                  <div class="val" class:off={!ticked[k]}>
                    <label class="tick">
                      <input type="checkbox" bind:checked={ticked[k]} />
                      {FIELD_LABELS[f]}
                    </label>
                    {#if f === 'animated'}
                      <select aria-label={`Animated, for ${t.item.title}`} bind:value={values[k]}><option value="yes">Yes</option><option value="no">No</option></select>
                    {:else}
                      <input
                        class="v"
                        type="text"
                        inputmode={f === 'genre' ? 'text' : 'numeric'}
                        list={f === 'genre' ? 'all-genres' : undefined}
                        aria-label={`${FIELD_LABELS[f]} for ${t.item.title}`}
                        aria-invalid={bad.includes(k) ? 'true' : undefined}
                        bind:value={values[k]}
                      />
                    {/if}
                    <span class="now">now {f === 'genre' && t.item.genre ? genreLabel(t.item.genre) : 'empty'}</span>
                  </div>
                {/each}
              </div>
            {:else}
              <p class="hint">No {t.what.join(', no ')}</p>
            {/if}
          </li>
        {/if}
      {/each}
    </ul>
    {#if !found.length && things.length > shown}
      <button type="button" class="ghost" onclick={() => (shown += 40)}>Show more ({things.length - shown} left)</button>
    {/if}
  {/if}

  {#if found.length}
    <datalist id="all-genres">{#each [...ALL_GENRES, ...loadCustomGenres()] as g (g)}<option value={g}></option>{/each}</datalist>
    <div class="save">
      <button type="button" class="primary" disabled={!chosen} onclick={save}>Save {chosen} of {total}</button>
      <button type="button" class="ghost" onclick={discard}>Discard</button>
    </div>
  {/if}

  {#if (ignoredLines.length || missing.ignoredItems.length) && !found.length}
    <details class="ignored">
      <summary>What you ignored</summary>
      <ul>
        {#each ignoredLines as l (l.key)}
          <li>{l.text} <button type="button" class="link" aria-label={`Don't ignore: ${l.text}`} onclick={() => setIgnored(l.key, false)}>Don't ignore</button></li>
        {/each}
        {#each missing.ignoredItems as id (id)}
          {@const it = byId.get(id)}
          {#if it}<li>{it.title} <button type="button" class="link" aria-label={`Don't ignore ${it.title}`} onclick={() => setItemIgnored(id, false)}>Don't ignore</button></li>{/if}
        {/each}
      </ul>
    </details>
  {/if}
</div>

<style>
  .page {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--space-3);
  }

  p {
    margin: 0;
  }

  .helpers {
    display: grid;
    gap: var(--space-3);
    width: 100%;
  }

  @media (min-width: 40rem) {
    .helpers {
      grid-template-columns: 1fr 1fr;
    }
  }

  .helper {
    display: grid;
    gap: var(--space-2);
    align-content: start;
    justify-items: start;
    padding: var(--space-3) var(--space-4);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
  }

  .helper p,
  .hint,
  .kind,
  .now,
  .ignored {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .progress {
    font-weight: 600;
  }

  .progress:empty {
    display: none;
  }

  .primary,
  .ghost {
    display: inline-flex;
    align-items: center;
    min-height: var(--target);
    padding: 0 var(--space-5);
    border-radius: var(--radius-pill);
    font-weight: 700;
    text-decoration: none;
    cursor: pointer;
  }

  .primary {
    border: 0;
    background: var(--accent);
    color: var(--accent-text);
  }

  .ghost {
    border: 1px solid var(--border);
    background: var(--surface);
    color: var(--text);
  }

  button:disabled {
    opacity: 0.55;
    cursor: default;
  }

  .link {
    min-height: var(--target);
    padding: 0 var(--space-2);
    border: 0;
    background: none;
    color: var(--accent);
    text-decoration: underline;
    cursor: pointer;
  }

  .chips,
  .vals {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .chip {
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

  .things {
    width: 100%;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .things li {
    padding: var(--space-2) 0;
    border-top: 1px solid var(--border);
  }

  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 var(--space-3);
  }

  .head a {
    display: inline-flex;
    align-items: center;
    min-width: 0;
    min-height: var(--target);
    color: var(--text);
    font-weight: 700;
    overflow-wrap: anywhere;
  }

  .head .link {
    margin-left: auto;
  }

  .val {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 var(--space-2);
    padding: 0 var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface);
  }

  .val.off .v,
  .val.off select {
    opacity: 0.6;
    text-decoration: line-through;
  }

  .tick {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--target);
    font-weight: 600;
    cursor: pointer;
  }

  .tick input {
    width: 1.2rem;
    height: 1.2rem;
    margin: 0;
    accent-color: var(--accent);
  }

  .v,
  .val select {
    width: 8.5rem;
    min-height: 2.25rem;
    padding: 0 var(--space-2);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--bg);
  }

  .v[inputmode='numeric'] {
    width: 6rem;
  }

  .v[aria-invalid='true'] {
    border: 2px solid var(--danger);
  }

  .save {
    position: sticky;
    bottom: calc(var(--bar-h, 4rem) + var(--space-2));
    z-index: 2;
    display: flex;
    gap: var(--space-2);
    width: 100%;
    padding: var(--space-2) 0;
    background: var(--bg);
  }

  .ignored summary {
    display: flex;
    align-items: center;
    min-height: var(--target);
    cursor: pointer;
  }
</style>
