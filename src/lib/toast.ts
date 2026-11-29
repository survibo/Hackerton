// 화면 아래에 잠깐 뜨는 한 줄 안내. 어디서든 showToast로 띄운다.
import { useSyncExternalStore } from 'react';

const SHOW_MS = 2800;
let message: string | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function set(next: string | null) {
  message = next;
  listeners.forEach((listener) => listener());
}

export function showToast(text: string) {
  clearTimeout(timer);
  set(text);
  timer = setTimeout(() => set(null), SHOW_MS);
}

export function useToast(): string | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => message,
  );
}
