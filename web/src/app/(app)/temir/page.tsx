"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { Alert, Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Select, Spinner, Textarea } from "@/components/ui";
import { PhoneInput } from "@/components/PhoneInput";
import { ApiError, api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { printRepair, type Repair, type RepairStatus } from "@/components/repairs/repairReceipt";

const STATUS: Record<RepairStatus, { label: string; tone: "slate" | "sky" | "amber" | "emerald" | "rose" }> = {
  RECEIVED: { label: "Qəbul edildi", tone: "slate" },
  IN_PROGRESS: { label: "Təmirdə", tone: "amber" },
  READY: { label: "Hazırdır", tone: "sky" },
  DELIVERED: { label: "Verildi", tone: "emerald" },
  CANCELLED: { label: "Ləğv edildi", tone: "rose" },
};

type Tab = "OPEN" | "READY" | "DELIVERED" | "CANCELLED";
const TABS: [Tab, string][] = [["OPEN", "Aktiv"], ["READY", "Hazır olanlar"], ["DELIVERED", "Verilənlər"], ["CANCELLED", "Ləğv edilənlər"]];

const num = (v: string) => (v.trim() === "" ? null : Number(v.replace(",", ".")));

/** Təmir qəbzi: a device taken in for repair, its numbered receipt and the way back to the customer. */
export default function RepairsPage() {
  const { isOwner, can, me } = useAuth();
  const allowed = isOwner || can("SALES");
  const [tab, setTab] = useState<Tab>("OPEN");
  const [q, setQ] = useState("");
  const [items, setItems] = useState<Repair[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [readying, setReadying] = useState<Repair | null>(null);
  const [delivering, setDelivering] = useState<Repair | null>(null);
  const store = { name: me?.storeName ?? "" };

  const fail = (e: unknown) => setError(e instanceof ApiError ? e.message : "Alınmadı");
  const load = useCallback(() => {
    setItems(null);
    const p = new URLSearchParams({ status: tab });
    if (q.trim()) p.set("q", q.trim());
    api<Repair[]>(`/api/repairs?${p}`).then(setItems).catch(fail);
  }, [tab, q]);
  useEffect(() => {
    const t = setTimeout(load, q ? 300 : 0);
    return () => clearTimeout(t);
  }, [load, q]);

  if (!allowed) return <Card><EmptyState title="Bu bölmə üçün icazəniz yoxdur" /></Card>;

  async function start(r: Repair) {
    setError(null);
    try {
      await api(`/api/repairs/${r.id}/start`, { method: "POST", json: {} });
      load();
    } catch (e) {
      fail(e);
    }
  }

  async function cancel(r: Repair) {
    const reason = window.prompt(`${r.number} ləğv edilsin? Səbəb (istəyə görə):`, "");
    if (reason === null) return;
    const refund = r.paid > 0 ? window.confirm(`Müştəriyə behi (${formatMoney(r.paid)}) kassadan qaytarılsın?`) : false;
    setError(null);
    try {
      await api(`/api/repairs/${r.id}/cancel`, { method: "POST", json: { reason, refund } });
      setNotice(`${r.number} ləğv edildi${refund ? `, ${formatMoney(r.paid)} qaytarıldı` : ""}`);
      load();
    } catch (e) {
      fail(e);
    }
  }

  return (
    <>
      <PageHeader title="Təmir qəbzləri"
        subtitle="Təmirə gələn cihazı qəbul edin, qəbzi çap edin, hazır olanda müştəriyə SMS gedir."
        actions={<Button onClick={() => setCreating(true)}>+ Yeni qəbul</Button>} />
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      {notice && <div className="mb-4"><Alert kind="success">{notice}</Alert></div>}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="inline-flex flex-wrap rounded-xl bg-slate-100 p-1" role="tablist">
          {TABS.map(([k, l]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
              className={`rounded-lg px-4 py-1.5 text-sm font-medium ${tab === k ? "bg-white text-navy-800 shadow" : "text-slate-500"}`}>{l}</button>
          ))}
        </div>
        <div className="min-w-[220px] flex-1">
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Axtar: qəbz №, ad, telefon, model, IMEI" />
        </div>
      </div>

      {!items ? <Spinner /> : items.length === 0 ? (
        <Card><EmptyState title={q ? "Heç nə tapılmadı" : tab === "OPEN" ? "Təmirdə cihaz yoxdur" : "Siyahı boşdur"} /></Card>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {items.map((r) => (
            <Card key={r.id}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="text-xs text-slate-500">{r.number} · {formatDateTime(r.createdAt)}</div>
                  <div className="mt-0.5 font-semibold text-navy-800">{r.device}</div>
                  {r.imei && <div className="text-xs text-slate-500">IMEI: {r.imei}</div>}
                </div>
                <Badge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Badge>
              </div>
              <div className="mt-2 text-sm text-slate-700">{r.problem}</div>
              {r.workNote && <div className="mt-1 text-sm text-emerald-700">✔ {r.workNote}</div>}
              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
                <span><span className="text-slate-500">Müştəri:</span> {r.customerName}, <a className="text-navy-700 underline" href={`tel:${r.customerPhone}`}>{r.customerPhone}</a></span>
                {(r.finalPrice ?? r.estimatedPrice) != null && <span><span className="text-slate-500">{r.finalPrice != null ? "Qiymət" : "Təxmini"}:</span> {formatMoney(r.finalPrice ?? r.estimatedPrice)}</span>}
                {r.paid > 0 && <span><span className="text-slate-500">Ödənib:</span> {formatMoney(r.paid)}</span>}
                {r.due != null && r.due > 0 && r.status !== "DELIVERED" && <span className="font-medium text-rose-700">Qalıq: {formatMoney(r.due)}</span>}
                {r.dueDate && r.status !== "DELIVERED" && r.status !== "CANCELLED" && <span><span className="text-slate-500">Hazır olacaq:</span> {formatDate(r.dueDate)}</span>}
                {r.status === "READY" && <span className="text-xs text-slate-500">{r.readySmsSent ? "SMS göndərilib" : "SMS getməyib"}</span>}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => void printRepair(store, r)}>🖨 Qəbz</Button>
                {r.status === "RECEIVED" && <Button variant="outline" onClick={() => void start(r)}>Təmirə başla</Button>}
                {(r.status === "RECEIVED" || r.status === "IN_PROGRESS") && <Button onClick={() => setReadying(r)}>Hazırdır</Button>}
                {(r.status === "IN_PROGRESS" || r.status === "READY") && <Button variant="gold" onClick={() => setDelivering(r)}>Müştəriyə ver</Button>}
                {(r.status === "RECEIVED" || r.status === "IN_PROGRESS" || r.status === "READY") && <Button variant="ghost" onClick={() => void cancel(r)}>Ləğv et</Button>}
              </div>
            </Card>
          ))}
        </div>
      )}

      {creating && <CreateModal onClose={() => setCreating(false)} onSaved={(r) => {
        setCreating(false); setTab("OPEN"); setNotice(`${r.number} qəbul edildi`); load(); void printRepair(store, r);
      }} />}
      {readying && <ReadyModal repair={readying} onClose={() => setReadying(null)} onSaved={(msg) => { setReadying(null); setNotice(msg); load(); }} />}
      {delivering && <DeliverModal repair={delivering} onClose={() => setDelivering(null)} onSaved={(r) => {
        setDelivering(null); setNotice(`${r.number} müştəriyə verildi`); load(); void printRepair(store, r);
      }} />}
    </>
  );
}

function CreateModal({ onClose, onSaved }: { onClose: () => void; onSaved: (r: Repair) => void }) {
  const [f, setF] = useState({ customerName: "", customerPhone: "", device: "", imei: "", problem: "", conditionNote: "",
    accessories: "", passcode: "", estimatedPrice: "", prepaid: "", paymentMethod: "CASH", dueDate: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api<Repair>("/api/repairs", {
        method: "POST", json: { ...f, estimatedPrice: num(f.estimatedPrice), prepaid: num(f.prepaid) ?? 0, dueDate: f.dueDate || null },
      });
      onSaved(r);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Yadda saxlanmadı");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open size="xl" title="Təmirə qəbul" onClose={onClose}
      footer={<><Button variant="ghost" onClick={onClose}>Ləğv et</Button><Button type="submit" form="repair-form" disabled={busy}>Qəbul et və qəbzi çap et</Button></>}>
      {error && <div className="mb-3"><Alert>{error}</Alert></div>}
      <form id="repair-form" onSubmit={submit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Müştərinin adı"><Input required maxLength={150} value={f.customerName} onChange={(e) => set("customerName")(e.target.value)} /></Field>
          <Field label="Telefon"><PhoneInput required value={f.customerPhone} onChange={set("customerPhone")} /></Field>
          <Field label="Cihaz (marka, model)"><Input required maxLength={150} value={f.device} onChange={(e) => set("device")(e.target.value)} placeholder="məs. iPhone 13 Pro, qara" /></Field>
          <Field label="IMEI / seriya nömrəsi"><Input maxLength={40} value={f.imei} onChange={(e) => set("imei")(e.target.value)} placeholder="*#06# yığın" /></Field>
        </div>
        <Field label="Problem"><Textarea required rows={2} maxLength={1000} value={f.problem} onChange={(e) => set("problem")(e.target.value)} placeholder="məs. Ekran sınıb, sensor işləmir" /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Cihazın vəziyyəti" hint="Qəbul anında görünən zədələr"><Input maxLength={500} value={f.conditionNote} onChange={(e) => set("conditionNote")(e.target.value)} placeholder="məs. Arxa qapaqda cızıq" /></Field>
          <Field label="Cihazla verilənlər"><Input maxLength={300} value={f.accessories} onChange={(e) => set("accessories")(e.target.value)} placeholder="məs. Adapter, qab, SIM yoxdur" /></Field>
          <Field label="Ekran kilidi / parol" hint="Yalnız servis nüsxəsində çap olunur"><Input maxLength={50} value={f.passcode} onChange={(e) => set("passcode")(e.target.value)} /></Field>
          <Field label="Hazır olacaq tarix"><Input type="date" value={f.dueDate} onChange={(e) => set("dueDate")(e.target.value)} /></Field>
          <Field label="Təxmini qiymət (₼)"><Input type="number" min="0" step="0.01" value={f.estimatedPrice} onChange={(e) => set("estimatedPrice")(e.target.value)} /></Field>
          <Field label="Beh (₼)" hint="Kassaya mədaxil olunur">
            <div className="flex gap-2">
              <Input type="number" min="0" step="0.01" value={f.prepaid} onChange={(e) => set("prepaid")(e.target.value)} />
              <Select value={f.paymentMethod} onChange={(e) => set("paymentMethod")(e.target.value)}><option value="CASH">Nağd</option><option value="CARD">Kart</option></Select>
            </div>
          </Field>
        </div>
      </form>
    </Modal>
  );
}

function ReadyModal({ repair, onClose, onSaved }: { repair: Repair; onClose: () => void; onSaved: (msg: string) => void }) {
  const [price, setPrice] = useState(repair.estimatedPrice != null ? String(repair.estimatedPrice) : "");
  const [work, setWork] = useState(repair.workNote ?? "");
  const [warranty, setWarranty] = useState("");
  const [sms, setSms] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ repair: Repair; smsSent: boolean }>(`/api/repairs/${repair.id}/ready`, {
        method: "POST", json: { finalPrice: num(price), workNote: work, warrantyDays: num(warranty), sendSms: sms },
      });
      onSaved(`${repair.number} hazırdır${sms ? (r.smsSent ? " — müştəriyə SMS göndərildi" : " — SMS getmədi (SMS qoşulmayıb və ya nömrə yanlışdır)") : ""}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Alınmadı");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open title={`Hazırdır — ${repair.number}`} onClose={onClose}
      footer={<><Button variant="ghost" onClick={onClose}>Ləğv et</Button><Button type="submit" form="ready-form" disabled={busy}>Hazırdır</Button></>}>
      {error && <div className="mb-3"><Alert>{error}</Alert></div>}
      <form id="ready-form" onSubmit={submit} className="space-y-4">
        <Field label="Görülən iş"><Textarea rows={2} maxLength={1000} value={work} onChange={(e) => setWork(e.target.value)} placeholder="məs. Ekran dəyişdirildi" /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Yekun qiymət (₼)" hint={repair.paid > 0 ? `Beh: ${formatMoney(repair.paid)}` : undefined}><Input type="number" min="0" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} /></Field>
          <Field label="Zəmanət (gün)"><Input type="number" min="0" max="3650" value={warranty} onChange={(e) => setWarranty(e.target.value)} placeholder="məs. 30" /></Field>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={sms} onChange={(e) => setSms(e.target.checked)} /> Müştəriyə SMS göndər ({repair.customerPhone})</label>
      </form>
    </Modal>
  );
}

function DeliverModal({ repair, onClose, onSaved }: { repair: Repair; onClose: () => void; onSaved: (r: Repair) => void }) {
  const start = repair.finalPrice ?? repair.estimatedPrice;
  const [price, setPrice] = useState(start != null ? String(start) : "");
  const [method, setMethod] = useState("CASH");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const p = num(price);
  const rest = p == null ? null : Math.round((p - repair.paid) * 100) / 100;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onSaved(await api<Repair>(`/api/repairs/${repair.id}/deliver`, { method: "POST", json: { finalPrice: p, paymentMethod: method } }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Alınmadı");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open title={`Müştəriyə ver — ${repair.number}`} onClose={onClose}
      footer={<><Button variant="ghost" onClick={onClose}>Ləğv et</Button><Button variant="gold" type="submit" form="deliver-form" disabled={busy || p == null}>Ver və qəbzi çap et</Button></>}>
      {error && <div className="mb-3"><Alert>{error}</Alert></div>}
      <form id="deliver-form" onSubmit={submit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Yekun qiymət (₼)"><Input required type="number" min="0" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} /></Field>
          <Field label="Ödəniş"><Select value={method} onChange={(e) => setMethod(e.target.value)}><option value="CASH">Nağd</option><option value="CARD">Kart</option></Select></Field>
        </div>
        {rest != null && (
          <div className="rounded-xl bg-slate-50 p-3 text-sm">
            {repair.paid > 0 && <div>Beh: {formatMoney(repair.paid)}</div>}
            {rest > 0 ? <div className="text-lg font-semibold text-navy-800">Alınacaq: {formatMoney(rest)}</div>
              : rest < 0 ? <div className="text-lg font-semibold text-rose-700">Müştəriyə qaytarılacaq: {formatMoney(-rest)}</div>
              : <div className="font-medium text-emerald-700">Tam ödənib</div>}
          </div>
        )}
      </form>
    </Modal>
  );
}
