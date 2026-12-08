export interface Toast {
  id: number;
  message: string;
  action?: { label: string; run: () => void | Promise<void> };
}

let nextId = 1;
let timer: ReturnType<typeof setTimeout> | undefined;

export const toastState = $state<{ current: Toast | null }>({ current: null });

/** Shows one toast at a time. It hides itself after `ms`. */
export function showToast(message: string, action?: Toast['action'], ms = 5000): void {
  clearTimeout(timer);
  const toast: Toast = { id: nextId++, message, ...(action ? { action } : {}) };
  toastState.current = toast;
  timer = setTimeout(() => {
    if (toastState.current?.id === toast.id) toastState.current = null;
  }, ms);
}

export function dismissToast(): void {
  clearTimeout(timer);
  toastState.current = null;
}
