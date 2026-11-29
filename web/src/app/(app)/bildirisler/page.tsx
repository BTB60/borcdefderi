"use client";

import { useEffect, useState } from "react";
import { AppCard, AppEmpty, ListTile, MI } from "@/components/mobile/AppUI";
import { PageHeader, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import type { Notification } from "@/lib/types";

const TONE = { DANGER: "#D32F2F", WARNING: "#F57C00", INFO: "#1976D2" } as const;

/** "Bildirişlər": the same list as the bell, as its own page (the mobile app opens it from "Daha"). */
export default function NotificationsPage() {
  const [items, setItems] = useState<Notification[] | null>(null);
  useEffect(() => { api<Notification[]>("/api/notifications").then(setItems).catch(() => setItems([])); }, []);
  return (
    <>
      <PageHeader title="Bildirişlər" />
      {items === null ? <Spinner /> : items.length === 0 ? <AppEmpty title="Yeni bildiriş yoxdur" /> : (
        <div className="-mx-1 pt-2">
          {items.map((n, i) => (
            <AppCard key={i}>
              <ListTile leading={<MI name={n.severity === "INFO" ? "notifications" : "warning"} style={{ color: TONE[n.severity as keyof typeof TONE] ?? TONE.INFO }} />}
                title={n.title} subtitle={n.message} />
            </AppCard>
          ))}
        </div>
      )}
    </>
  );
}
