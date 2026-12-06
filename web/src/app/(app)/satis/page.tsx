"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import { Alert, Badge, Button, Card, EmptyState, Field, Input, Modal, Select, Spinner, StatCard, Table, Td, Th, useConfirm } from "@/components/ui";
import { PosTerminal } from "@/components/sales/PosTerminal";
import { qtyWithUnit } from "@/lib/units";
import { TillSettings } from "@/components/sales/TillSettings";
import { DayEndModal } from "@/components/sales/DayEnd";
import { ShiftBar, ShiftList } from "@/components/sales/Shift";
import { useReturnApproval } from "@/components/sales/ApprovalPin";
import { ApiError, api, openProtected } from "@/lib/api";
import { useDebounced } from "@/lib/useDebounced";
import { setMobileTitle } from "@/lib/mobileTitle";
import { useRouter, useSearchParams } from "next/navigation";
import { createPortal } from "react-dom";
import { AppCard, ListTile, MI, StatTile, appDateTime, appMoney, useIsPhone } from "@/components/mobile/AppUI";
import { formatDate, formatDateTime, formatMoney, todayBaku } from "@/lib/format";
import type { Sale, SalePage } from "@/lib/types";

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const num = (s: string) => (s.trim() === "" ? 0 : Number(s.replace(",", ".")));

/** Satış: the point-of-sale terminal and the sales list with receipt, returns and cancel. */
export default function SalesPage() {
  // the Windows kassa's home menu opens a tab directly (?tab=list / shifts / settings)
  const askedTab = useSearchParams().get("tab");
  const [tab, setTab] = useState<"new" | "list" | "shifts" | "settings">(
    askedTab === "list" || askedTab === "shifts" || askedTab === "settings" ? askedTab : "new");
  useEffect(() => {
    if (askedTab === "list" || askedTab === "shifts" || askedTab === "settings") setTab(askedTab);
  }, [askedTab]);
  // the Windows kassa app: one screen, the till fills it
  const [kiosk, setKiosk] = useState(false);
  const [dayEnd, setDayEnd] = useState(false);
  useEffect(() => setKiosk(!!window.hesabDesktop), []);
  // Windows kassa: "Cədvəl" (barcode line + receipt table, the default) or "Şəkilli" (product catalogue with pictures)
  const [view, setView] = useState<"table" | "catalogue">("table");
  useEffect(() => { try { if (localStorage.getItem("hp_till_view") === "catalogue") setView("catalogue"); } catch { /* storage blocked */ } }, []);
  const switchView = (v: "table" | "catalogue") => { setView(v); try { localStorage.setItem("hp_till_view", v); } catch { /* storage blocked */ } };
  const phone = useIsPhone();
  const newSale = useSearchParams().get("yeni") === "1";
  // phones: the app's titles — "Satış" on the list, "Yeni satış" on the till
  useEffect(() => {
    setMobileTitle(phone && newSale ? "Yeni satış" : "Satış");
    return () => setMobileTitle(null);
  }, [phone, newSale]);
  if (kiosk) {
    return (
      <div className="flex h-full flex-col gap-3">
        <div className="flex shrink-0 flex-wrap items-center gap-3">
          <Image src="/logo.png" alt="HesabPro" width={800} height={392} priority className="h-10 w-auto" />
          <div className="inline-flex rounded-xl bg-white p-1 shadow-sm ring-1 ring-slate-200" role="tablist">
            {([["new", "Kassa"], ["list", "Satışlar"], ["shifts", "Növbələr"], ["settings", "⚙ Parametrlər"]] as const).map(([k, l]) => (
              <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
                className={`rounded-lg px-5 py-2 text-sm font-semibold transition ${tab === k ? "bg-navy-800 text-white shadow" : "text-slate-600 hover:text-navy-800"}`}>{l}</button>
            ))}
          </div>
          <div className="min-w-0 flex-1 [&>div]:mb-0">{tab === "new" && <ShiftBar />}</div>
          {tab === "new" && (
            <div className="inline-flex rounded-xl bg-white p-1 shadow-sm ring-1 ring-slate-200" role="group" aria-label="Kassa görünüşü">
              {([["table", "Cədvəl"], ["catalogue", "Şəkilli"]] as const).map(([k, l]) => (
                <button key={k} type="button" aria-pressed={view === k} onClick={() => switchView(k)}
                  className={`rounded-lg px-3 py-2 text-sm font-semibold transition ${view === k ? "bg-navy-800 text-white shadow" : "text-slate-600 hover:text-navy-800"}`}>{l}</button>
              ))}
            </div>
          )}
          <button type="button" onClick={() => setDayEnd(true)} title="Gün sonu çekini çap et (kassa bağlanışı)"
            className="flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-navy-800 shadow-sm ring-1 ring-slate-200 transition hover:ring-gold-500">
            🧾 Gün sonu çeki
          </button>
          {dayEnd && <DayEndModal onClose={() => setDayEnd(false)} />}
        </div>
        <div className="min-h-0 flex-1">
          {tab === "new" ? <PosTerminal fill scanner={view === "table"} /> : (
            <div className="h-full overflow-y-auto pr-1">{tab === "list" ? <SalesList /> : tab === "shifts" ? <ShiftList /> : <TillSettings />}</div>
          )}
        </div>
      </div>
    );
  }
  if (phone && !kiosk) {
    return newSale ? <><ShiftBar /><PosTerminal /></> : <MobileSales />;
  }
  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="hidden lg:block">
          <h1 className="font-serif text-2xl font-semibold text-navy-800">Satış</h1>
          <p className="text-sm text-slate-500">Kassa terminalı: məhsulu seçin və ya barkodu oxudun, ödənişi qəbul edin</p>
        </div>
        <div className="inline-flex rounded-xl bg-white p-1 shadow-sm ring-1 ring-slate-200" role="tablist">
          {([["new", "Kassa"], ["list", "Satışlar"], ["shifts", "Növbələr"]] as const).map(([k, l]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`rounded-lg px-4 py-2 text-sm font-medium ${tab === k ? "bg-navy-800 text-white shadow" : "text-slate-600"}`}>{l}</button>
          ))}
        </div>
      </div>
      {tab === "new" ? <><ShiftBar /><PosTerminal /></> : tab === "list" ? <SalesList /> : <ShiftList />}
    </>
  );
}

/** The mobile app's "Satış" (sales_screen.dart): this month's net sales, the sales as cards, "Yeni satış". */
function MobileSales() {
  const router = useRouter();
  const [data, setData] = useState<SalePage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<Sale | null>(null);
  const load = useCallback(() => {
    const t = todayBaku();
    api<SalePage>(`/api/sales?from=${t.slice(0, 8)}01&size=100`).then(setData).catch((e) => setError(e instanceof ApiError ? e.message : "Yüklənmədi"));
  }, []);
  useEffect(load, [load]);
  const canReturn = (s: Sale) => s.status === "COMPLETED" && s.returnedAmount < s.total;
  return (
    <div className="pb-24 pt-2">
      {error && <Alert>{error}</Alert>}
      <ShiftBar />
      {!data ? <Spinner /> : (
        <>
          <StatTile label="Bu ayın satışları (xalis)" value={appMoney(data.sum)} hint={`${data.total} satış`} />
          <div className="-mx-1 mt-2">
            {data.items.length === 0 && <p className="py-10 text-center font-semibold text-[#1b1b1f]">Bu ay satış yoxdur</p>}
            {data.items.map((s) => (
              <AppCard key={s.id}>
                <ListTile onClick={() => setOpen(s)}
                  title={<span className="font-semibold">{s.number}{s.customerName ? ` · ${s.customerName}` : ""}</span>}
                  subtitle={[appDateTime(s.createdAt), s.creditAmount > 0 ? `borca ${appMoney(s.creditAmount)}` : null,
                    s.status === "CANCELLED" ? "LƏĞV" : null, s.returnedAmount > 0 && s.status !== "CANCELLED" ? `qaytarılıb ${appMoney(s.returnedAmount)}` : null]
                    .filter(Boolean).join(" · ")}
                  trailing={<>
                    <span className={s.status === "CANCELLED" ? "text-sm font-extrabold text-[#1b1b1f] line-through" : "text-sm font-extrabold text-[#1b1b1f]"}>{appMoney(s.total)}</span>
                    {canReturn(s) && <MI name="assignment_return" style={{ color: "#EA580C" }} />}
                  </>} />
              </AppCard>
            ))}
          </div>
          <p className="mt-1 text-xs text-[#757575]">Çeki açmaq, çap etmək və ya mal qaytarmaq üçün satışa toxunun.</p>
        </>
      )}
      {/* the app's FloatingActionButton; on <body>, since the page's entry animation would pin it mid-page */}
      {typeof document !== "undefined" && createPortal(
        <button type="button" onClick={() => router.push("/satis?yeni=1")}
          className="fixed bottom-6 right-4 z-30 flex h-14 items-center gap-3 rounded-2xl bg-[#DCE1FF] px-4 text-sm font-medium text-[#1b1b1f] shadow-lg lg:hidden">
          <MI name="add_shopping_cart" /> Yeni satış
        </button>, document.body)}
      {open && <SaleModal sale={open} onClose={() => setOpen(null)} onChanged={(next) => { setOpen(next); load(); }} />}
    </div>
  );
}

function SalesList() {
  const today = todayBaku();
  const [filter, setFilter] = useState({ from: today.slice(0, 8) + "01", to: today, q: "", status: "" });
  const [data, setData] = useState<SalePage | null>(null);
  const [open, setOpen] = useState<Sale | null>(null);
  const [error, setError] = useState<string | null>(null);
  const q = useDebounced(filter.q);
  const { from, to, status } = filter;
  const load = useCallback(() => {
    const qs = new URLSearchParams({ size: "100" });
    Object.entries({ from, to, q, status }).forEach(([k, v]) => v && qs.set(k, v));
    api<SalePage>(`/api/sales?${qs}`).then(setData).catch((e) => setError(e instanceof ApiError ? e.message : "Yüklənmədi"));
  }, [from, to, q, status]);
  useEffect(load, [load]);
  return (
    <>
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      <section className="mb-5 grid gap-4 sm:grid-cols-2">
        <StatCard label="Satış sayı" value={String(data?.total ?? "—")} tone="navy" />
        <StatCard label="Xalis satış (qaytarmalar çıxılıb)" value={formatMoney(data?.sum)} tone="emerald" />
      </section>
      <Card>
        <div className="mb-4 grid gap-3 sm:grid-cols-4">
          <Input placeholder="Satış nömrəsi, müştəri, kod" value={filter.q} onChange={(e) => setFilter({ ...filter, q: e.target.value })} aria-label="Axtarış" />
          <Input type="date" value={filter.from} onChange={(e) => setFilter({ ...filter, from: e.target.value })} aria-label="Başlanğıc" />
          <Input type="date" value={filter.to} onChange={(e) => setFilter({ ...filter, to: e.target.value })} aria-label="Son" />
          <Select value={filter.status} onChange={(e) => setFilter({ ...filter, status: e.target.value })} aria-label="Status"><option value="">Hamısı</option><option value="COMPLETED">Tamamlanıb</option><option value="CANCELLED">Ləğv edilib</option></Select>
        </div>
        {!data ? <Spinner /> : data.items.length === 0 ? <EmptyState title="Satış yoxdur" /> : (
          <Table>
            <thead className="bg-slate-50/70"><tr><Th>Nömrə</Th><Th>Tarix</Th><Th>Müştəri</Th><Th className="text-right">Yekun</Th><Th>Ödəniş</Th><Th>Status</Th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {data.items.map((s) => (
                <tr key={s.id} className="cursor-pointer hover:bg-gold-500/5" onClick={() => setOpen(s)}>
                  <Td className="font-medium text-navy-800">{s.number}</Td>
                  <Td>{formatDateTime(s.createdAt)}<div className="text-xs text-slate-400">{s.createdByName}</div></Td>
                  <Td>{s.customerName ?? "—"}</Td>
                  <Td className="text-right tabular-nums">{formatMoney(s.total)}{s.returnedAmount > 0 && <div className="text-xs text-rose-600">−{formatMoney(s.returnedAmount)}</div>}</Td>
                  <Td className="text-xs">{[s.paidCash > 0 && `nağd ${formatMoney(s.paidCash)}`, s.paidCard > 0 && `kart ${formatMoney(s.paidCard)}`, s.creditAmount > 0 && `borc ${formatMoney(s.creditAmount)}`].filter(Boolean).join(" · ")}</Td>
                  <Td>{s.status === "CANCELLED" ? <Badge tone="rose">ləğv</Badge> : s.returnedAmount > 0 ? <Badge tone="amber">qismən qaytarılıb</Badge> : <Badge tone="emerald">tamamlanıb</Badge>}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      {open && <SaleModal sale={open} onClose={() => setOpen(null)} onChanged={(s) => { setOpen(s); load(); }} />}
    </>
  );
}

function SaleModal({ sale, onClose, onChanged }: { sale: Sale; onClose: () => void; onChanged: (s: Sale) => void }) {
  const [ret, setRet] = useState<Record<string, string>>({});
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, confirmDialog] = useConfirm();
  // a return above the store's limit needs a manager's PIN or card: the dialog asks and sends the request again
  const approval = useReturnApproval();
  const active = sale.status === "COMPLETED";

  async function withApproval(send: (pin: string | null) => Promise<Sale>, fallback: string) {
    setBusy(true);
    setError(null);
    try {
      await approval.run(send, (s) => { onChanged(s); setRet({}); });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : fallback);
    } finally {
      setBusy(false);
    }
  }

  const left = (i: Sale["items"][number]) => r3(i.quantity - i.returnedQty);
  const openItems = sale.items.filter((i) => left(i) > 0);

  async function send(items: { saleItemId: string; quantity: number | string }[]) {
    if (!items.length) return;
    await withApproval((approvalPin) => api<Sale>(`/api/sales/${sale.id}/returns`, { method: "POST", json: { items, reason: reason || null, approvalPin } }), "Qaytarılmadı");
  }
  async function doReturn() {
    await send(Object.entries(ret).filter(([, v]) => num(v) > 0).map(([saleItemId, quantity]) => ({ saleItemId, quantity })));
  }
  /** One product: the typed amount, or all of it that is still unreturned. */
  async function returnOne(i: Sale["items"][number]) {
    const q = Math.min(num(ret[i.id] ?? "") || left(i), left(i));
    if (!(await confirm(<>{i.name}: <b>{qtyWithUnit(q, i.unit)}</b> geri qaytarılsın? Mal anbara qayıdır, pulu əvvəlcə borcdan çıxılır, qalanı kassadan qaytarılır.</>, { confirmLabel: "↩ Qaytar" }))) return;
    await send([{ saleItemId: i.id, quantity: q }]);
  }
  /** The whole receipt goes back as a return (not a cancel: the sale stays in the history with its return). */
  async function returnAll() {
    if (!(await confirm(<>{sale.number}: bütün mallar ({openItems.length}) geri qaytarılsın? Mallar anbara qayıdır, pul əvvəlcə borcdan çıxılır, qalanı kassadan qaytarılır.</>, { danger: true, confirmLabel: "↩ Hamısını qaytar" }))) return;
    await send(openItems.map((i) => ({ saleItemId: i.id, quantity: left(i) })));
  }
  return (
    <Modal open size="xl" title={`Satış ${sale.number}`} onClose={onClose}
      footer={<>
        <Button variant="outline" onClick={() => openProtected(`/api/sales/${sale.id}/receipt`)}>Çek (PDF)</Button>
        <Button variant="outline" onClick={() => openProtected(`/api/sales/${sale.id}/invoice`)}>Qaimə-faktura</Button>
        {active && openItems.length > 0 && <Button variant="danger" disabled={busy} onClick={returnAll}>↩ Bütün çeki qaytar</Button>}
        <Button variant="ghost" onClick={onClose}>Bağla</Button>
      </>}>
      {error && <div className="mb-3"><Alert>{error}</Alert></div>}
      <p className="mb-3 text-sm text-slate-600">{formatDate(sale.soldOn)} · {sale.createdByName}{sale.customerName ? ` · ${sale.customerName}` : ""}</p>
      <Table>
        <thead className="bg-slate-50/70"><tr><Th>Məhsul</Th><Th className="text-right">Miqdar</Th><Th className="text-right">Qiymət</Th><Th className="text-right">Cəmi</Th>{active && <Th>Qaytar</Th>}</tr></thead>
        <tbody className="divide-y divide-slate-100">
          {sale.items.map((i) => (
            <tr key={i.id}>
              <Td>{i.name}{i.returnedQty > 0 && <div className="text-xs text-rose-600">qaytarılıb {i.returnedQty}</div>}</Td>
              <Td className="text-right tabular-nums">{qtyWithUnit(Number(i.quantity), i.unit)}</Td>
              <Td className="text-right tabular-nums">{formatMoney(i.unitPrice)}</Td>
              <Td className="text-right tabular-nums">{formatMoney(i.lineTotal)}</Td>
              {active && <Td>{left(i) > 0 ? (
                <div className="flex items-center gap-1.5">
                  <Input type="number" min="0" max={left(i)} step="0.001" className="w-20" value={ret[i.id] ?? ""} placeholder={String(left(i))}
                    onChange={(e) => setRet({ ...ret, [i.id]: e.target.value })} aria-label="Qaytarılan miqdar" />
                  <Button variant="outline" className="whitespace-nowrap px-2.5 py-1.5 text-xs" disabled={busy} onClick={() => returnOne(i)}>↩ Qaytar</Button>
                </div>
              ) : <span className="text-xs text-slate-400">qaytarılıb</span>}</Td>}
            </tr>
          ))}
        </tbody>
      </Table>
      <div className="mt-3 grid gap-1 text-sm">
        {sale.discount > 0 && <div className="flex justify-between"><span>Endirim</span><span>−{formatMoney(sale.discount)}</span></div>}
        <div className="flex justify-between font-semibold"><span>Yekun</span><span>{formatMoney(sale.total)}</span></div>
        <div className="flex justify-between text-slate-500"><span>Nağd / Kart / Borc</span><span>{formatMoney(sale.paidCash)} / {formatMoney(sale.paidCard)} / {formatMoney(sale.creditAmount)}</span></div>
        {sale.returns.map((r) => <div key={r.id} className="flex justify-between text-rose-600"><span>Qaytarma {formatDate(r.returnedOn)} (borcdan {formatMoney(r.debtReduced)}, pul {formatMoney(r.refunded)}){r.approvedByName && r.approvedByName !== r.createdByName ? ` · təsdiq: ${r.approvedByName}` : ""}</span><span>−{formatMoney(r.amount)}</span></div>)}
      </div>
      {active && (
        <div className="mt-4 flex flex-wrap items-end gap-2">
          <div className="flex-1"><Field label="Səbəb"><Input maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></Field></div>
          <Button variant="outline" disabled={busy || !Object.values(ret).some((v) => num(v) > 0)} onClick={doReturn}>Yazılanları qaytar</Button>
        </div>
      )}
      <p className="mt-3 text-xs text-slate-400">Tək mal üçün sətirdəki “↩ Qaytar”, bütün çek üçün “↩ Bütün çeki qaytar”. Neçə ədəd qaytarılacağını yazmasanız, sətrin hamısı qaytarılır. Qaytarma əvvəlcə bu satışın ödənilməmiş borcunu azaldır, qalanı kassadan pul kimi qaytarılır.</p>
      {confirmDialog}
      {approval.dialog}
    </Modal>
  );
}
