<script lang="ts">
  import { loadTheme, saveTheme, type ThemeChoice } from './theme';
  import type { Item } from './model';
  import DataSettings from './DataSettings.svelte';
  import SyncSettings from './SyncSettings.svelte';
  import AccountSettings from './AccountSettings.svelte';
  import { missingSummary } from './missing';
  import { missingIgnore } from './missingIgnore.svelte';
  import { navigate, routeHash } from './router.svelte';
  import LookupSettings from './LookupSettings.svelte';
  import AISettings from './AISettings.svelte';
  import WidgetSettings from './WidgetSettings.svelte';

  interface Props {
    all: Item[];
    onimported: () => void | Promise<void>;
  }
  let { all, onimported }: Props = $props();

  const OPTIONS: { value: ThemeChoice; label: string; hint: string }[] = [
    { value: 'system', label: 'Match device', hint: 'Light or dark, following your device settings' },
    { value: 'light', label: 'Light', hint: 'Warm paper' },
    { value: 'dark', label: 'Dark', hint: 'A reading lamp in a dark room' },
  ];

  const missing = $derived(missingSummary(all, missingIgnore.keys, missingIgnore.items));

  const PARTS = [['s-look', 'Appearance'], ['s-data', 'Backups'], ['s-account', 'Account'], ['s-sync', 'Sync file'], ['s-lookup', 'Lookup'], ['s-ai', 'Gemma'], ['s-widget', 'Widget'], ['s-privacy', 'Privacy']] as const;
  function jump(id: string) {
    const h = document.getElementById(id);
    if (!h) return;
    h.tabIndex = -1;
    h.focus({ preventScroll: true });
    h.scrollIntoView({ block: 'start' });
  }

  let theme = $state<ThemeChoice>(loadTheme());
  $effect(() => saveTheme(theme));
</script>

<nav class="jump" aria-label="In Settings">
  <a class="missing" href={routeHash.missing} onclick={(e) => { e.preventDefault(); navigate(routeHash.missing); }}>Missing details{missing.total ? ` (${missing.total})` : ''}</a>
  {#each PARTS as [id, label] (id)}
    <button type="button" onclick={() => jump(id)}>{label}</button>
  {/each}
</nav>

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
    <li><strong>Your library lives on this device.</strong> You don't need an account, and nothing is sent anywhere unless you turn on one of the things below.</li>
    <li><strong>No tracking.</strong> No analytics, no ads, and no outside scripts or fonts.</li>
    <li><strong>If you sign in to an account,</strong> a copy of your library (covers and notes too) is kept online so your devices match. Sign out and it stays on this device only from then on.</li>
    <li><strong>If you turn on lookup,</strong> the titles you search for go to the media databases listed under Lookup.</li>
    <li><strong>If you set up Gemma,</strong> titles, types and creators go to Google, or to Ollama on your own computer, when you press “Ask Gemma”. Never notes, quotes, ratings or dates.</li>
    <li><strong>Backups and sync files are yours.</strong> Exported and synced files are saved where you choose (such as your own OneDrive or iCloud Drive folder). Anyone with the file can read it, so keep it somewhere private.</li>
  </ul>
</section>

<style>
  .jump {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-bottom: var(--space-5);
  }

  .jump a,
  .jump button {
    display: inline-flex;
    align-items: center;
    min-height: var(--target);
    padding: 0 var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-pill);
    background: var(--surface);
    color: var(--text);
    font-size: var(--text-sm);
    text-decoration: none;
    cursor: pointer;
  }

  .jump .missing {
    font-weight: 700;
  }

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
