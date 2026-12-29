<script lang="ts">
  import { TYPE_ICONS, type ItemType } from './model';
  import { clothOf, coverColor, type SpineSize } from './spines';

  /** The back of one thing: a book's cloth spine, or the edge of a case for films, games and music. */
  interface Props {
    title: string;
    by?: string | undefined;
    type: ItemType;
    seed: string;
    cover?: Blob | undefined;
    size: SpineSize;
    /** How many are in it, for a collection. */
    count?: number;
  }
  let { title, by, type, seed, cover, size, count }: Props = $props();

  let own = $state<string | null>(null);
  $effect(() => {
    own = null;
    if (!cover) return;
    let current = true;
    void coverColor(cover).then((c) => current && (own = c));
    return () => (current = false);
  });
  const paper = $derived(type === 'book' || type === 'fanfiction' || type === 'article');
</script>

<span class="back" class:case={!paper} class:set={!!count} style:width={`${size.w}px`} style:height={`${size.h}px`} style:--c={own ?? clothOf(seed)}>
  <span class="top" aria-hidden="true">{count ?? (paper ? '' : TYPE_ICONS[type])}</span>
  <span class="title" class:long={title.length > 26} aria-hidden="true">{title}</span>
  {#if by && paper}<span class="by" aria-hidden="true">{by}</span>{/if}
</span>

<style>
  .back {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    box-sizing: border-box;
    padding: 9px 3px 10px;
    border-radius: 3px 3px 1px 1px;
    overflow: hidden;
    /* Rounded like a spine: light down the left, dark at both edges; gold bands top and bottom. */
    background:
      linear-gradient(90deg, rgb(0 0 0 / 0.38), rgb(255 255 255 / 0.16) 22%, transparent 48%, rgb(0 0 0 / 0.42)),
      linear-gradient(180deg, transparent 26px, #d8ae62 26px 28px, transparent 28px 31px, #d8ae62 31px 32px, transparent 32px calc(100% - 20px), #d8ae62 calc(100% - 20px) calc(100% - 18px), transparent calc(100% - 18px)),
      var(--c);
    box-shadow: 1px 2px 4px rgb(0 0 0 / 0.35);
    color: #fbf1dc;
    text-shadow: 0 1px 1px rgb(0 0 0 / 0.6);
  }

  .case {
    border-radius: 1px;
    background:
      linear-gradient(90deg, rgb(255 255 255 / 0.22), transparent 12% 86%, rgb(0 0 0 / 0.4)),
      linear-gradient(180deg, #17151a 0 30px, transparent 30px calc(100% - 8px), #17151a calc(100% - 8px)),
      var(--c);
  }

  .top {
    flex: none;
    height: 18px;
    font-size: 0.8rem;
    font-weight: 700;
    line-height: 18px;
  }

  .title {
    flex: 1;
    min-height: 0;
    max-width: 100%;
    padding-top: 4px;
    overflow: hidden;
    writing-mode: vertical-rl;
    font-family: var(--font-serif, Georgia, serif);
    font-size: 0.95rem;
    font-weight: 700;
    line-height: 1.1;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .title.long {
    font-size: 0.78rem;
    white-space: normal;
  }

  .case .title {
    font-family: inherit;
    font-size: 0.82rem;
  }

  .set .title {
    font-size: 1.15rem;
  }

  .by {
    flex: none;
    max-height: 36%;
    margin-bottom: 14px;
    overflow: hidden;
    writing-mode: vertical-rl;
    font-size: 0.66rem;
    line-height: 1.1;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
