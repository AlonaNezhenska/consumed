<script lang="ts">
  import { lookupSetting, setLookup } from './lookupSetting.svelte';

  let on = $state(lookupSetting.on);
</script>

<section aria-labelledby="s-lookup">
  <h2 id="s-lookup">Lookup</h2>
  <div class="card">
    <label class="switch">
      <input type="checkbox" bind:checked={on} onchange={() => setLookup(on)} aria-describedby="lookup-what" />
      <span><strong>Look up covers and details</strong></span>
    </label>
    <div id="lookup-what" class="note">
      <p>Off by default. When on, the add and edit forms suggest matching books, films, series, games, albums and podcasts as you type a title:</p>
      <ul>
        <li><strong>What's sent:</strong> only the title you typed. No other fields, nothing from your library, no cookies.</li>
        <li><strong>Books:</strong> to Open Library (openlibrary.org), run by the non-profit Internet Archive. A cover you pick is downloaded from covers.openlibrary.org.</li>
        <li><strong>Films, series, games, albums and podcasts:</strong> to Wikidata (wikidata.org), run by the Wikimedia Foundation.</li>
        <li><strong>What's kept:</strong> only what you pick, saved on this device. You can edit or remove it.</li>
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
