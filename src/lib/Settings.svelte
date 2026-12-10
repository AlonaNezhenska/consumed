<script lang="ts">
  import { loadTheme, saveTheme, type ThemeChoice } from './theme';
  import type { Item } from './model';
  import DataSettings from './DataSettings.svelte';
  import SyncSettings from './SyncSettings.svelte';
  import AccountSettings from './AccountSettings.svelte';
  import MissingDetails from './MissingDetails.svelte';
  import LookupSettings from './LookupSettings.svelte';
  import AISettings from './AISettings.svelte';
  import WidgetSettings from './WidgetSettings.svelte';

  interface Props {
    all: Item[];
    onimported: () => void;
  }
  let { all, onimported }: Props = $props();

  const OPTIONS: { value: ThemeChoice; label: string; hint: string }[] = [
    { value: 'system', label: 'Match device', hint: 'Light or dark, following your device settings' },
    { value: 'light', label: 'Light', hint: 'Warm paper' },
    { value: 'dark', label: 'Dark', hint: 'A reading lamp in a dark room' },
  ];

  let theme = $state<ThemeChoice>(loadTheme());
  $effect(() => saveTheme(theme));
</script>

<MissingDetails {all} onchanged={onimported} />

<section aria-labelledby="s-look">
  <h2 id="s-look">Appearance</h2>
  <fieldset>
    <legend class="visually-hidden">Theme</legend>
    {#each OPTIONS as o (o.value)}
      <label class="option">
        <input type="radio" name="theme" value={o.value} bind:group={theme} />
        <span class="text">
          <span class="label">{o.label}</span>
          <span class="hint">{o.hint}</span>
        </span>
      </label>
    {/each}
  </fieldset>
  <p class="note">
    Animations follow your device's “Reduce motion” setting. Text follows your device's text size and browser zoom.
  </p>
</section>

<DataSettings {all} {onimported} />

<AccountSettings onsynced={onimported} />
<SyncSettings {all} onsynced={onimported} />

<LookupSettings onchanged={onimported} />

<AISettings />

<WidgetSettings {all} />

<section aria-labelledby="s-privacy">
  <h2 id="s-privacy">Privacy</h2>
  <ul class="facts">
    <li><strong>Everything stays on this device.</strong> Your library lives in this browser's storage. There's no account and no server.</li>
    <li><strong>Nothing is sent anywhere.</strong> No analytics, no ads, no tracking, and no outside scripts or fonts.</li>
    <li><strong>Except lookup, if you turn it on.</strong> Then the title you type is sent to Open Library or Wikidata when you tap “Look up”. The Lookup section above says exactly what is sent and where.</li>
    <li><strong>And AI categories, if you set them up.</strong> Then titles and authors (nothing else) go to Google AI Studio, or to Ollama on your own computer, when you tap “Sort into categories”.</li>
    <li><strong>Backups and sync files are yours.</strong> Exported and synced files are saved where you choose (such as your own OneDrive or iCloud Drive folder). Anyone with the file can read it, so keep it somewhere private.</li>
  </ul>
</section>

<style>
  section {
    margin-bottom: var(--space-6);
  }

  h2 {
    margin-bottom: var(--space-3);
    font-size: var(--text-lg);
  }

  fieldset {
    margin: 0;
    padding: 0;
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
    overflow: hidden;
  }

  .option {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    min-height: var(--target);
    padding: var(--space-3) var(--space-4);
    cursor: pointer;
  }

  .option + .option {
    border-top: 1px solid var(--border);
  }

  .option:has(input:focus-visible) {
    outline: 3px solid var(--focus);
    outline-offset: -3px;
  }

  input {
    flex: none;
    width: 1.25rem;
    height: 1.25rem;
    margin: 0;
    accent-color: var(--accent);
  }

  .text {
    display: flex;
    flex-direction: column;
  }

  .label {
    font-weight: 600;
  }

  .hint,
  .note {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .note {
    margin: var(--space-3) 0 0;
  }

  .facts {
    margin: 0;
    padding-left: var(--space-5);
  }

  .facts li {
    margin-bottom: var(--space-2);
  }
</style>
