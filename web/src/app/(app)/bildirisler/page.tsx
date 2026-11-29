"use client";

import { useCallback, useEffect, useState } from "react";
import { AppCard, AppEmpty, ListTile, MI } from "@/components/mobile/AppUI";
import { PageHeader, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { NOTES_CHANGED, markAllNotesRead, markNotesRead, unreadCount, withRead } from "@/lib/notifications";
import type { Notification } from "@/lib/types";

const TONE = { DANGER: "#D32F2F", WARNING: "#F57C00", INFO: "#1976D2" } as const;

/** "Bildirişlər": the same list as the bell, as its own page (the mobile app opens it from "Daha"). */
export default function NotificationsPage() {
  const [items, setItems] = useState<Notification[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => api<Notification[]>("/api/notifications").then(setItems).catch(() => setItems((l) => l ?? [])), []);
  useEffect(() => {
    void load();
    const onChanged = () => void load();
    window.addEventListener(NOTES_CHANGED, onChanged);
    return () => window.removeEventListener(NOTES_CHANGED, onChanged);
  }, [load]);

  async function markRead(keys: string[] | "all") {
    setItems((l) => (l ? withRead(l, keys) : l));
    setError(null);
    try {
      if (keys === "all") await markAllNotesRead();
      else await markNotesRead(keys);
    } catch {
      setError("Bildiriş oxundu kimi qeyd olunmadı. Yenidən cəhd edin.");
      void load();
    }
  }

  const unread = items ? unreadCount(items) : 0;
  return (
    <>
      <PageHeader title="Bildirişlər"
        subtitle={items && items.length > 0 ? (unread > 0 ? `${unread} oxunmamış bildiriş` : "Hamısı oxunub") : undefined}
        actions={unread > 0 && items?.some((n) => n.key) ? (
          <button type="button" onClick={() => void markRead("all")}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-navy-800 hover:bg-slate-50">
            <MI name="done_all" size={18} /> Hamısını oxundu et
          </button>
        ) : undefined} />
      {error && <p className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700" role="alert">{error}</p>}
      {items === null ? <Spinner /> : items.length === 0 ? <AppEmpty title="Yeni bildiriş yoxdur" /> : (
        <div className="-mx-1 pt-2">
          {items.map((n, i) => (
            <AppCard key={n.key ?? i} className={n.read ? "opacity-70" : "border-l-4 border-l-sky-500 bg-sky-50/60"}>
              <ListTile
                leading={<MI name={n.severity === "INFO" ? "notifications" : "warning"} fill={!n.read} style={{ color: TONE[n.severity as keyof typeof TONE] ?? TONE.INFO }} />}
                title={n.title} titleClass={n.read ? undefined : "font-semibold"} subtitle={n.message}
                trailing={n.key ? (n.read ? (
                  <span className="flex items-center gap-0.5 text-xs text-slate-400"><MI name="done_all" size={16} /> Oxunub</span>
                ) : (
                  <button type="button" onClick={() => void markRead([n.key!])}
                    className="flex items-center gap-1 rounded-lg border border-sky-200 bg-white px-2.5 py-1.5 text-xs font-medium text-sky-700 hover:bg-sky-100">
                    <MI name="check" size={16} /> Oxundu
                  </button>
                )) : undefined} />
            </AppCard>
          ))}
        </div>
      )}
    </>
  );
}
