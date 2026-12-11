<script lang="ts">
  /**
   * Ask the AI model for what's still missing, then approve suggestions one by one.
   * Nothing is saved until you press Apply; only empty fields are ever filled.
   */
  import { AIError, DEFAULT_MODELS, isReady, loadAI } from './ai';
  import { FIELD_LABELS, suggestDetails, wantedFields, type DetailField, type Suggestion } from './aiDetails';
  import { missingIgnore } from './missingIgnore.svelte';
  import { fillBlanks, listItems } from './db';
  import { vagueGenre } from './findCover';
  import { loadCustomGenres } from './genres';
  import { TYPE_LABELS, type Item } from './model';

  let { onchanged = () => {}, embedded = false }: { onchanged?: () => void; embedded?: boolean } = $props();

  const ai = loadAI();
  const ready = isReady(ai);
  const name = ai.model || (ai.provider === 'ollama' ? DEFAULT_MODELS.ollama : DEFAULT_MODELS.google);

  let all = $state<Item[] | null>(null);
  // Only what you haven't ignored in "Missing details": those lines and those things are left alone.
  const wanted = (i: Item) => wantedFields(i, missingIgnore.keys, missingIgnore.items);
  const missing = $derived(all && all.filter((i) => wanted(i).length > 0));
  let asking = $state(false);
  let progress = $state('');
  let suggestions = $state<Suggestion[] | null>(null);
  /** "itemId:field" for each value you've approved. */
  let approved = $state<Set<string>>(new Set());
  let stop: AbortController | null = null;

  async function count() {
    all = await listItems();
  }
  $effect(() => {
    if (ready && !all) void count();
  });
  // Recount after the databases have filled what they could.
  $effect(() => {
    const again = () => void count();
    window.addEventListener('consumed:filled', again);
    return () => window.removeEventListener('consumed:filled', again);
  });

  const fieldsOf = (s: Suggestion) => Object.keys(s.values) as DetailField[];
  const keyOf = (s: Suggestion, f: DetailField) => `${s.item.id}:${f}`;
  const show = (s: Suggestion, f: DetailField) => (f === 'genre' ? s.values.genre : f === 'animated' ? (s.values.animated ? 'yes' : 'no') : Number(s.values[f]).toLocaleString());
  const total = $derived(suggestions?.reduce((n, s) => n + fieldsOf(s).length, 0) ?? 0);

  async function askAI() {
    if (!missing?.length) return;
    asking = true;
    suggestions = null;
    stop = new AbortController();
    progress = `Asking ${name}: 0 of ${missing.length}… (10 at a time, up to a minute each)`;
    try {
      const got = await suggestDetails(ai, missing, loadCustomGenres(), (d, t) => (progress = `Asking ${name}: ${d} of ${t}…`), stop.signal, fetch, wanted);
      suggestions = got;
      approved = new Set(got.flatMap((s) => fieldsOf(s).map((f) => keyOf(s, f))));
      progress = got.length ? `${name} suggested ${got.reduce((n, s) => n + fieldsOf(s).length, 0)} details for ${got.length} things. Untick anything that looks wrong, then apply.` : `${name} wasn't sure about any of them.`;
    } catch (e) {
      progress = e instanceof AIError ? e.message : 'The AI couldn’t help this time.';
    } finally {
      asking = false;
    }
  }

  function toggle(k: string) {
    const next = new Set(approved);
    if (next.has(k)) next.delete(k);
    else next.add(k);
    approved = next;
  }

  function setAll(on: boolean) {
    approved = on && suggestions ? new Set(suggestions.flatMap((s) => fieldsOf(s).map((f) => keyOf(s, f)))) : new Set();
  }

  async function apply() {
    if (!suggestions) return;
    let n = 0;
    for (const s of suggestions) {
      const v: Record<string, unknown> = {};
      for (const f of fieldsOf(s)) if (approved.has(keyOf(s, f))) v[f] = s.values[f];
      if (!Object.keys(v).length) continue;
      await fillBlanks(s.item.id, v, vagueGenre(s.item));
      n += Object.keys(v).length;
    }
    suggestions = null;
    progress = `Saved ${n} ${n === 1 ? 'detail' : 'details'}.`;
    await count();
    if (n) onchanged();
  }
</script>

{#if ready && (missing?.length || suggestions || progress)}
  <section class:card={!embedded} aria-label={`Fill the rest with ${name}`}>
    {#if !embedded}<h3>Fill the rest with {name}</h3>{/if}
    {#if !suggestions}
      <p class="note">
        {missing?.length ?? 0} {missing?.length === 1 ? 'thing is' : 'things are'} still missing a category, length, word count, number of episodes or the Animated mark.
        {name} can suggest them; you choose which to keep. Only the title, type and creator are sent.
      </p>
      {#if asking}
        <button type="button" class="mini" onclick={() => stop?.abort()}>Stop</button>
      {:else if missing?.length}
        <button type="button" class="mini" onclick={askAI}>Ask {name}</button>
      {/if}
    {/if}
    <p class="note" role="status">{progress}</p>

    {#if suggestions?.length}
      <div class="tools">
        <button type="button" class="link" onclick={() => setAll(true)}>Tick all</button>
        <button type="button" class="link" onclick={() => setAll(false)}>Untick all</button>
      </div>
      <ul class="review" aria-label="Suggestions to approve">
        {#each suggestions as s (s.item.id)}
          <li>
            <span class="t">{s.item.title} <span class="k">{TYPE_LABELS[s.item.type]}</span></span>
            <span class="vals">
              {#each fieldsOf(s) as f (f)}
                <label class="val" class:off={!approved.has(keyOf(s, f))}>
                  <input type="checkbox" checked={approved.has(keyOf(s, f))} onchange={() => toggle(keyOf(s, f))} />
                  {FIELD_LABELS[f]}: <strong>{show(s, f)}</strong>
                </label>
              {/each}
            </span>
          </li>
        {/each}
      </ul>
      <div class="tools">
        <button type="button" class="mini primary" disabled={approved.size === 0} onclick={apply}>Apply {approved.size} of {total}</button>
        <button type="button" class="mini" onclick={() => { suggestions = null; progress = ''; }}>Discard</button>
      </div>
    {/if}
  </section>
{/if}

<style>
  .card {
    margin-bottom: var(--space-4);
    padding: var(--space-3) var(--space-4);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
  }

  h3 {
    margin: 0 0 var(--space-2);
    font-size: var(--text-base);
  }

  .note {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .note:empty {
    display: none;
  }

  .mini {
    min-height: var(--target);
    padding: 0 var(--space-4);
    border: 1px solid var(--border);
    border-radius: var(--radius-pill);
    background: var(--surface);
    color: var(--text);
    font-weight: 700;
    cursor: pointer;
  }

  .mini.primary {
    border: 0;
    background: var(--accent);
    color: var(--accent-text);
  }

  .mini:disabled {
    opacity: 0.5;
    cursor: default;
  }

  .link {
    min-height: var(--target);
    padding: 0;
    border: 0;
    background: none;
    color: var(--accent);
    font-weight: 700;
    text-decoration: underline;
    cursor: pointer;
  }

  .tools {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
    align-items: center;
    margin: var(--space-2) 0;
  }

  .review {
    display: grid;
    gap: var(--space-2);
    max-height: 26rem;
    margin: 0;
    padding: 0;
    overflow: auto;
    list-style: none;
  }

  .review li {
    display: grid;
    gap: var(--space-1);
    padding: var(--space-2) 0;
    border-top: 1px solid var(--border);
  }

  .t {
    font-weight: 700;
  }

  .k {
    color: var(--text-muted);
    font-size: var(--text-sm);
    font-weight: 400;
  }

  .vals {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .val {
    display: inline-flex;
    gap: var(--space-1);
    align-items: center;
    min-height: var(--target);
    padding: 0 var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-pill);
    font-size: var(--text-sm);
    cursor: pointer;
  }

  .val.off {
    opacity: 0.55;
    text-decoration: line-through;
  }

  .val input {
    accent-color: var(--accent);
  }
</style>
