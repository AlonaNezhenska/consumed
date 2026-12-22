<script lang="ts">
  import { onMount } from 'svelte';
  import { AIError, ask, isReady, loadAI } from '../ai';
  import { routeHash } from '../router.svelte';
  import ImageView from './ImageView.svelte';
  import { READ_PROMPT, parseRead, type ReadPiece } from './page';

  /**
   * Reads the writing in a photo of a paper page with Gemma. Nothing is sent
   * until you press Read it; what comes back is shown for checking and
   * correcting, and only goes into the notebook when you add it.
   */
  interface Props {
    image: Blob;
    onadd: (pieces: ReadPiece[]) => void;
    onclose: () => void;
  }
  let { image, onadd, onclose }: Props = $props();

  let dialog = $state<HTMLDialogElement>();
  const ai = loadAI();
  const ready = ai.provider !== 'off' && isReady(ai);
  const where = ai.provider === 'ollama' ? 'Gemma on this computer (Ollama); it doesn’t leave this device' : 'Google’s Gemma';
  let step = $state<'ask' | 'reading' | 'check'>('ask');
  let error = $state('');
  let pieces = $state<ReadPiece[]>([]);

  onMount(() => dialog?.showModal());

  function base64(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
      r.onerror = () => reject(new Error('read'));
      r.readAsDataURL(blob);
    });
  }

  async function read() {
    step = 'reading';
    error = '';
    try {
      const answer = await ask(ai, READ_PROMPT, fetch, { type: image.type || 'image/jpeg', data: await base64(image) });
      pieces = parseRead(answer);
      if (!pieces.length) {
        error = 'No writing was found in this photo. A sharper, brighter photo taken straight on may help.';
        step = 'ask';
        return;
      }
      step = 'check';
    } catch (e) {
      error = e instanceof AIError ? e.message : 'The photo couldn’t be read. Try again.';
      step = 'ask';
    }
  }

  const KIND_LABELS = { heading: 'Heading', text: 'Text', quote: 'Quote' } as const;
  const kept = $derived(pieces.filter((p) => p.text.trim()));
</script>

<dialog bind:this={dialog} class="read" aria-labelledby="read-title" oncancel={(e) => { e.preventDefault(); onclose(); }}>
  <h2 id="read-title">Read the text</h2>
  <div class="photo"><ImageView {image} alt="The photo being read" /></div>

  {#if step === 'check'}
    <p class="hint">Check what was read and correct anything that’s wrong. [?] marks a word that couldn’t be read. It goes on a new page after this one; the photo stays.</p>
    <ol class="pieces">
      {#each pieces as p, i (i)}
        <li>
          <div class="p-head">
            <label>
              <span class="visually-hidden">Kind of piece {i + 1}</span>
              <select bind:value={p.kind}>
                {#each Object.entries(KIND_LABELS) as [k, l] (k)}<option value={k}>{l}</option>{/each}
              </select>
            </label>
            <button type="button" class="ghost" onclick={() => pieces.splice(i, 1)}>Remove<span class="visually-hidden"> piece {i + 1}</span></button>
          </div>
          <label class="visually-hidden" for={`read-${i}`}>Piece {i + 1}</label>
          <textarea id={`read-${i}`} bind:value={p.text} rows={Math.min(10, Math.max(2, p.text.split('\n').length + Math.ceil(p.text.length / 60)))}></textarea>
        </li>
      {/each}
    </ol>
    <div class="row">
      <button type="button" class="ghost" onclick={onclose}>Cancel</button>
      <button type="button" class="primary" disabled={!kept.length} onclick={() => onadd(kept)}>Add as a new page</button>
    </div>
  {:else if !ready}
    <p>Reading needs Gemma, and Gemma is off. Turn it on in <a href={`${routeHash.settings}`} onclick={onclose}>Settings → Gemma suggestions</a>.</p>
    <div class="row"><button type="button" class="ghost" onclick={onclose}>Close</button></div>
  {:else}
    <p class="hint">Gemma reads the writing and turns it into text you can edit and search. The photo is sent to {where}. Nothing else is sent.</p>
    <p class="hint">Handwriting can be misread, so you check it before anything is added.</p>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    <p class="visually-hidden" role="status">{step === 'reading' ? 'Reading the photo…' : ''}</p>
    <div class="row">
      <button type="button" class="ghost" onclick={onclose}>Cancel</button>
      <button type="button" class="primary" disabled={step === 'reading'} onclick={read}>{step === 'reading' ? 'Reading…' : error ? 'Try again' : 'Read it'}</button>
    </div>
  {/if}
</dialog>

<style>
  .read {
    width: min(34rem, calc(100vw - 2rem));
    max-height: calc(100dvh - 2rem);
    padding: var(--space-4);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
    color: var(--text);
  }

  .read::backdrop {
    background: rgba(0, 0, 0, 0.55);
  }

  h2 {
    margin: 0 0 var(--space-3);
    font-size: var(--text-lg);
  }

  .photo {
    max-width: 12rem;
    margin: 0 auto var(--space-3);
    border-radius: var(--radius-sm, 6px);
    overflow: hidden;
    box-shadow: 0 2px 8px rgb(0 0 0 / 0.18);
  }

  .hint {
    margin: 0 0 var(--space-3);
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .error {
    margin: 0 0 var(--space-3);
    color: var(--danger, #b42318);
  }

  .pieces {
    display: grid;
    gap: var(--space-3);
    margin: 0 0 var(--space-3);
    padding: 0;
    list-style: none;
  }

  .p-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: var(--space-1);
  }

  textarea {
    width: 100%;
    box-sizing: border-box;
    font: inherit;
    resize: vertical;
  }

  .row {
    display: flex;
    justify-content: flex-end;
    gap: var(--space-2);
  }

  .row button {
    min-height: var(--target);
    padding: 0 var(--space-4);
    border: 1px solid var(--border);
    border-radius: var(--radius-pill);
    background: var(--surface);
    color: var(--text);
    font-weight: 700;
    cursor: pointer;
  }

  .row .primary {
    border-color: transparent;
    background: var(--accent);
    color: var(--accent-text);
  }

  .row button:disabled {
    opacity: 0.6;
    cursor: default;
  }
</style>
