<script lang="ts">
  import { addItem, createGroup, linkItems, setCover, setMeta, unlinkItems } from './db';
  import { suggestName } from './groups';
  import { ITEM_TYPES, TYPE_LABELS, today, type Item } from './model';
  import { findByHint, hintKey, normTitle } from './meta';
  import { findCover } from './findCover';
  import { navigate, routeHash } from './router.svelte';
  import { lookupSetting } from './lookupSetting.svelte';
  import { getDetails } from './search/client';
  import { LINK_KINDS, LINK_LABELS, type LinkKind, type MediaResult, type RelationHint } from './search/types';

  /**
   * How this item connects to others in your library: the series it's part
   * of, its seasons, sequels, adaptations, spin-offs. Links are made by you
   * (here, or by approving a suggestion); nothing is ever merged.
   */
  interface Props {
    item: Item;
    library: Item[];
    onchanged: () => void;
  }
  let { item, library, onchanged }: Props = $props();

  const byId = $derived(new Map(library.filter((i) => !i.deletedAt).map((i) => [i.id, i])));
  const linked = $derived(
    (item.links ?? [])
      .map((l) => ({ kind: l.kind, other: byId.get(l.to) }))
      .filter((l): l is { kind: LinkKind; other: Item } => !!l.other)
      .sort((a, b) => LINK_KINDS.indexOf(a.kind) - LINK_KINDS.indexOf(b.kind) || a.other.title.localeCompare(b.other.title, undefined, { numeric: true })),
  );

  let busy = $state(false);
  let message = $state('');

  async function run(fn: () => Promise<unknown>, done: string) {
    busy = true;
    message = '';
    try {
      await fn();
      message = done;
      onchanged();
    } catch {
      message = "Couldn't change that. Try again.";
    } finally {
      busy = false;
    }
  }

  // --- Linking by hand ---
  let adding = $state(false);
  let kind = $state<LinkKind>('related');
  let query = $state('');
  const matches = $derived.by(() => {
    const q = normTitle(query);
    if (q.length < 1) return [];
    const taken = new Set((item.links ?? []).map((l) => l.to));
    return [...byId.values()]
      .filter((i) => i.id !== item.id && !taken.has(i.id) && normTitle(i.title).includes(q))
      .slice(0, 6);
  });

  function link(other: Item) {
    void run(() => linkItems(item.id, other.id, kind), `Linked to “${other.title}”.`);
    query = '';
  }

  // --- Suggestions from search ---
  let suggestions = $state<RelationHint[] | null>(null);
  let finding = $state(false);
  const canFind = $derived(lookupSetting.on && !!item.meta?.source && item.meta.source.provider !== 'url');

  async function findRelated() {
    const src = item.meta?.source;
    if (!src) return;
    finding = true;
    message = '';
    try {
      const r: MediaResult = {
        key: `${src.provider}:${src.id}`, provider: src.provider, providerId: src.id, category: item.type, title: item.meta?.original?.title ?? item.title,
        ...(item.meta?.released ? { released: item.meta.released } : {}),
        ...(item.meta?.identifiers ? { identifiers: item.meta.identifiers } : {}),
      };
      const full = await getDetails(r);
      const off = new Set(item.meta?.dismissed ?? []);
      const taken = new Set((item.links ?? []).map((l) => l.to));
      const seen = new Set<string>();
      suggestions = (full?.relations ?? []).filter((h) => {
        const k = hintKey(h);
        if (off.has(k) || seen.has(k)) return false;
        seen.add(k);
        const have = findByHint(library, h);
        return !(have && taken.has(have.id));
      });
      if (!suggestions.length) message = 'No new related titles found.';
    } catch {
      message = "Couldn't look for related titles right now.";
    } finally {
      finding = false;
    }
  }

  function approve(h: RelationHint, status: 'want' | 'finished' = 'want') {
    void run(async () => {
      let other = findByHint(library, h);
      if (!other) {
        const type = h.category && (ITEM_TYPES as readonly string[]).includes(h.category) ? h.category : item.type;
        const found = await findCover({ title: h.title, category: type, provider: h.provider, providerId: h.providerId, coverUrl: h.coverUrl, released: h.released }, { cover: true, genre: true, minutes: type === 'movie' || type === 'series', episodes: type === 'series' && status === 'finished' && !h.episodes });
        other = await addItem({
          type, title: h.title, status, dateFinished: today(), ...(found.creator ? { creator: found.creator } : {}), ...(found.genre ? { genre: found.genre } : item.genre ? { genre: item.genre } : {}), ...(found.animated ? { animated: true } : {}), ...(found.minutes && (type === 'movie' || type === 'series') ? { minutes: found.minutes } : {}), ...(type === 'series' && status === 'finished' && (h.episodes || found.episodes) ? { episodes: h.episodes || found.episodes } : {}),
          meta: {
            ...(h.provider && h.providerId ? { source: { provider: h.provider, id: h.providerId } } : {}),
            ...(h.released ? { released: h.released } : {}),
          },
        });
        if (found.cover) await setCover(other.id, found.cover).catch(() => {});
      }
      await linkItems(item.id, other.id, h.kind);
      suggestions = suggestions?.filter((x) => x !== h) ?? null;
    }, findByHint(library, h) ? `Linked to “${h.title}”.` : status === 'finished' ? `Added “${h.title}” as finished and linked it.` : `Added “${h.title}” to Want and linked it.`);
  }

  function reject(h: RelationHint) {
    void run(async () => {
      await setMeta(item.id, { ...item.meta, dismissed: [...(item.meta?.dismissed ?? []), hintKey(h)] });
      suggestions = suggestions?.filter((x) => x !== h) ?? null;
    }, `“${h.title}” won't be suggested again.`);
  }
</script>

<section class="connections" aria-labelledby="conn-title">
  <h2 id="conn-title">Connections</h2>

  {#if linked.length}
    <ul class="links">
      {#each linked as l (l.other.id + l.kind)}
        <li>
          <span class="kind">{LINK_LABELS[l.kind]}</span>
          <a href={routeHash.item(l.other.id)} onclick={(e) => { e.preventDefault(); navigate(routeHash.item(l.other.id)); }}>{l.other.title}</a>
          <span class="meta">{TYPE_LABELS[l.other.type]}{l.other.status === 'want' ? ' · want' : ''}</span>
          <button type="button" class="x" aria-label={`Remove link to ${l.other.title}`} disabled={busy} onclick={() => run(() => unlinkItems(item.id, l.other.id), `Unlinked “${l.other.title}”.`)}>✕</button>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="empty">Link this to its series, seasons, sequels, adaptations or anything else it belongs with.</p>
  {/if}

  <div class="actions">
    <button type="button" class="soft" aria-expanded={adding} onclick={() => (adding = !adding)}>Link to something</button>
    {#if linked.length}
      <button type="button" class="soft" disabled={busy} onclick={() => {
        const all = [item, ...linked.map((l) => l.other)];
        const name = suggestName(all.map((i) => i.title));
        void run(() => createGroup(name, all.map((i) => i.id)), `Grouped as “${name}” on your shelf. Open it there to rename, split or add a cover.`);
      }}>Group these on the shelf</button>
    {/if}
    {#if canFind}
      <button type="button" class="soft" onclick={findRelated} disabled={finding}>{finding ? 'Looking…' : 'Find related'}</button>
    {/if}
  </div>

  {#if adding}
    <div class="picker">
      <label>
        <span>This one</span>
        <select bind:value={kind}>
          {#each LINK_KINDS as k (k)}<option value={k}>{LINK_LABELS[k].toLowerCase()}</option>{/each}
        </select>
      </label>
      <label class="grow">
        <span>Item in your library</span>
        <input type="search" bind:value={query} placeholder="Type a title" autocomplete="off" />
      </label>
      {#if matches.length}
        <ul class="matches" aria-label="Matching items">
          {#each matches as m (m.id)}
            <li><button type="button" disabled={busy} onclick={() => link(m)}>{m.title} <span class="meta">{TYPE_LABELS[m.type]}</span></button></li>
          {/each}
        </ul>
      {:else if query.trim()}
        <p class="empty">Nothing in your library matches. Add it first, then link it.</p>
      {/if}
    </div>
  {/if}

  {#if suggestions?.length}
    <h3>Suggested</h3>
    <ul class="links">
      {#each suggestions as h (hintKey(h))}
        {@const have = findByHint(library, h)}
        <li>
          <span class="kind">{LINK_LABELS[h.kind]}</span>
          <span class="s-title">{h.title}</span>
          <span class="meta">{[h.category ? TYPE_LABELS[h.category] : '', h.released?.slice(0, 4), have ? 'in your library' : ''].filter(Boolean).join(' · ')}</span>
          <span class="s-actions">
            {#if have}
              <button type="button" class="ok" disabled={busy} onclick={() => approve(h)}>Link</button>
            {:else}
              <button type="button" class="ok" disabled={busy} aria-label={`Add ${h.title} to Want`} onclick={() => approve(h, 'want')}>Add to Want</button>
              <button type="button" class="ok" disabled={busy} aria-label={`Add ${h.title} as finished`} onclick={() => approve(h, 'finished')}>Add as finished</button>
            {/if}
            <button type="button" class="x" disabled={busy} aria-label={`Not related: ${h.title}`} onclick={() => reject(h)}>✕</button>
          </span>
        </li>
      {/each}
    </ul>
  {/if}

  <p class="status" role="status">{message}</p>
</section>

<style>
  .connections {
    margin-top: var(--space-5);
  }

  h2 {
    font-size: var(--text-lg);
  }

  h3 {
    margin: var(--space-3) 0 0;
    font-size: var(--text-md, 1rem);
  }

  .links,
  .matches {
    margin: var(--space-2) 0 0;
    padding: 0;
    list-style: none;
  }

  .links li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.2rem var(--space-2);
    min-height: var(--target);
    border-bottom: 1px solid var(--border);
  }

  .kind {
    min-width: 6.5rem;
    color: var(--text-muted);
    font-size: 0.72rem;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .links a,
  .s-title {
    flex: 1 1 10rem;
    font-weight: 600;
  }

  .links a {
    color: var(--accent);
  }

  .meta,
  .empty,
  .status {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .status:empty {
    display: none;
  }

  .s-actions {
    display: flex;
    gap: var(--space-1);
  }

  .x {
    min-width: var(--target);
    min-height: var(--target);
    border: 0;
    background: none;
    color: var(--text-muted);
    cursor: pointer;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-top: var(--space-3);
  }

  .soft,
  .ok {
    min-height: var(--target);
    padding: 0 var(--space-4);
    border: 1px solid var(--accent);
    border-radius: var(--radius-pill);
    background: transparent;
    color: var(--accent);
    font-weight: 700;
    cursor: pointer;
  }

  .ok {
    padding: 0 var(--space-3);
    font-size: var(--text-sm);
  }

  .picker {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-top: var(--space-3);
    padding: var(--space-3);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
  }

  .picker label {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    font-size: var(--text-sm);
  }

  .picker .grow {
    flex: 1 1 12rem;
  }

  .picker select,
  .picker input {
    min-height: var(--target);
    padding: 0 var(--space-2);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface);
    color: var(--text);
  }

  .matches {
    flex-basis: 100%;
  }

  .matches button {
    width: 100%;
    min-height: var(--target);
    padding: 0 var(--space-2);
    border: 0;
    border-bottom: 1px solid var(--border);
    background: none;
    color: var(--text);
    text-align: left;
    cursor: pointer;
  }

  .matches button:hover,
  .matches button:focus-visible {
    background: var(--surface);
  }
</style>
