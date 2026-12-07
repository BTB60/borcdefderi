"use client";

import { useEffect, useState } from "react";
import { Alert, Badge, Button, Card, Field, Input, Modal, Select, useConfirm } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { formatDate, formatMoney, todayBaku } from "@/lib/format";
import { waLink } from "@/lib/whatsapp";

export type InstallmentItem = { seq: number; dueDate: string; amount: number; paid: number; status: "PAID" | "OVERDUE" | "DUE_SOON" | "PARTIAL" | "UPCOMING"; daysLate: number };
export type InstallmentPlan = {
  id: string; customerId: string; customerName: string; customerPhone: string | null; total: number; paid: number; left: number;
  overdue: number; status: "ACTIVE" | "COMPLETED"; startedAt: string; note: string | null; next?: InstallmentItem | null; items: InstallmentItem[];
  /** Taksit əlavəsi included in total (0 when none). */
  markup: number; markupPercent: number; everyMonths: number;
};

const esc = (v: string) => v.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);

/** A4 taksit qrafiki for the customer to sign: parts with dates, what is paid, the əlavə, signature lines. */
export function installmentHtml(store: string, p: InstallmentPlan): string {
  const rows = p.items.map((i) => `<tr><td>${i.seq}</td><td>${formatDate(i.dueDate)}</td><td class="r">${formatMoney(i.amount)}</td>`
    + `<td class="r">${i.paid > 0 ? formatMoney(i.paid) : ""}</td><td>${ITEM_STATUS[i.status].label}</td><td class="sig"></td></tr>`).join("");
  const base = p.total - p.markup;
  return `<!doctype html><html><head><meta charset="utf-8"><title>Taksit qrafiki — ${esc(p.customerName)}</title><style>
@page{size:A4;margin:16mm}body{font:13px/1.45 Segoe UI,system-ui,sans-serif;color:#101C35}
h1{font:600 22px Georgia,serif;margin:0 0 2px}.muted{color:#64748b}.box{display:flex;gap:24px;margin:14px 0;padding:10px 14px;border:1px solid #cbd5e1;border-radius:8px}
.box b{display:block;font-size:16px}table{width:100%;border-collapse:collapse;margin-top:8px}th,td{border:1px solid #cbd5e1;padding:6px 8px;text-align:left}
th{background:#f1f5f9;font-weight:600}.r{text-align:right;font-variant-numeric:tabular-nums}.sig{width:22%}
.sign{display:flex;justify-content:space-between;margin-top:40px}.sign div{width:42%;border-top:1px solid #101C35;padding-top:4px;font-size:12px}
</style></head><body>
<h1>Taksit qrafiki</h1><div class="muted">${esc(store)} · tərtib edilib ${formatDate(p.startedAt.slice(0, 10))}</div>
<div class="box"><div><span class="muted">Müştəri</span><b>${esc(p.customerName)}</b>${p.customerPhone ? esc(p.customerPhone) : ""}</div>
<div><span class="muted">Məbləğ</span><b>${formatMoney(base)}</b></div>
${p.markup > 0 ? `<div><span class="muted">Taksit əlavəsi (${p.markupPercent}%)</span><b>${formatMoney(p.markup)}</b></div>` : ""}
<div><span class="muted">Cəmi ödəniləcək</span><b>${formatMoney(p.total)}</b></div>
<div><span class="muted">Qalıb</span><b>${formatMoney(p.left)}</b></div></div>
${p.note ? `<p>${esc(p.note)}</p>` : ""}
<table><thead><tr><th>№</th><th>Tarix</th><th class="r">Məbləğ</th><th class="r">Ödənib</th><th>Vəziyyət</th><th>İmza</th></tr></thead><tbody>${rows}</tbody></table>
<div class="sign"><div>Satıcı: ${esc(store)}</div><div>Müştəri: ${esc(p.customerName)}</div></div>
</body></html>`;
}

/** Prints the schedule through a hidden frame (A4, any printer). */
export function printInstallment(store: string, p: InstallmentPlan) {
  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
  frame.srcdoc = installmentHtml(store, p);
  frame.onload = () => setTimeout(() => { frame.contentWindow?.focus(); frame.contentWindow?.print(); }, 200);
  document.body.appendChild(frame);
  setTimeout(() => frame.remove(), 60_000);
}

export const ITEM_STATUS: Record<InstallmentItem["status"], { label: string; tone: "emerald" | "rose" | "amber" | "sky" | "slate" }> = {
  PAID: { label: "Ödənib", tone: "emerald" },
  OVERDUE: { label: "Gecikir", tone: "rose" },
  DUE_SOON: { label: "Vaxtı çatır", tone: "amber" },
  PARTIAL: { label: "Qismən", tone: "sky" },
  UPCOMING: { label: "Gözlənilir", tone: "slate" },
};

/** WhatsApp text about the next part (or the late sum). */
export function installmentText(store: string, p: InstallmentPlan): string {
  const n = p.next;
  if (p.overdue > 0) {
    return `Hörmətli ${p.customerName}, ${store} mağazasına taksit ödənişiniz gecikir: ${formatMoney(p.overdue)}. Zəhmət olmasa ödənişi edin. Qalan borc: ${formatMoney(p.left)}.`;
  }
  return n
    ? `Hörmətli ${p.customerName}, ${store} mağazasına növbəti taksit ödənişiniz ${formatDate(n.dueDate)} tarixindədir: ${formatMoney(n.amount - n.paid)}. Qalan borc: ${formatMoney(p.left)}.`
    : `Hörmətli ${p.customerName}, taksit borcunuz tam ödənib. Təşəkkür edirik!`;
}

function addMonths(iso: string, n: number) {
  const d = new Date(iso + "T00:00:00");
  d.setMonth(d.getMonth() + n);
  return d.toISOString().slice(0, 10);
}

/**
 * The schedule form: sum, parts, first date, interval and the taksit əlavəsi (%), with the monthly part worked out
 * live. Used on the customer card and at the till after a sale on credit.
 */
export function InstallmentForm({ customerId, defaultTotal, maxTotal, replacing, onDone, onCancel }: {
  customerId: string; defaultTotal: number; maxTotal: number;
  /** An open plan that the new one replaces (its rest is usually part of the sum). */
  replacing?: InstallmentPlan | null;
  onDone: (p: InstallmentPlan) => void; onCancel: () => void;
}) {
  const [total, setTotal] = useState(String(defaultTotal));
  const [count, setCount] = useState("6");
  const [first, setFirst] = useState(() => addMonths(todayBaku(), 1));
  const [every, setEvery] = useState("1");
  const [markup, setMarkup] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const t = Number(total.replace(",", ".")) || 0;
  const c = Math.max(0, Math.floor(Number(count) || 0));
  const pct = Number(markup.replace(",", ".")) || 0;
  const extra = Math.round(t * pct) / 100;
  const sum = Math.round((t + extra) * 100) / 100;
  const part = c >= 2 ? Math.floor((sum / c) * 100) / 100 : 0;
  const tooBig = t > maxTotal + 0.004;
  const ok = !busy && c >= 2 && c <= 60 && t > 0 && !tooBig && pct >= 0 && pct <= 100;

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const p = await api<InstallmentPlan>(`/api/customers/${customerId}/installments`, {
        method: "POST", json: { total: t, count: c, firstDate: first, everyMonths: Number(every), markupPercent: pct, note: note.trim() || null },
      });
      onDone(p);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Qrafik qurulmadı");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      {error && <Alert>{error}</Alert>}
      {replacing && replacing.status === "ACTIVE" && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800 ring-1 ring-amber-200">
          Müştərinin açıq taksiti var (qalıb {formatMoney(replacing.left)}). Yeni qrafik onu əvəz edir — məbləğə köhnə qalıq da daxildir.
        </p>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Məbləğ (₼)" hint={`ən çox ${formatMoney(maxTotal)} (açıq borc)`}><Input inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value)} /></Field>
        <Field label="Hissə sayı"><Input inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value.replace(/\D/g, ""))} /></Field>
        <Field label="İlk ödəniş"><Input type="date" value={first} min={todayBaku()} onChange={(e) => setFirst(e.target.value)} /></Field>
        <Field label="Aralıq">
          <Select value={every} onChange={(e) => setEvery(e.target.value)}>
            <option value="1">Hər ay</option>
            <option value="2">2 aydan bir</option>
            <option value="3">3 aydan bir</option>
          </Select>
        </Field>
        <Field label="Taksit əlavəsi (%)" hint="Hissə-hissə ödəmə üçün faiz; borca əlavə olunur"><Input inputMode="decimal" placeholder="0" value={markup} onChange={(e) => setMarkup(e.target.value.replace(/[^\d.,]/g, ""))} /></Field>
        <Field label="Qeyd" hint="Məs: iPhone 15, IMEI …"><Input maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </div>
      <div className="flex flex-wrap gap-2">
        {[3, 6, 9, 12, 18, 24].map((n) => (
          <button key={n} type="button" onClick={() => setCount(String(n))}
            className={`rounded-lg px-3 py-1 text-sm font-medium ring-1 ${c === n ? "bg-navy-800 text-white ring-navy-800" : "text-navy-800 ring-slate-200 hover:ring-gold-500"}`}>{n} ay</button>
        ))}
      </div>
      {tooBig && <p className="text-sm text-rose-700">Məbləğ müştərinin açıq borcundan ({formatMoney(maxTotal)}) çox ola bilməz.</p>}
      {c >= 2 && t > 0 && !tooBig && (
        <div className="rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-600">
          {extra > 0 && <p>{formatMoney(t)} + {pct}% əlavə {formatMoney(extra)} = <b className="text-navy-800">{formatMoney(sum)}</b></p>}
          <p><b className="text-navy-800">{c} × {formatMoney(part)}</b>{Math.abs(part * c - sum) > 0.004 ? ` (sonuncu ${formatMoney(Math.round((sum - part * (c - 1)) * 100) / 100)})` : ""} · son ödəniş {formatDate(addMonths(first, (c - 1) * Number(every)))}</p>
        </div>
      )}
      <div className="flex gap-2">
        <Button variant="gold" disabled={!ok} onClick={() => void create()}>{busy ? "Qurulur…" : "Qrafik qur"}</Button>
        <Button variant="ghost" onClick={onCancel}>Ləğv et</Button>
      </div>
    </div>
  );
}

/**
 * Till: right after a sale with a part on credit, split that part (plus the rest of an open plan) into a schedule,
 * then print it for the customer to sign.
 */
export function InstallmentAfterSale({ customerId, customerName, credit, storeName, onClose }: {
  customerId: string; customerName: string; credit: number; storeName: string; onClose: () => void;
}) {
  const [data, setData] = useState<{ plan?: InstallmentPlan | null; openBalance: number } | null>(null);
  const [made, setMade] = useState<InstallmentPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<{ plan?: InstallmentPlan | null; openBalance: number }>(`/api/customers/${customerId}/installments`).then(setData)
      .catch((e) => setError(e instanceof ApiError ? e.message : "Yüklənmədi"));
  }, [customerId]);
  const old = data?.plan && data.plan.status === "ACTIVE" ? data.plan : null;
  const start = data ? Math.min(data.openBalance, Math.round((credit + (old?.left ?? 0)) * 100) / 100) : 0;
  return (
    <Modal open title={`Taksit — ${customerName}`} onClose={onClose}
      footer={made ? <><Button variant="ghost" onClick={onClose}>Bağla</Button><Button variant="gold" onClick={() => printInstallment(storeName, made)}>🖨 Qrafiki çap et</Button></> : undefined}>
      {error ? <Alert>{error}</Alert> : !data ? <p className="text-sm text-slate-500">Yüklənir…</p> : made ? (
        <div className="space-y-2 text-sm">
          <Alert kind="success">Qrafik quruldu: {made.items.length} × {formatMoney(made.items[0]?.amount ?? 0)}, cəmi {formatMoney(made.total)}.</Alert>
          <ul className="divide-y divide-slate-100">
            {made.items.map((i) => <li key={i.seq} className="flex justify-between py-1.5"><span className="text-slate-500">{i.seq}. {formatDate(i.dueDate)}</span><span className="tabular-nums font-medium text-navy-800">{formatMoney(i.amount)}</span></li>)}
          </ul>
          <p className="text-xs text-slate-500">Çap edib müştəriyə imzalatın. Ödədikcə “Borc ödə” ilə yazın — hissələr özü bağlanır.</p>
        </div>
      ) : (
        <InstallmentForm customerId={customerId} defaultTotal={start} maxTotal={data.openBalance} replacing={old}
          onDone={setMade} onCancel={onClose} />
      )}
    </Modal>
  );
}

/** Taksit qrafiki on the customer card: make the schedule, see what is paid / late, remind by WhatsApp. */
export function InstallmentCard({ customerId, storeName, onChange }: { customerId: string; storeName: string; onChange?: () => void }) {
  const base = `/api/customers/${customerId}/installments`;
  const [data, setData] = useState<{ plan?: InstallmentPlan | null; openBalance: number } | null>(null);
  const [form, setForm] = useState(false);
  const [confirm, confirmDialog] = useConfirm();

  const load = () => api<{ plan?: InstallmentPlan | null; openBalance: number }>(base).then(setData).catch(() => undefined);
  useEffect(() => { void load(); }, [customerId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!data) return null;
  const plan = data.plan ?? null;

  async function close() {
    if (!(await confirm("Taksit qrafiki bağlansın? Borc özü dəyişmir, yalnız qrafik silinir.", { title: "Qrafiki bağla", confirmLabel: "Bəli, bağla", danger: true }))) return;
    await api(base, { method: "DELETE" });
    await load();
  }

  const wa = plan ? waLink(plan.customerPhone, installmentText(storeName, plan)) : null;

  return (
    <Card>
      {confirmDialog}
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h2 className="font-serif text-lg font-semibold text-navy-800">Taksit qrafiki</h2>
        {plan && <Badge tone={plan.status === "COMPLETED" ? "emerald" : plan.overdue > 0 ? "rose" : "navy"}>{plan.status === "COMPLETED" ? "Tam ödənib" : plan.overdue > 0 ? `Gecikir ${formatMoney(plan.overdue)}` : "Aktiv"}</Badge>}
      </div>
      {form ? (
        <InstallmentForm customerId={customerId} defaultTotal={data.openBalance} maxTotal={data.openBalance} replacing={plan}
          onDone={() => { setForm(false); void load(); onChange?.(); }} onCancel={() => setForm(false)} />
      ) : plan ? (
        <div className="space-y-3">
          <div>
            <div className="flex justify-between text-sm"><span className="text-slate-500">Ödənib</span><span className="font-semibold tabular-nums text-navy-800">{formatMoney(plan.paid)} / {formatMoney(plan.total)}</span></div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.min(100, (plan.paid / plan.total) * 100)}%` }} /></div>
          </div>
          {plan.markup > 0 && <p className="text-xs text-slate-500">Taksit əlavəsi daxildir: {plan.markupPercent}% · {formatMoney(plan.markup)}</p>}
          {plan.note && <p className="text-xs text-slate-500">{plan.note}</p>}
          <ul className="divide-y divide-slate-100 text-sm">
            {plan.items.map((i) => (
              <li key={i.seq} className="flex items-center justify-between gap-2 py-2">
                <span className="text-slate-500">{i.seq}. {formatDate(i.dueDate)}</span>
                <span className="flex items-center gap-2">
                  <span className="tabular-nums font-medium text-navy-800">{formatMoney(i.amount)}</span>
                  <Badge tone={ITEM_STATUS[i.status].tone}>{ITEM_STATUS[i.status].label}{i.status === "OVERDUE" ? ` ${i.daysLate} gün` : ""}</Badge>
                </span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-slate-500">Müştəri “Borc ödə” ilə ödədikcə hissələr ardıcıl ödənmiş sayılır.</p>
          <div className="flex flex-wrap gap-2">
            {wa && plan.status !== "COMPLETED" && <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-500">WhatsApp xatırlatma</a>}
            <Button variant="outline" onClick={() => printInstallment(storeName, plan)}>🖨 Çap et</Button>
            <Button variant="outline" disabled={data.openBalance <= 0} onClick={() => setForm(true)}>Yenidən qur</Button>
            <Button variant="ghost" onClick={() => void close()}>Qrafiki bağla</Button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-slate-500">Borcu aylara bölün: hər hissənin tarixi olur, gecikən hissələr qırmızı görünür. İstəsəniz taksit əlavəsi (%) yazın.</p>
          <Button variant="outline" disabled={data.openBalance <= 0} onClick={() => setForm(true)}>Borcu hissələrə böl</Button>
          {data.openBalance <= 0 && <p className="text-xs text-slate-400">Müştərinin açıq borcu yoxdur.</p>}
        </div>
      )}
    </Card>
  );
}
