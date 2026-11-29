"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api } from "@/lib/api";
import {
  NOTES_CHANGED, SEVERITY_DOT, markAllNotesRead, markNotesRead, noteSoundOn, playNoteSound, setNoteSoundOn,
  unreadCount, withRead,
} from "@/lib/notifications";
import type { Notification } from "@/lib/types";
import { MI } from "./mobile/AppUI";
import { OrderAlerts } from "./OrderAlerts";
import { cx } from "./ui";

const POLL_MS = 30_000;
const TOAST_MS = 8_000;

/**
 * The bell in the top bar: unread count, the panel (unread first and highlighted, "Oxundu" on each, "Hamısını
 * oxundu et"), and for news that came in while the page is open a toast with the HesabPro sound (a system
 * notification when the tab is in the background). New online orders get their own card (OrderAlerts).
 * Checks every 30 seconds, on every page change and when the tab comes back.
 */
export function NotificationBell({ storeId, enabled, showOrders, refreshKey }: {
  storeId?: string | null;
  enabled: boolean;
  showOrders: boolean;
  /** changes on navigation: refresh then */
  refreshKey?: string;
}) {
  const [notes, setNotes] = useState<Notification[] | null>(null);
  const [open, setOpen] = useState(false);
  const [toasts, setToasts] = useState<Notification[]>([]);
  const [sound, setSound] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const [portal, setPortal] = useState(false);

  useEffect(() => { setSound(noteSoundOn()); setPortal(true); }, []);

  const load = useCallback(async () => {
    if (!enabled) return;
    try {
      const list = await api<Notification[]>("/api/notifications");
      setNotes(list);
    } catch {
      /* offline or server asleep: next tick */
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) { setNotes(null); return; }
    const t = window.setInterval(load, POLL_MS);
    const onVisible = () => { if (!document.hidden) void load(); };
    const onChanged = () => void load();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener(NOTES_CHANGED, onChanged);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener(NOTES_CHANGED, onChanged);
    };
  }, [enabled, load]);

  useEffect(() => { void load(); }, [refreshKey, load]);

  // news: unread notifications this browser has not seen yet (orders have their own card)
  useEffect(() => {
    if (!notes || !storeId) return;
    const key = `hp_seen_notes:${storeId}`;
    let seen: string[] | null = null;
    try {
      const v = window.localStorage.getItem(key);
      seen = v ? (JSON.parse(v) as string[]) : null;
    } catch { /* storage blocked */ }
    const keys = notes.map((n) => n.key ?? `${n.type}|${n.title}`);
    try { window.localStorage.setItem(key, JSON.stringify(keys)); } catch { /* storage blocked */ }
    if (seen === null) return; // first time in this browser: what is already there is not news
    const news = notes.filter((n) => !n.read && n.type !== "ONLINE_ORDER" && !seen!.includes(n.key ?? `${n.type}|${n.title}`));
    if (news.length === 0) return;
    setToasts((t) => [...news, ...t].slice(0, 3));
    playNoteSound();
    if (document.hidden && "Notification" in window && window.Notification.permission === "granted") {
      for (const n of news) new window.Notification(n.title, { body: n.message, icon: "/icons/app-192.png", tag: n.key ?? n.title });
    }
  }, [notes, storeId]);

  // toasts close by themselves
  useEffect(() => {
    if (toasts.length === 0) return;
    const t = window.setTimeout(() => setToasts((l) => l.slice(0, -1)), TOAST_MS);
    return () => window.clearTimeout(t);
  }, [toasts]);

  // the panel closes on a click outside it and on Escape
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);

  /** "Oxundu": shown read at once, the panel closes, the server is told; on failure the list reloads. */
  async function markRead(keys: string[] | "all") {
    setNotes((l) => (l ? withRead(l, keys) : l));
    setToasts((t) => (keys === "all" ? [] : t.filter((n) => !n.key || !keys.includes(n.key))));
    setOpen(false);
    setError(null);
    try {
      if (keys === "all") await markAllNotesRead();
      else await markNotesRead(keys);
    } catch {
      setError("Bildiriş oxundu kimi qeyd olunmadı. Yenidən cəhd edin.");
      void load();
    }
  }

  function toggleSound() {
    setNoteSoundOn(!sound);
    setSound(!sound);
  }

  const list = notes ?? [];
  const unread = unreadCount(list);

  return (
    <div ref={box} className="relative">
      <button
        onClick={() => { setOpen((v) => !v); setError(null); }}
        className="relative rounded-xl p-2 text-navy-800 transition hover:bg-slate-100"
        aria-label={unread > 0 ? `Bildirişlər, ${unread} oxunmamış` : "Bildirişlər"}
        aria-expanded={open}
      >
        <svg viewBox="0 0 24 24" className="h-5 w-5 max-lg:hidden" fill="none" stroke="currentColor" strokeWidth={1.8}><path d="M6 8a6 6 0 1 1 12 0c0 7 3 7 3 9H3c0-2 3-2 3-9Zm4.3 12a1.8 1.8 0 0 0 3.4 0" /></svg>
        <span className="flex lg:hidden"><MI name="notifications" fill={unread > 0} /></span>
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold leading-none text-white ring-2 ring-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-2 w-[min(22rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
          <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-3">
            <span className="text-sm font-semibold text-navy-800">Bildirişlər</span>
            {unread > 0 && <span className="rounded-full bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-600">{unread} yeni</span>}
            <span className="flex-1" />
            <button type="button" onClick={toggleSound} title={sound ? "Səsi bağla" : "Səsi aç"} aria-label={sound ? "Səsi bağla" : "Səsi aç"}
              className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-navy-800">
              <MI name={sound ? "volume_up" : "volume_off"} size={20} />
            </button>
            {unread > 0 && list.some((n) => n.key) && (
              <button type="button" onClick={() => void markRead("all")}
                className="rounded-lg px-2 py-1 text-xs font-medium text-sky-700 hover:bg-sky-50">
                Hamısını oxundu et
              </button>
            )}
          </div>
          <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
            {notes === null && <li className="px-4 py-6 text-center text-sm text-slate-500">Yüklənir…</li>}
            {notes !== null && list.length === 0 && <li className="px-4 py-6 text-center text-sm text-slate-500">Yeni bildiriş yoxdur</li>}
            {list.map((n, i) => (
              <li key={n.key ?? i} className={cx("relative px-4 py-3 transition", n.read ? "bg-white" : "bg-sky-50/70")}>
                {!n.read && <span className="absolute inset-y-0 left-0 w-1 bg-sky-500" aria-hidden />}
                <div className="flex items-start gap-2">
                  <span className={cx("mt-1.5 h-2 w-2 shrink-0 rounded-full", SEVERITY_DOT[n.severity] ?? SEVERITY_DOT.INFO, n.read && "opacity-40")} />
                  <div className={cx("min-w-0 flex-1", n.read && "opacity-60")}>
                    <p className={cx("text-sm text-navy-800", n.read ? "font-normal" : "font-semibold")}>{n.title}</p>
                    <p className="mt-0.5 text-xs text-slate-500">{n.message}</p>
                  </div>
                  {n.key && (n.read ? (
                    <span className="mt-0.5 flex shrink-0 items-center gap-0.5 text-[11px] text-slate-400"><MI name="done_all" size={14} /> Oxunub</span>
                  ) : (
                    <button type="button" onClick={() => void markRead([n.key!])}
                      className="mt-0.5 flex shrink-0 items-center gap-1 rounded-lg border border-sky-200 bg-white px-2 py-1 text-[11px] font-medium text-sky-700 hover:bg-sky-100">
                      <MI name="check" size={14} /> Oxundu
                    </button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
          <Link href="/bildirisler" onClick={() => setOpen(false)}
            className="block border-t border-slate-100 px-4 py-2.5 text-center text-sm font-medium text-navy-800 hover:bg-slate-50">
            Bütün bildirişlər
          </Link>
        </div>
      )}

      {error && !open && (
        <div className="absolute right-0 z-50 mt-2 w-72 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 shadow-lg" role="alert">
          {error}
        </div>
      )}

      {/* in <body>: on phones the bell's own bar is hidden on most pages, the toasts must still show */}
      {portal && toasts.length > 0 && createPortal(
        <div className="fixed right-4 top-16 z-[60] w-[min(22rem,calc(100vw-2rem))] space-y-2" role="status" aria-live="polite">
          {toasts.map((n, i) => (
            <div key={n.key ?? i} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xl">
              <div className="flex items-start gap-3">
                <span className={cx("mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white",
                  n.severity === "DANGER" ? "bg-rose-500" : n.severity === "WARNING" ? "bg-amber-500" : "bg-sky-500")} aria-hidden>
                  <MI name={n.severity === "INFO" ? "notifications" : "warning"} size={20} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-navy-800">{n.title}</p>
                  <p className="mt-0.5 text-sm text-slate-600">{n.message}</p>
                  {n.key && (
                    <button type="button" onClick={() => void markRead([n.key!])}
                      className="mt-2 inline-flex items-center gap-1 rounded-lg bg-navy-800 px-3 py-1.5 text-sm font-medium text-white hover:bg-navy-900">
                      <MI name="check" size={16} /> Oxundu
                    </button>
                  )}
                </div>
                <button type="button" onClick={() => setToasts((t) => t.filter((x) => x !== n))}
                  className="text-slate-400 hover:text-slate-600" aria-label="Bağla">✕</button>
              </div>
            </div>
          ))}
        </div>,
        document.body,
      )}

      {portal && storeId && enabled && showOrders
        && createPortal(<OrderAlerts storeId={storeId} notes={notes} onRead={(k) => void markRead([k])} />, document.body)}
    </div>
  );
}
