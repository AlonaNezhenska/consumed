<script lang="ts">
  import { DEFAULT_MODELS, OLLAMA_URL, isValidKey, isValidModel, loadAI, saveAI, type AIProvider } from './ai';

  let s = $state(loadAI());
  let showKey = $state(false);
  let message = $state('');

  const PROVIDERS: { value: AIProvider; label: string; hint: string }[] = [
    { value: 'app', label: 'Gemma, built in', hint: 'Nothing to set up. Titles go to Google through this app.' },
    { value: 'google', label: 'Gemma with your own key', hint: 'A free API key from aistudio.google.com, for your own limits. Titles go to Google.' },
    { value: 'ollama', label: 'Gemma on this computer (Ollama)', hint: 'Runs locally. Nothing leaves your device.' },
    { value: 'off', label: 'Off', hint: 'Nothing is sent. You can still fill things in yourself.' },
  ];

  function save() {
    const keyBad = s.provider === 'google' && !isValidKey(s.key);
    const modelBad = s.model.trim() !== '' && !isValidModel(s.model);
    if (keyBad) {
      message = 'That doesn’t look like an API key. Copy it again from Google AI Studio.';
      return;
    }
    if (modelBad) {
      message = 'Use a model name like gemma-4-31b-it.';
      return;
    }
    saveAI({ provider: s.provider, key: s.key.trim(), model: s.model.trim() });
    message = s.provider === 'off' ? 'AI sorting is off.' : 'Saved. Use “Ask Gemma” under Missing details at the top of Settings.';
  }

  function forgetKey() {
    s.key = '';
    saveAI({ ...s, key: '' });
    message = 'The API key was removed from this browser.';
  }
</script>

<section aria-labelledby="s-ai">
  <h2 id="s-ai">Gemma suggestions</h2>
  <div class="card">
    <fieldset>
      <legend class="visually-hidden">Sort with</legend>
      {#each PROVIDERS as p (p.value)}
        <label class="option">
          <input type="radio" name="ai-provider" value={p.value} bind:group={s.provider} />
          <span class="text"><span class="label">{p.label}</span><span class="hint">{p.hint}</span></span>
        </label>
      {/each}
    </fieldset>

    {#if s.provider === 'google'}
      <div class="field">
        <label for="ai-key">API key</label>
        <div class="key">
          <input id="ai-key" type={showKey ? 'text' : 'password'} bind:value={s.key} autocomplete="off" spellcheck="false" />
          <button type="button" class="link" onclick={() => (showKey = !showKey)}>{showKey ? 'Hide' : 'Show'}<span class="visually-hidden"> API key</span></button>
        </div>
        <p class="hint">Kept only in this browser, never in exports. Anyone using this browser could find it, so use a key just for this and delete it in AI Studio if you stop.</p>
        {#if s.key}<button type="button" class="link" onclick={forgetKey}>Remove key</button>{/if}
      </div>
    {:else if s.provider === 'ollama'}
      <p class="hint">
        Install Ollama, run <code>ollama pull gemma3</code>, and let this app talk to it by starting Ollama with
        <code>OLLAMA_ORIGINS</code> set to this site's address ({location.origin}). It's reached at {OLLAMA_URL}.
      </p>
    {/if}

    {#if s.provider === 'google' || s.provider === 'ollama'}
      <div class="field">
        <label for="ai-model">Model <span class="opt">(optional)</span></label>
        <input id="ai-model" bind:value={s.model} placeholder={DEFAULT_MODELS[s.provider]} autocomplete="off" spellcheck="false" />
      </div>
    {/if}
    {#if s.provider !== 'off'}
      <ul class="facts">
        <li><strong>What's sent:</strong> type, title and author or director of the things you ask about. Never notes, quotes, ratings or dates. In the notebook, Read the text sends the one photo you chose, only when you press Read it.</li>
        <li><strong>When:</strong> only when you tap “Ask Gemma”, and you see every suggestion before anything changes.</li>
      </ul>
    {/if}

    <button type="button" class="primary" onclick={save}>Save</button>
    <p class="hint" role="status">{message}</p>
  </div>
</section>

<style>
  section {
    margin-bottom: var(--space-6);
  }

  h2 {
    margin-bottom: var(--space-3);
    font-size: var(--text-lg);
  }

  .card {
    padding: var(--space-3) var(--space-4);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
  }

  fieldset {
    margin: 0 0 var(--space-3);
    padding: 0;
    border: 0;
  }

  .option {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    min-height: var(--target);
    padding: var(--space-2) 0;
    cursor: pointer;
  }

  .option input {
    flex: none;
    width: 1.25rem;
    height: 1.25rem;
    margin: 0;
    accent-color: var(--accent);
  }

  .text {
    display: flex;
    flex-direction: column;
  }

  .label {
    font-weight: 600;
  }

  .hint,
  .facts {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .hint:empty {
    display: none;
  }

  .field {
    margin-bottom: var(--space-3);
  }

  .field label {
    display: block;
    margin-bottom: var(--space-1);
    font-size: var(--text-sm);
    font-weight: 600;
  }

  .opt {
    color: var(--text-muted);
    font-weight: 400;
  }

  .key {
    display: flex;
    gap: var(--space-2);
  }

  input:not([type='radio']) {
    width: 100%;
    min-height: var(--target);
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--bg);
  }

  code {
    font-size: 0.95em;
    overflow-wrap: anywhere;
  }

  .facts {
    padding-left: var(--space-5);
  }

  button {
    min-height: var(--target);
    cursor: pointer;
  }

  .primary {
    padding: 0 var(--space-5);
    border: 0;
    border-radius: var(--radius-pill);
    background: var(--accent);
    color: var(--accent-text);
    font-weight: 700;
  }

  .link {
    flex: none;
    min-width: var(--target);
    padding: 0 var(--space-2);
    border: 0;
    background: none;
    color: var(--accent);
    text-decoration: underline;
    text-underline-offset: 3px;
  }
</style>
