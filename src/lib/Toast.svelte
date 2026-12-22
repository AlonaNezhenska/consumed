<script lang="ts">
  import { dismissToast, toastState } from './toasts.svelte';

  interface Props {
    raised?: boolean;
    /** Above the bar of an open notebook. */
    overBar?: boolean;
  }
  let { raised = false, overBar = false }: Props = $props();

  async function act() {
    const action = toastState.current?.action;
    dismissToast();
    await action?.run();
  }

  // Ctrl/Cmd+Z runs the toast's action (Undo) without tabbing to it,
  // unless the user is typing, where it should undo their text instead.
  function onKeydown(e: KeyboardEvent) {
    if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.key.toLowerCase() !== 'z') return;
    if (!toastState.current?.action) return;
    const el = e.target as HTMLElement | null;
    if (el?.closest('input, textarea, select, [contenteditable="true"], dialog[open]')) return;
    e.preventDefault();
    void act();
  }
</script>

<svelte:window onkeydown={onKeydown} />

<!-- Always in the page so screen readers announce changes to it. -->
<div class="region" class:raised class:over-bar={overBar} role="status" aria-live="polite">
  {#if toastState.current}
    {#key toastState.current.id}
      <div class="toast">
        <span class="msg">{toastState.current.message}</span>
        {#if toastState.current.action}
          <button type="button" class="action" onclick={act} aria-keyshortcuts="Control+Z Meta+Z">{toastState.current.action.label}</button>
        {/if}
      </div>
    {/key}
  {/if}
</div>

<style>
  .region {
    position: fixed;
    left: 0;
    right: 0;
    bottom: calc(var(--bar-h) + var(--space-3));
    display: flex;
    justify-content: center;
    padding: 0 var(--space-4);
    pointer-events: none;
    z-index: 30;
  }

  .region.over-bar {
    bottom: calc(6.5rem + env(safe-area-inset-bottom));
    z-index: 70;
  }

  .region.raised {
    /* Just above the filter ball's ring (see FilterBall.svelte: the stage is 1.25 × the ball). */
    bottom: calc(clamp(230px, min(64vw, 40vh), 330px) * 1.25 + 0.5rem + env(safe-area-inset-bottom));
  }

  .toast {
    pointer-events: auto;
    display: flex;
    align-items: center;
    gap: var(--space-3);
    max-width: 30rem;
    padding: var(--space-2) var(--space-2) var(--space-2) var(--space-4);
    border-radius: var(--radius-md);
    background: var(--text);
    color: var(--bg);
    box-shadow: var(--shadow);
    animation: rise var(--duration) var(--ease);
  }

  .msg {
    overflow-wrap: anywhere;
  }

  .action {
    min-height: var(--target);
    padding: 0 var(--space-4);
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--bg);
    font-weight: 700;
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
  }

  .action:focus-visible {
    outline-color: var(--bg);
  }

  @keyframes rise {
    from { transform: translateY(0.5rem); opacity: 0; }
  }
</style>
