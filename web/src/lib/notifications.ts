import { api } from "@/lib/api";
import type { Notification } from "@/lib/types";

/** Fired after notifications were marked read somewhere, so the bell and the "Bildirişlər" page refresh. */
export const NOTES_CHANGED = "hp-notes-changed";

/** The same sound as the phone app. */
export const NOTE_SOUND = "/sounds/hesabpro-alert.wav";

const SOUND_KEY = "hp_note_sound";

export function unreadCount(notes: Notification[]): number {
  return notes.filter((n) => !n.read).length;
}

/** Sound for new notifications: on unless switched off in the bell. */
export function noteSoundOn(): boolean {
  try {
    return window.localStorage.getItem(SOUND_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setNoteSoundOn(on: boolean) {
  try { window.localStorage.setItem(SOUND_KEY, on ? "on" : "off"); } catch { /* storage blocked */ }
}

export function playNoteSound() {
  if (!noteSoundOn()) return;
  // blocked until the page was clicked once: the toast still shows
  new Audio(NOTE_SOUND).play().catch(() => undefined);
}

/** "Oxundu": marks these notifications read on the server. */
export async function markNotesRead(keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  await api<{ unread: number }>("/api/notifications/read", { method: "POST", json: { keys } });
  window.dispatchEvent(new Event(NOTES_CHANGED));
}

/** "Hamısını oxundu et". */
export async function markAllNotesRead(): Promise<void> {
  await api<{ unread: number }>("/api/notifications/read-all", { method: "POST" });
  window.dispatchEvent(new Event(NOTES_CHANGED));
}

/** Same list with these keys shown as read (used before the server answers). */
export function withRead(notes: Notification[], keys: string[] | "all"): Notification[] {
  return notes.map((n) => (keys === "all" || (n.key && keys.includes(n.key)) ? { ...n, read: true } : n));
}

export const SEVERITY_DOT = { DANGER: "bg-rose-500", WARNING: "bg-amber-500", INFO: "bg-sky-500" } as const;
