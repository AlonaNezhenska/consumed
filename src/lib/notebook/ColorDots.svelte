<script lang="ts">
  /** A row of colour dots, with the browser's own picker at the end for any other. */
  interface Props {
    label: string;
    colors: readonly { value: string; hex: string; label: string }[];
    /** The one in use; its dot is marked. */
    value: string | undefined;
    /** What the picker starts from. */
    hex: string;
    anyLabel?: string;
    onpick: (value: string) => void;
  }
  let { label, colors, value, hex, anyLabel, onpick }: Props = $props();
</script>

<div class="controls" role="group" aria-label={label}>
  {#each colors as c (c.value)}
    <button type="button" class="dot" style:--sw={c.hex} aria-pressed={value === c.value} title={c.label} onclick={() => onpick(c.value)}>
      <span class="visually-hidden">{c.label}</span>
    </button>
  {/each}
  {#if anyLabel}
    <label class="any-color" title="Any colour">
      <input type="color" value={hex} oninput={(e) => onpick(e.currentTarget.value)} />
      <span class="visually-hidden">{anyLabel}</span>
    </label>
  {/if}
</div>
