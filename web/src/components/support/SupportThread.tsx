"use client";

import { useState, type FormEvent } from "react";
import { Alert, Badge, Button, Textarea } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";

export type SupportStatus = "OPEN" | "ANSWERED" | "CLOSED";
export type SupportTicket = {
  id: string; storeId: string; storeName: string; subject: string; status: SupportStatus; createdByName: string;
  createdAt: string; updatedAt: string; lastMessage: string | null; lastFromAdmin: boolean;
};
export type SupportMessage = { id: string; authorName: string; fromAdmin: boolean; body: string; createdAt: string };
export type SupportThreadData = { ticket: SupportTicket; messages: SupportMessage[] };

export const STATUS_LABEL: Record<SupportStatus, string> = { OPEN: "Cavab gözləyir", ANSWERED: "Cavablanıb", CLOSED: "Bağlanıb" };
const STATUS_TONE: Record<SupportStatus, "amber" | "emerald" | "slate"> = { OPEN: "amber", ANSWERED: "emerald", CLOSED: "slate" };

export function StatusBadge({ status, admin }: { status: SupportStatus; admin?: boolean }) {
  // the store reads "OPEN" as "waiting for the team"; the admin as "needs an answer"
  const label = admin && status === "OPEN" ? "Cavab lazımdır" : STATUS_LABEL[status];
  return <Badge tone={STATUS_TONE[status]}>{label}</Badge>;
}

/**
 * One support ticket as a chat: the store's messages on the left, the team's on the right (for the admin
 * the other way round), and a reply box. `base` is "/api/support/tickets" or "/api/admin/support".
 */
export function SupportThread({ data, base, admin, onChange }: {
  data: SupportThreadData; base: string; admin?: boolean; onChange: (d: SupportThreadData) => void;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(e: FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    setError(null);
    try {
      onChange(await api<SupportThreadData>(`${base}/${data.ticket.id}/messages`, { method: "POST", json: { body: text } }));
      setText("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Göndərilmədi");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="max-h-[50vh] space-y-3 overflow-y-auto pr-1">
        {data.messages.map((m) => {
          const mine = admin ? m.fromAdmin : !m.fromAdmin;
          return (
            <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm ${mine ? "bg-navy-800 text-white" : "bg-slate-100 text-slate-800"}`}>
                <p className={`mb-1 text-xs ${mine ? "text-white/60" : "text-slate-500"}`}>{m.authorName} · {formatDateTime(m.createdAt)}</p>
                <p className="whitespace-pre-wrap">{m.body}</p>
              </div>
            </div>
          );
        })}
      </div>
      {error && <Alert>{error}</Alert>}
      <form onSubmit={send} className="space-y-2">
        <Textarea rows={3} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)}
          placeholder={data.ticket.status === "CLOSED" ? "Yazsanız, müraciət yenidən açılacaq" : "Cavabınızı yazın…"} />
        <div className="flex justify-end"><Button type="submit" disabled={busy || !text.trim()}>Göndər</Button></div>
      </form>
    </div>
  );
}
