<script lang="ts">
  import { lookupSetting, setLookup } from './lookupSetting.svelte';
  import { TYPE_LABELS, type Item } from './model';
  import { sourceStatus, type SourceStatus } from './search/client';

  let { onchanged = () => {} }: { onchanged?: () => void } = $props();
  let on = $state(lookupSetting.on);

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
