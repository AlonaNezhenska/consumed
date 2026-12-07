<script lang="ts">
  import { TYPE_ICONS, type ItemType } from './model';

  /** Shows a stored cover image, or the type icon when there is none. */
  interface Props {
    cover?: Blob | undefined;
    type: ItemType;
    alt?: string;
  }
  let { cover, type, alt = '' }: Props = $props();

  let url = $state<string | null>(null);
  $effect(() => {
    if (!cover) {
      url = null;
      return;
    }
    const u = URL.createObjectURL(cover);
    url = u;
    return () => URL.revokeObjectURL(u);
  });
</script>

{#if url}
  <img src={url} {alt} class="cover" decoding="async" />
{:else}
  <span aria-hidden="true">{TYPE_ICONS[type]}</span>
{/if}

<style>
  .cover {
    width: 100%;
    height: 100%;
    object-fit: cover;
    border-radius: inherit;
  }
</style>
