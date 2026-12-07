/**
 * Registers the service worker (production builds only) and offers a
 * calm update: when a new version is ready, a message offers "Reload".
 * Nothing is lost on reload: the library is in IndexedDB and an open add
 * form keeps its draft.
 */
import { showToast } from './toasts.svelte';

export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;

  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return;
    reloading = true;
    location.reload();
  });

  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('./sw.js', { scope: './' });
      const offer = (worker: ServiceWorker) =>
        showToast('A new version of consumed is ready', { label: 'Reload', run: () => worker.postMessage('skip-waiting') }, 60_000);
      if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const next = reg.installing;
        next?.addEventListener('statechange', () => {
          // "installed" with an existing controller = an update, not the first install.
          if (next.state === 'installed' && navigator.serviceWorker.controller) offer(next);
        });
      });
      // Check for updates when the app comes back to the foreground.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') void reg.update().catch(() => {});
      });
    } catch {
      /* offline support is a bonus; the app works without it */
    }
  });
}
