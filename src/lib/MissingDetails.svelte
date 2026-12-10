<script lang="ts">
  /**
   * Missing details at a glance, at the top of Settings: what's missing, and
   * two ways to fill it: the media databases (exact), then Gemma (suggestions you approve).
   */
  import { onMount, tick } from 'svelte';
  import AIFill from './AIFill.svelte';
  import { DEFAULT_MODELS, isReady, loadAI } from './ai';
  import { listItems } from './db';
  import { fillDetails, missingDetails } from './findCover';
  import { lookupSetting } from './lookupSetting.svelte';
  import { GOTO_KEY, missingSummary } from './missing';
  import { missingIgnore, setIgnored } from './missingIgnore.svelte';
  import MissingReview from './MissingReview.svelte';
  import { navigate, routeHash } from './router.svelte';
  import type { Item } from './model';

  let { all, onchanged = () => {} }: { all: Item[]; onchanged?: () => void } = $props();

  const summary = $derived(missingSummary(all, missingIgnore.keys, missingIgnore.items));
  const ignoredLines = $derived(summary.lines.filter((l) => l.ignored));
  let reviewing = $state(false);
  const ai = loadAI();
  const aiReady = isReady(ai);
  const aiName = ai.model || (ai.provider === 'ollama' ? DEFAULT_MODELS.ollama : DEFAULT_MODELS.google);

  let filling = $state(false);
  let progress = $state('');
  let stop: AbortController | null = null;
  let card = $state<HTMLElement>();

  onMount(() => {
    // Arrived from the shelf's "Fix it"?
    if (sessionStorage.getItem(GOTO_KEY) === 'missing') {
      sessionStorage.removeItem(GOTO_KEY);
      void tick().then(() => setTimeout(() => card?.scrollIntoView({ block: 'start' }), 50));
    }
  });

  const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  async function lookUp() {
    const library = await listItems();
    const todo = missingDetails(library);
    if (!todo.length) return;
    filling = true;
    stop = new AbortController();
    const got = await fillDetails(todo, (d, c, g) => (progress = `Looked at ${d} of ${todo.length}. Found ${c} ${c === 1 ? 'cover' : 'covers'} and ${g} ${g === 1 ? 'category' : 'categories'} so far.`), stop.signal, library);
    filling = false;
    const lengths = got.lengths ? `, ${got.lengths} ${got.lengths === 1 ? 'length' : 'lengths'}` : '';
    progress = `Found ${got.covers} ${got.covers === 1 ? 'cover' : 'covers'}, ${got.genres} ${got.genres === 1 ? 'category' : 'categories'}${lengths}.${aiReady ? ` For the rest, ask ${aiName} below.` : ''}`;
    if (got.covers || got.genres || got.lengths) onchanged();
    window.dispatchEvent(new CustomEvent('consumed:filled'));
  }
</script>

<section id="missing" class="missing" class:clear={summary.total === 0} aria-labelledby="s-missing" bind:this={card}>
  <h2 id="s-missing">{summary.total ? '⚠ Missing details' : '✓ Nothing missing'}</h2>
  {#if summary.total === 0}
    <p class="note">{ignoredLines.length ? 'Nothing missing that you care about.' : 'Every book, film and series has its cover, category and length.'}</p>
  {:else}
    <ul class="lines">
      {#each summary.lines.filter((l) => !l.ignored) as l (l.key)}
        <li><span class="dot" aria-hidden="true">⚠</span> {l.text}</li>
      {/each}
    </ul>
    <button type="button" class="ghost review" aria-expanded={reviewing} onclick={() => (reviewing = !reviewing)}>{reviewing ? 'Close review' : 'Review them'}</button>
    {#if reviewing}<MissingReview items={all} onopen={(i) => navigate(routeHash.item(i.id))} />{/if}
    <p class="note">Only empty fields are ever filled; anything you've set stays as it is.</p>

    <div class="actions">
      <div class="step">
        <h3>1. Look them up</h3>
        <p class="note">Exact covers, categories and lengths from TMDB, Open Library and the other databases.</p>
        {#if !lookupSetting.on}
          <button type="button" class="ghost" onclick={() => jump('s-lookup')}>Turn on lookup first</button>
        {:else if filling}
          <button type="button" class="ghost" onclick={() => stop?.abort()}>Stop</button>
        {:else}
          <button type="button" class="primary" onclick={lookUp}>Look them up</button>
        {/if}
        <p class="note" role="status">{progress}</p>
      </div>

      <div class="step">
        <h3>2. Fill the rest with Gemma</h3>
        {#if aiReady}
          <AIFill {onchanged} embedded />
        {:else}
          <p class="note">Gemma can suggest categories, word counts, episodes and lengths the databases don't know; you approve each one. It needs a free Google AI Studio key.</p>
          <button type="button" class="ghost" onclick={() => jump('s-ai')}>Set up Gemma</button>
        {/if}
      </div>
    </div>
  {/if}
  {#if summary.total === 0 && (ignoredLines.length || summary.ignoredItems.length)}
    <button type="button" class="ghost review" aria-expanded={reviewing} onclick={() => (reviewing = !reviewing)}>{reviewing ? 'Close review' : 'Review what you ignored'}</button>
    {#if reviewing}<MissingReview items={all} onopen={(i) => navigate(routeHash.item(i.id))} />{/if}
  {/if}
  {#if ignoredLines.length}
    <p class="ignored">
      Ignored:
      {#each ignoredLines as l, k (l.key)}{k ? ' · ' : ''}{l.text} <button type="button" class="tiny" onclick={() => setIgnored(l.key, false)} aria-label={`Don't ignore: ${l.text}`}>Don't ignore</button>{/each}
    </p>
  {/if}
</section>

<style>
  .review {
    margin: var(--space-1) 0 var(--space-3);
  }

  .tiny {
    margin-left: var(--space-2);
    padding: 0 var(--space-2);
    border: 1px solid var(--border);
    border-radius: var(--radius-pill);
    background: var(--surface);
    color: var(--text);
    font-size: var(--text-xs, 0.75rem);
    cursor: pointer;
  }

  .ignored {
    margin: var(--space-2) 0 0;
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .missing {
    margin-bottom: var(--space-6);
    padding: var(--space-4);
    border: 2px solid var(--warn, #c98a1a);
    border-radius: var(--radius-md);
    background: color-mix(in srgb, var(--warn, #c98a1a) 10%, var(--surface));
    scroll-margin-top: calc(var(--header-h, 4rem) + var(--space-3));
  }

  .missing.clear {
    border-color: var(--border);
    background: var(--surface);
  }

  h2 {
    margin: 0 0 var(--space-2);
    font-size: var(--text-lg);
  }

  h3 {
    margin: 0 0 var(--space-1);
    font-size: var(--text-base);
  }

  .lines {
    display: grid;
    gap: var(--space-1);
    margin: 0 0 var(--space-2);
    padding: 0;
    list-style: none;
    font-weight: 600;
  }

  .note {
    margin: var(--space-1) 0;
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .note:empty {
    display: none;
  }

  .actions {
    display: grid;
    gap: var(--space-3);
    margin-top: var(--space-3);
  }

  .step {
    padding: var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface);
  }

  button {
    min-height: var(--target);
    margin-top: var(--space-1);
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

  .ghost {
    border: 1px solid var(--border);
    background: var(--surface);
    color: var(--text);
  }
</style>
