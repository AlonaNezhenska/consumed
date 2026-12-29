<script lang="ts">
  import type { Zoom } from './zoom.svelte';

  /** Zoom out, back to 100%, zoom in. */
  let { zoom, what }: { zoom: Zoom; what: string } = $props();
  const percent = $derived(Math.round(zoom.value * 100));
</script>

<div class="zoom" role="group" aria-label={`Zoom the ${what}`} title="Pinch on a touchpad, or Ctrl + mouse wheel">
  <button type="button" aria-label="Zoom out" disabled={zoom.value <= zoom.min} onclick={() => zoom.set(zoom.value / 1.2)}><span aria-hidden="true">−</span></button>
  <button type="button" class="now" aria-label={`${percent}%. Back to 100%`} onclick={() => zoom.set(1)}>{percent}%</button>
  <button type="button" aria-label="Zoom in" disabled={zoom.value >= zoom.max} onclick={() => zoom.set(zoom.value * 1.2)}><span aria-hidden="true">+</span></button>
</div>

<style>
  .zoom {
    display: inline-flex;
    border: 1px solid var(--border);
    border-radius: var(--radius-pill);
    background: var(--surface);
  }

  button {
    min-width: var(--target);
    min-height: var(--target);
    padding: 0;
    border: 0;
    border-radius: var(--radius-pill);
    background: none;
    color: var(--text);
    font-size: 1.2rem;
    font-weight: 600;
    cursor: pointer;
  }

  .now {
    min-width: 3.4rem;
    font-size: var(--text-sm);
  }

  button:disabled {
    opacity: 0.45;
    cursor: default;
  }
</style>
