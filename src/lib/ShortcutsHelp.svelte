<script lang="ts">
  /** "?" shows every keyboard shortcut. */
  let dialog: HTMLDialogElement;

  const SHORTCUTS: [string, string][] = [
    ['N', 'Add something'],
    ['/', 'Search'],
    ['?', 'Show this list'],
    ['Ctrl/⌘ + Enter', 'Save the form'],
    ['Esc', 'Close the form or menu, cancel editing'],
    ['Ctrl/⌘ + Z', 'Undo, while an Undo message is showing'],
    ['↑ ↓ Home End', 'Move through a ⋯ menu'],
  ];

  export function open() {
    if (!dialog.open) dialog.showModal();
  }

  function onKeydown(e: KeyboardEvent) {
    if (e.key !== '?' || e.ctrlKey || e.metaKey || e.altKey) return;
    const el = e.target as HTMLElement | null;
    if (el?.closest('input, textarea, select, [contenteditable="true"], dialog[open]')) return;
    e.preventDefault();
    open();
  }
</script>

<svelte:window onkeydown={onKeydown} />

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog bind:this={dialog} aria-labelledby="keys-title" onclick={(e) => e.target === dialog && dialog.close()}>
  <h2 id="keys-title">Keyboard shortcuts</h2>
  <table>
    <tbody>
      {#each SHORTCUTS as [keys, what] (keys)}
        <tr><th scope="row"><kbd>{keys}</kbd></th><td>{what}</td></tr>
      {/each}
    </tbody>
  </table>
  <button type="button" onclick={() => dialog.close()}>Close</button>
</dialog>

<style>
  dialog {
    max-width: 26rem;
    padding: var(--space-5);
    border: 0;
    border-radius: var(--radius-lg);
    background: var(--surface);
    color: var(--text);
    box-shadow: var(--shadow);
  }

  dialog::backdrop {
    background: rgb(20 14 10 / 0.45);
  }

  h2 {
    margin-bottom: var(--space-3);
    font-size: var(--text-lg);
  }

  table {
    width: 100%;
    border-collapse: collapse;
  }

  th,
  td {
    padding: var(--space-2) var(--space-2) var(--space-2) 0;
    border-bottom: 1px solid var(--border);
    text-align: left;
    vertical-align: top;
    font-size: var(--text-sm);
  }

  th {
    white-space: nowrap;
  }

  kbd {
    padding: 0.1rem 0.4rem;
    border: 1px solid var(--border);
    border-bottom-width: 2px;
    border-radius: var(--radius-sm);
    background: var(--bg);
    font-family: inherit;
    font-weight: 600;
  }

  button {
    min-height: var(--target);
    margin-top: var(--space-4);
    padding: 0 var(--space-5);
    border: 0;
    border-radius: var(--radius-pill);
    background: var(--accent);
    color: var(--accent-text);
    font-weight: 700;
    cursor: pointer;
  }
</style>
