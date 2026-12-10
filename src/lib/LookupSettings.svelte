<script lang="ts">
  import { lookupSetting, setLookup } from './lookupSetting.svelte';
  import { TYPE_LABELS, type Item } from './model';
  import { fillBlanks, listItems } from './db';
  import { AIError, DEFAULT_MODELS, isReady, loadAI, suggestGenres } from './ai';
  import { loadCustomGenres } from './genres';
  import { fillDetails, missingDetails, needsEpisodes, needsMinutes, vagueGenre } from './findCover';
  import { sourceStatus, type SourceStatus } from './search/client';

  let { onchanged = () => {} }: { onchanged?: () => void } = $props();
  let on = $state(lookupSetting.on);

  // --- Covers for things added without one ---
  let missing = $state<Item[] | null>(null);
  let filling = $state(false);
  let progress = $state('');
  let stop: AbortController | null = null;
  const aiSettings = loadAI();
  const aiReady = isReady(aiSettings);
  const aiName = aiSettings.model || (aiSettings.provider === 'ollama' ? DEFAULT_MODELS.ollama : DEFAULT_MODELS.google);
  async function countMissing() {
    missing = missingDetails(await listItems());
  }
  $effect(() => {
    if (on && !missing) void countMissing();
  });
  async function fill() {
    if (!missing?.length) return;
    filling = true;
    stop = new AbortController();
    const total = missing.length;
    const library = await listItems();
    const got = await fillDetails(missing, (done, c, g) => (progress = `Looked at ${done} of ${total}. Found ${c} ${c === 1 ? 'cover' : 'covers'} and ${g} ${g === 1 ? 'category' : 'categories'}.`), stop.signal, library);
    const lengths = got.lengths ? ` and ${got.lengths} ${got.lengths === 1 ? 'length' : 'lengths'}` : '';
    filling = false;
    let found = `Found ${got.covers} ${got.covers === 1 ? 'cover' : 'covers'}, ${got.genres} ${got.genres === 1 ? 'category' : 'categories'}${lengths}.`;

    // What the databases didn't know, Gemma (or whichever model is set up) is asked for.
    let fromAI = 0;
    const ai = loadAI();
    if (isReady(ai) && !stop.signal.aborted) {
      const still = (await listItems()).filter((i) => !i.deletedAt && (!i.genre || vagueGenre(i)));
      if (still.length) {
        const name = ai.model || DEFAULT_MODELS[ai.provider as 'google' | 'ollama'];
        progress = `${found} Asking ${name} about ${still.length} without a category…`;
        try {
          const map = await suggestGenres(ai, still, loadCustomGenres(), (d, t) => (progress = `${found} Asking ${name}: ${d} of ${t}…`));
          for (const i of still) {
            const g = map.get(i.id);
            if (!g) continue;
            await fillBlanks(i.id, { genre: g }, vagueGenre(i));
            fromAI++;
          }
          found += ` ${name} suggested ${fromAI} more ${fromAI === 1 ? 'category' : 'categories'}.`;
        } catch (e) {
          found += ` ${e instanceof AIError ? e.message : 'The AI couldn’t help this time.'}`;
        }
      }
    }
    progress = `${found} Anything still missing can be set by hand on its page.`;
    await countMissing();
    if (got.covers || got.genres || got.lengths || fromAI) onchanged();
  }
  let status = $state<SourceStatus | null>(null);
  let checking = $state(false);

  /** Where each keyed source hands out its key. */
  const SIGN_UP: Record<string, { url: string; how: string }> = {
    tmdb: { url: 'https://www.themoviedb.org/settings/api', how: 'Free account, then Settings → API. A v3 key or a v4 read token both work.' },
    igdb: { url: 'https://dev.twitch.tv/console/apps', how: 'IGDB signs in through Twitch: register an app there and copy its Client ID and a new secret.' },
    googlebooks: { url: 'https://console.cloud.google.com/apis/credentials', how: 'Turn on the Books API in a Google Cloud project, then create an API key.' },
    listennotes: { url: 'https://www.listennotes.com/api/', how: 'The free plan is enough for looking things up.' },
  };

  async function check() {
    checking = true;
    status = await sourceStatus();
    checking = false;
  }
  $effect(() => {
    if (on && !status) void check();
  });
  const kinds = (c: readonly string[]) => c.map((t) => TYPE_LABELS[t as keyof typeof TYPE_LABELS]?.toLowerCase() ?? t).join(', ');
</script>

<section aria-labelledby="s-lookup">
  <h2 id="s-lookup">Lookup</h2>
  <div class="card">
    <label class="switch">
      <input type="checkbox" bind:checked={on} onchange={() => setLookup(on)} aria-describedby="lookup-what" />
      <span><strong>Search for things to add</strong></span>
    </label>
    <div id="lookup-what" class="note">
      <p>Off by default. When on, Add opens with one search across books, films, series, games, podcasts, audiobooks, albums and papers, and can read fan fiction or course pages from a link:</p>
      <ul>
        <li><strong>What's sent:</strong> only what you type in the search (or the link you paste). Nothing from your library, no cookies.</li>
        <li><strong>Where:</strong> to this app's search service, which asks TMDB, IGDB, Google Books, Open Library, iTunes, Listen Notes, Crossref, OpenAlex and Wikidata (whichever are set up). Without the service, your browser asks the free ones directly: Open Library, iTunes, Crossref, OpenAlex and Wikidata.</li>
        <li><strong>What's kept:</strong> only what you pick, saved on this device, with a note of where it came from so it isn't added twice. You can edit everything; the original is kept.</li>
      </ul>
      <p>Those services can see your device's internet address, like any website you visit.</p>
    </div>
  </div>

  {#if on && missing?.length}
    <div class="card sources">
      <h3>Missing covers and categories</h3>
      <p class="note">
        {missing.filter((i) => !i.cover).length} without a cover, {missing.filter((i) => !i.genre || vagueGenre(i)).length} without a clear category, {missing.filter((i) => needsMinutes(i) || needsEpisodes(i)).length} films or series without a length or episode count, such as related titles added before these were looked up.
        Look them up by title? Only empty fields are filled; nothing you've set changes.
      </p>
      {#if aiReady}
        <p class="note">Categories the databases don't know are then asked of {aiName} (only the title, type and creator are sent).</p>
      {:else}
        <p class="note">Tip: set up Gemma under “AI categories” below, and it'll suggest categories the databases don't know.</p>
      {/if}
      <p class="note" role="status">{progress}</p>
      {#if filling}
        <button type="button" class="mini" onclick={() => stop?.abort()}>Stop</button>
      {:else}
        <button type="button" class="mini" onclick={fill}>Fill them in</button>
      {/if}
    </div>
  {:else if on && progress}
    <p class="note" role="status">{progress}</p>
  {/if}

  {#if on}
    <section class="card sources" aria-labelledby="s-sources">
      <h3 id="s-sources">Sources</h3>
      {#if !status}
        <p class="note">{checking ? 'Checking…' : ''}</p>
      {:else}
        {#if status.mode === 'browser'}
          <p class="note">No search service here, so your browser asks the free sources directly. TMDB, IGDB, Google Books and Listen Notes need the service, because their keys must stay on a server.</p>
        {/if}
        <ul class="src-list">
          {#each status.on as s (s.id)}
            <li><span class="dot on" aria-hidden="true">●</span> <strong>{s.name}</strong> <span class="state">On</span> <span class="what">{kinds(s.categories)}</span></li>
          {/each}
          {#each status.waiting as s (s.id)}
            <li>
              <span class="dot" aria-hidden="true">○</span> <strong>{s.name}</strong> <span class="state">Waiting for a key</span> <span class="what">{kinds(s.categories)}</span>
              {#if SIGN_UP[s.id]}<p class="note">{SIGN_UP[s.id]!.how} <a href={SIGN_UP[s.id]!.url} target="_blank" rel="noopener noreferrer">Get a key</a>. Set {s.needs.map((n) => n).join(' and ')}.</p>{/if}
            </li>
          {/each}
        </ul>
        {#if status.waiting.length}
          <details class="note">
            <summary>How to add keys</summary>
            <ol>
              <li>On your computer: copy <code>.env.example</code> to <code>.env</code> in the app's folder and paste each key after its name. Then run <code>npm run keys</code> to check them and restart the app.</li>
              <li>Where the app is hosted (Cloudflare Pages): Settings → Environment variables, add the same names, then deploy again.</li>
            </ol>
            <p>Keys stay on the server. They're never sent to your browser or put in backups. Each source is skipped until its key is there, and the free ones keep working without any.</p>
          </details>
        {/if}
        <button type="button" class="mini" disabled={checking} onclick={check}>{checking ? 'Checking…' : 'Check again'}</button>
      {/if}
    </section>
  {/if}
</section>

<style>
  section:not(.sources) {
    margin-bottom: var(--space-6);
  }

  h2 {
    margin-bottom: var(--space-3);
    font-size: var(--text-lg);
  }

  .card {
    padding: var(--space-3) var(--space-4);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
  }

  .switch {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    min-height: var(--target);
    cursor: pointer;
  }

  .switch input {
    flex: none;
    width: 1.25rem;
    height: 1.25rem;
    margin: 0;
    accent-color: var(--accent);
  }

  .note {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .note p {
    margin: var(--space-2) 0;
  }

  .note ul {
    margin: 0;
    padding-left: var(--space-5);
  }

  .note li {
    margin-bottom: var(--space-1);
  }

  .sources {
    margin-top: var(--space-3);
  }

  h3 {
    margin: 0 0 var(--space-2);
    font-size: var(--text-md, 1rem);
  }

  .src-list {
    margin: 0 0 var(--space-2);
    padding: 0;
    list-style: none;
  }

  .src-list li {
    padding: 0.35rem 0;
    border-bottom: 1px solid var(--border);
  }

  .src-list .note {
    margin: 0.2rem 0 0 1.4rem;
  }

  .dot {
    color: var(--text-muted);
  }

  .dot.on {
    color: var(--success, #2e7d32);
  }

  .state {
    margin-left: var(--space-1);
    font-size: var(--text-sm);
  }

  .what {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .what::before {
    content: '· ';
  }

  details summary {
    min-height: var(--target);
    display: flex;
    align-items: center;
    cursor: pointer;
  }

  .mini {
    min-height: var(--target);
    padding: 0 var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-pill);
    background: var(--surface);
    color: var(--text);
    cursor: pointer;
  }
</style>
