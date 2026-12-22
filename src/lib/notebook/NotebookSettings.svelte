<script lang="ts">
  import { onMount } from 'svelte';
  import ColorDots from './ColorDots.svelte';
  import { COVERS, COVER_HEX, COVER_LABELS, coverHex, type CoverColor } from './notebookColor';
  import { PAPERS, PAPER_COLORS, PAPER_LABELS, type Page, type Paper } from './page';
  import type { NotebookSettings } from './settings';

  /** How this notebook looks, and the paper of the page on screen. */
  interface Props {
    settings: NotebookSettings & { cover: CoverColor; layout: 'one' | 'two' };
    onchange: (change: Partial<Omit<NotebookSettings, 'at'>>) => void;
    /** The page on screen. Left out for the big notebook, where pages aren't edited. */
    page?: Page;
    onpaper?: (paper: Paper) => void;
    onpapercolor?: (hex: string) => void;
    oneverypage?: () => void;
    onclose: () => void;
  }
  let { settings, onchange, page, onpaper, onpapercolor, oneverypage, onclose }: Props = $props();

  const CREAM = '#fbf7ee';
  const papers = PAPER_COLORS.map((c) => ({ value: c.hex as string, ...c }));
  let dialog = $state<HTMLDialogElement>();
  onMount(() => dialog?.showModal());
</script>

<dialog
  bind:this={dialog}
  class="nb-settings nb-ui"
  aria-labelledby="nb-settings-title"
  oncancel={(e) => { e.preventDefault(); onclose(); }}
  onpointerdown={(e) => { if (e.target === dialog) onclose(); }}
>
  <div class="body">
    <header>
      <h2 id="nb-settings-title">Notebook settings</h2>
      <button type="button" class="primary" onclick={onclose}>Done</button>
    </header>

    <section aria-label="This notebook">
      <h3>Pages side by side</h3>
      <div class="controls" role="group" aria-label="Pages side by side">
        <button type="button" aria-pressed={settings.layout === 'one'} onclick={() => onchange({ layout: 'one' })}>One page</button>
        <button type="button" aria-pressed={settings.layout === 'two'} onclick={() => onchange({ layout: 'two' })}>Two pages</button>
      </div>
      <h3>Cover</h3>
      <ColorDots
        label="Cover colour"
        colors={COVERS.map((c) => ({ value: c, hex: COVER_HEX[c], label: COVER_LABELS[c] }))}
        value={settings.cover}
        hex={coverHex(settings.cover)}
        anyLabel="Any cover colour"
        onpick={(v) => onchange({ cover: v as CoverColor })}
      />
      {#if page}
        <h3>Paper for new pages</h3>
        <div class="controls" role="group" aria-label="Paper for new pages">
          <button type="button" aria-pressed={!settings.paper} onclick={() => onchange({ paper: undefined })}>Same as before</button>
          {#each PAPERS as p (p)}
            <button type="button" aria-pressed={settings.paper === p} onclick={() => onchange({ paper: p })}>{PAPER_LABELS[p]}</button>
          {/each}
        </div>
        <h3>Colour for new pages</h3>
        <div class="controls">
          <button type="button" aria-pressed={!settings.bg} onclick={() => onchange({ bg: undefined })}>Same as before</button>
          <ColorDots label="Colour for new pages" colors={papers} value={settings.bg} hex={settings.bg ?? CREAM} anyLabel="Any colour for new pages" onpick={(v) => onchange({ bg: v })} />
        </div>
      {/if}
    </section>

    {#if page}
      <section aria-label="This page">
        <h2>This page</h2>
        <h3>Paper</h3>
        <div class="controls" role="group" aria-label="Paper pattern">
          {#each PAPERS as p (p)}
            <button type="button" aria-pressed={page.paper === p} onclick={() => onpaper?.(p)}>{PAPER_LABELS[p]}</button>
          {/each}
        </div>
        <h3>Colour</h3>
        <ColorDots label="Page colour" colors={papers} value={page.bg ?? CREAM} hex={page.bg ?? CREAM} anyLabel="Any page colour" onpick={(v) => onpapercolor?.(v)} />
        <div class="controls every"><button type="button" onclick={oneverypage}>Use this paper on every page</button></div>
      </section>
    {/if}
  </div>
</dialog>

<style>
  .nb-settings {
    width: min(26rem, 100vw);
    max-width: none;
    max-height: min(44rem, calc(100dvh - 2rem));
    margin: var(--space-4) var(--space-4) auto auto;
    padding: 0;
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
    color: var(--text);
    box-shadow: var(--shadow);
  }

  /* Light, so a new cover or paper can be seen at once. */
  .nb-settings::backdrop {
    background: rgb(0 0 0 / 0.2);
  }

  @media (max-width: 40rem) {
    .nb-settings {
      width: 100vw;
      max-height: 65dvh;
      margin: auto 0 0;
      border-radius: var(--radius-lg) var(--radius-lg) 0 0;
    }
  }

  .body {
    padding: var(--space-4);
    padding-bottom: calc(var(--space-4) + env(safe-area-inset-bottom));
  }

  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  h2 {
    margin: 0;
    font-size: var(--text-lg);
  }

  h3 {
    margin: var(--space-4) 0 var(--space-2);
    color: var(--text-muted);
    font: 600 var(--text-sm) / 1.4 var(--font-body);
  }

  .controls,
  .nb-settings :global(.controls) {
    justify-content: flex-start;
  }

  section + section {
    margin-top: var(--space-5);
    padding-top: var(--space-4);
    border-top: 1px solid var(--border);
  }

  .every {
    margin-top: var(--space-4);
  }
</style>
