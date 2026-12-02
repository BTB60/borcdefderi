"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Alert, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Spinner, Textarea } from "@/components/ui";
import { StatusBadge, SupportThread, type SupportThreadData, type SupportTicket } from "@/components/support/SupportThread";
import { ApiError, api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";

const BASE = "/api/support/tickets";

/** "Kömək": the store writes to the HesabPro team and reads the answers. */
export default function SupportPage() {
  const [tickets, setTickets] = useState<SupportTicket[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<SupportThreadData | null>(null);
  const [creating, setCreating] = useState(false);

  const load = () => api<SupportTicket[]>(BASE).then(setTickets).catch((e) => setError(e instanceof ApiError ? e.message : "Yüklənmədi"));
  useEffect(() => { void load(); }, []);

  async function show(id: string) {
    try { setOpen(await api<SupportThreadData>(`${BASE}/${id}`)); } catch (e) { setError(e instanceof ApiError ? e.message : "Açılmadı"); }
  }

  return (
    <>
      <PageHeader title="Kömək və dəstək" subtitle="Sualınızı və ya probleminizi yazın — HesabPro komandası burada cavab verir"
        actions={<Button variant="gold" onClick={() => setCreating(true)}>+ Yeni müraciət</Button>} />
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      <Card>
        {!tickets ? <Spinner /> : tickets.length === 0 ? (
          <EmptyState title="Hələ müraciət yoxdur" text="Proqramla bağlı sualınız varsa, “Yeni müraciət” ilə yazın." />
        ) : (
          <ul className="divide-y divide-slate-100">
            {tickets.map((t) => (
              <li key={t.id}>
                <button type="button" onClick={() => void show(t.id)} className="flex w-full items-start justify-between gap-3 py-3 text-left hover:bg-slate-50">
                  <div className="min-w-0">
                    <p className="font-medium text-navy-800">{t.subject}</p>
                    <p className="truncate text-sm text-slate-500">{t.lastFromAdmin ? "Dəstək: " : ""}{t.lastMessage}</p>
                    <p className="text-xs text-slate-400">{formatDateTime(t.updatedAt)}</p>
                  </div>
                  <StatusBadge status={t.status} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {creating && <NewTicket onClose={() => setCreating(false)} onDone={(d) => { setCreating(false); setOpen(d); void load(); }} />}
      {open && (
        <Modal open title={open.ticket.subject} onClose={() => { setOpen(null); void load(); }}
          footer={open.ticket.status !== "CLOSED" ? (
            <Button variant="ghost" onClick={async () => { setOpen(await api<SupportThreadData>(`${BASE}/${open.ticket.id}/close`, { method: "POST" })); }}>
              Problem həll olundu — bağla
            </Button>
          ) : undefined}>
          <div className="mb-3"><StatusBadge status={open.ticket.status} /></div>
          <SupportThread data={open} base={BASE} onChange={setOpen} />
        </Modal>
      )}
    </>
  );
}

function NewTicket({ onClose, onDone }: { onClose: () => void; onDone: (d: SupportThreadData) => void }) {
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onDone(await api<SupportThreadData>(BASE, { method: "POST", json: { subject, body } }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Göndərilmədi");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open title="Yeni müraciət" onClose={onClose}
      footer={<><Button variant="ghost" onClick={onClose}>Ləğv et</Button><Button type="submit" form="support-form" disabled={busy}>Göndər</Button></>}>
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      <form id="support-form" onSubmit={submit} className="space-y-4">
        <Field label="Mövzu"><Input required maxLength={150} value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="məs. Çek printeri çap etmir" /></Field>
        <Field label="Ətraflı yazın"><Textarea required rows={5} maxLength={4000} value={body} onChange={(e) => setBody(e.target.value)} /></Field>
      </form>
    </Modal>
  );
}
