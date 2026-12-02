"use client";

import { useEffect, useState } from "react";
import { Button, Card, EmptyState, Modal, Spinner, Table, Td, Th } from "@/components/ui";
import { StatusBadge, SupportThread, type SupportStatus, type SupportThreadData, type SupportTicket } from "@/components/support/SupportThread";
import { ApiError, api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";

const BASE = "/api/admin/support";
const FILTERS: { key: SupportStatus | ""; label: string }[] = [
  { key: "OPEN", label: "Cavab lazımdır" }, { key: "ANSWERED", label: "Cavablanıb" }, { key: "CLOSED", label: "Bağlı" }, { key: "", label: "Hamısı" },
];

/** Dəstək müraciətləri: the stores' questions, answered from here (the store sees "HesabPro dəstək"). */
export function SupportTab({ onError }: { onError: (m: string | null) => void }) {
  const [filter, setFilter] = useState<SupportStatus | "">("OPEN");
  const [items, setItems] = useState<SupportTicket[] | null>(null);
  const [open, setOpen] = useState<SupportThreadData | null>(null);

  const load = () => {
    setItems(null);
    api<SupportTicket[]>(`${BASE}${filter ? `?status=${filter}` : ""}`).then(setItems)
      .catch((e) => onError(e instanceof ApiError ? e.message : "Yüklənmədi"));
  };
  useEffect(load, [filter]); // eslint-disable-line react-hooks/exhaustive-deps

  async function show(id: string) {
    try { setOpen(await api<SupportThreadData>(`${BASE}/${id}`)); } catch (e) { onError(e instanceof ApiError ? e.message : "Açılmadı"); }
  }
  async function setStatus(status: SupportStatus) {
    if (!open) return;
    setOpen(await api<SupportThreadData>(`${BASE}/${open.ticket.id}/status`, { method: "POST", json: { status } }));
  }

  return (
    <Card>
      <div className="mb-4 inline-flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1">
        {FILTERS.map((f) => (
          <button key={f.key} type="button" onClick={() => setFilter(f.key)}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium ${filter === f.key ? "bg-white text-navy-800 shadow" : "text-slate-500"}`}>{f.label}</button>
        ))}
      </div>
      {!items ? <Spinner /> : items.length === 0 ? <EmptyState title="Müraciət yoxdur" /> : (
        <Table>
          <thead className="bg-slate-50/70"><tr><Th>Mağaza</Th><Th>Mövzu</Th><Th>Son mesaj</Th><Th>Yenilənib</Th><Th>Status</Th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((t) => (
              <tr key={t.id} onClick={() => void show(t.id)} className="cursor-pointer transition-colors hover:bg-gold-500/5">
                <Td><p className="font-medium text-navy-800">{t.storeName}</p><p className="text-xs text-slate-500">{t.createdByName}</p></Td>
                <Td>{t.subject}</Td>
                <Td className="max-w-xs"><p className="truncate text-sm text-slate-600">{t.lastFromAdmin ? "Siz: " : ""}{t.lastMessage}</p></Td>
                <Td className="text-xs text-slate-500">{formatDateTime(t.updatedAt)}</Td>
                <Td><StatusBadge status={t.status} admin /></Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      {open && (
        <Modal open size="xl" title={`${open.ticket.storeName} — ${open.ticket.subject}`} onClose={() => { setOpen(null); load(); }}
          footer={open.ticket.status === "CLOSED"
            ? <Button variant="ghost" onClick={() => void setStatus("OPEN")}>Yenidən aç</Button>
            : <Button variant="ghost" onClick={() => void setStatus("CLOSED")}>Bağla</Button>}>
          <div className="mb-3"><StatusBadge status={open.ticket.status} admin /></div>
          <SupportThread data={open} base={BASE} admin onChange={setOpen} />
        </Modal>
      )}
    </Card>
  );
}
