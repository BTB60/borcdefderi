"use client";

import { useSyncExternalStore } from "react";

/**
 * The title of the page on screen, for the phone's top bar (like the mobile app's AppBar).
 * PageHeader sets it while it is mounted; the top bar reads it.
 */
let title: string | null = null;
const listeners = new Set<() => void>();

export function setMobileTitle(next: string | null) {
  if (title === next) return;
  title = next;
  listeners.forEach((l) => l());
}

export function useMobileTitle(): string | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => title,
    () => null,
  );
}
