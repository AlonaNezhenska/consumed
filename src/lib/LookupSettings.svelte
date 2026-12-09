<script lang="ts">
  import { lookupSetting, setLookup } from './lookupSetting.svelte';

  let on = $state(lookupSetting.on);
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
</section>

<style>
  section {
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
</style>
