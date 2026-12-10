<script lang="ts">
  /** A stored photo, shown from a temporary blob: URL that is released afterwards. */
  let { image, alt = '' }: { image: Blob; alt?: string } = $props();
  let url = $state<string | null>(null);
  $effect(() => {
    const u = URL.createObjectURL(image);
    url = u;
    return () => URL.revokeObjectURL(u);
  });
</script>

{#if url}<img src={url} {alt} draggable="false" decoding="async" />{/if}

<style>
  img {
    display: block;
    width: 100%;
    height: auto;
    pointer-events: none;
    user-select: none;
  }
</style>
