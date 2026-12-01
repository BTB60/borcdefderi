"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import { Alert, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Spinner, Table, Td, Th } from "@/components/ui";
import { PhoneInput } from "@/components/PhoneInput";
import { AccountModal } from "@/components/debts/AccountModals";
import { ApiError, api, download } from "@/lib/api";
import { PartyImportModal } from "@/components/PartyImportModal";
import { useAuth } from "@/lib/auth";
import { formatMoney } from "@/lib/format";
import { useDebounced } from "@/lib/useDebounced";
import type { Party } from "@/lib/types";

type Tab = "customers" | "companies";
type FormState = { name: string; phone: string; note: string };
const EMPTY: FormState = { name: "", phone: "", note: "" };

export default function PartiesPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <PartiesList />
    </Suspense>
  );
}

function PartiesList() {
  const search = useSearchParams();
  const { can, isOwner } = useAuth();
  const canCustomers = isOwner || can("CUSTOMER_DEBTS");
  const canCompanies = isOwner || can("COMPANY_RECEIVABLES") || can("COMPANY_PAYABLES");
  const [tab, setTab] = useState<Tab>(
    canCompanies && (search.get("tip") === "sirket" || !canCustomers) ? "companies" : "customers",
  );
  const [q, setQ] = useState("");
  const applied = useDebounced(q.trim());
  const [items, setItems] = useState<Party[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState<Party | "new" | null>(() => (search.get("yeni") ? "new" : null));
  const [account, setAccount] = useState<{ mode: "charge" | "pay"; party: Party } | null>(null);
  const [reload, setReload] = useState(0);
  const [importing, setImporting] = useState(false);

  useEffect(() => setItems(null), [tab]);
  useEffect(() => {
    let current = true; // a slower answer for an earlier letter never replaces a newer list
    const qs = applied ? `?q=${encodeURIComponent(applied)}` : "";
    api<Party[]>(`/api/${tab}${qs}`)
      .then((l) => current && setItems(l))
      .catch((e) => current && setError(e instanceof ApiError ? e.message : "Siyahı yüklənmədi"));
    return () => { current = false; };
  }, [tab, applied, reload]);

  const label = tab === "customers" ? "Müştəri" : "Şirkət";

  return (
    <>
      <PageHeader
        title="Müştəri və tədarükçülər"
        subtitle="Borc və alacaq qeydlərində istifadə olunan tərəflər"
        actions={
          <>
            <Button variant="outline" onClick={() => download(`/api/reports/${tab}/export`, `${tab}.xlsx`).catch((e) => setError(e instanceof ApiError ? e.message : "Excel hazırlanmadı"))}>Excel</Button>
            <Button variant="outline" onClick={() => setImporting(true)}>Excel-dən import</Button>
            <Link href="/kampaniya" className="inline-flex items-center rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2 text-sm font-medium text-emerald-800 hover:bg-emerald-100">WhatsApp kampaniyası</Link>
            <Button variant="gold" onClick={() => setEditing("new")}>+ {label} əlavə et</Button>
          </>
        }
      />
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      {notice && <div className="mb-4"><Alert kind="success">{notice}</Alert></div>}

      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="inline-flex rounded-xl bg-white p-1 shadow-sm ring-1 ring-slate-200" role="tablist">
          {canCustomers && (
            <button role="tab" aria-selected={tab === "customers"} onClick={() => setTab("customers")} className={`rounded-lg px-4 py-2 text-sm font-medium transition ${tab === "customers" ? "bg-navy-800 text-white shadow" : "text-slate-600 hover:text-navy-800"}`}>Müştərilər</button>
          )}
          {canCompanies && (
            <button role="tab" aria-selected={tab === "companies"} onClick={() => setTab("companies")} className={`rounded-lg px-4 py-2 text-sm font-medium transition ${tab === "companies" ? "bg-navy-800 text-white shadow" : "text-slate-600 hover:text-navy-800"}`}>Tədarükçülər</button>
          )}
        </div>
        <div className="flex-1">
          <Input type="search" placeholder={tab === "customers" ? "Ad, telefon və ya müştəri kodu (HP-…)" : "Ad və ya telefon üzrə axtar"} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Axtarış" />
        </div>
      </div>

      <Card>
        {!items ? (
          <Spinner />
        ) : items.length === 0 ? (
          <EmptyState title={`${label} tapılmadı`} text="Yeni qeyd əlavə edin." />
        ) : (
          <Table>
            <thead className="bg-slate-50/70">
              <tr><Th>Ad</Th>{tab === "customers" && <Th>Kod</Th>}<Th>Telefon</Th>{tab === "customers" && <Th className="text-right">Açıq borc</Th>}<Th>Qeyd</Th><Th className="text-right">Əməliyyat</Th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((p) => (
                <tr key={p.id} className="transition-colors hover:bg-gold-500/5">
                  <Td className="font-medium text-navy-800">
                    <Link href={`/kontragentlar/${tab === "customers" ? "musteri" : "sirket"}/${p.id}`} className="hover:text-gold-600 hover:underline">{p.name}</Link>
                    {(p.overdueDebts ?? 0) > 0 && <span className="ml-2 rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-600">gecikmiş</span>}
                  </Td>
                  {tab === "customers" && <Td className="text-xs text-slate-500">{p.code ?? "—"}</Td>}
                  <Td>{p.phone ?? "—"}</Td>
                  {tab === "customers" && <Td className={`text-right tabular-nums ${p.openBalance > 0 ? "text-rose-700" : "text-slate-500"}`}>{formatMoney(p.openBalance)}</Td>}
                  <Td className="max-w-[18rem] truncate text-slate-500">{p.note ?? "—"}</Td>
                  <Td className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button variant="gold" className="px-3 py-1.5" onClick={() => setAccount({ mode: "charge", party: p })}>+ Borc əlavə et</Button>
                      <Button variant="primary" className="px-3 py-1.5" onClick={() => setAccount({ mode: "pay", party: p })}>Borc ödə</Button>
                      <Link href={`/kontragentlar/${tab === "customers" ? "musteri" : "sirket"}/${p.id}`}><Button variant="outline" className="px-3 py-1.5">Profil</Button></Link>
                      <Button variant="ghost" onClick={() => setEditing(p)}>Redaktə</Button>
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      {account && (
        <AccountModal
          mode={account.mode}
          isCustomer={tab === "customers"}
          partyId={account.party.id}
          onClose={() => setAccount(null)}
          onSaved={(msg) => {
            setAccount(null);
            setNotice(msg);
            setReload((r) => r + 1);
          }}
        />
      )}
      {importing && (
        <PartyImportModal tab={tab} onClose={() => setImporting(false)} onDone={(msg) => {
          setImporting(false);
          setNotice(msg);
          setReload((r) => r + 1);
        }} />
      )}
      {editing && (
        <PartyModal
          tab={tab}
          party={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(msg) => {
            setEditing(null);
            setNotice(msg);
            setReload((r) => r + 1);
          }}
        />
      )}
    </>
  );
}

function PartyModal({ tab, party, onClose, onSaved }: { tab: Tab; party: Party | null; onClose: () => void; onSaved: (msg: string) => void }) {
  const [form, setForm] = useState<FormState>(party ? { name: party.name, phone: party.phone ?? "", note: party.note ?? "" } : EMPTY);
  const [discountPct, setDiscountPct] = useState(party?.discountPercent ? String(party.discountPercent) : "");
  const [limit, setLimit] = useState(party?.creditLimit != null ? String(party.creditLimit) : "");
  const [taxId, setTaxId] = useState(party?.taxId ?? "");
  const [birthday, setBirthday] = useState(party?.birthday ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const label = tab === "customers" ? "müştəri" : "şirkət";

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setErrors({});
    const pct = Number(discountPct.replace(",", ".")) || 0;
    const body = { name: form.name, phone: form.phone || null, note: form.note || null, ...(tab === "customers" ? { discountPercent: pct, ...(limit.trim() ? { creditLimit: limit.trim().replace(",", ".") } : { noCreditLimit: true }) } : {}) };
    try {
      const saved = party ? await api<Party>(`/api/${tab}/${party.id}`, { method: "PUT", json: body })
        : await api<Party>(`/api/${tab}`, { method: "POST", json: body });
      if (tab === "customers" && (birthday || party?.birthday) && birthday !== (party?.birthday ?? "")) {
        await api(`/api/customers/${saved.id}/birthday`, { method: "PUT", json: { birthday: birthday || null } });
      }
      if (tab === "customers" && (taxId.trim() || party?.taxId)) {
        await api(`/api/customers/${saved.id}/tax-id`, { method: "PUT", json: { taxId: taxId.trim() || null } });
      }
      onSaved(party ? "Dəyişikliklər yadda saxlanıldı" : `Yeni ${label} əlavə edildi`);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setErrors(err.fields ?? {});
      } else setError("Yadda saxlanılmadı");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      title={party ? `Redaktə — ${party.name}` : `Yeni ${label}`}
      onClose={onClose}
      footer={<><Button variant="ghost" onClick={onClose}>Ləğv et</Button><Button type="submit" form="party-form" disabled={busy}>Saxla</Button></>}
    >
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      <form id="party-form" onSubmit={submit} className="space-y-4">
        <Field label="Ad" error={errors.name}>
          <Input required maxLength={150} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </Field>
        <Field label="Telefon" error={errors.phone}>
          <PhoneInput value={form.phone} onChange={(phone) => setForm({ ...form, phone })} />
        </Field>
        <Field label="Qeyd">
          <Input maxLength={1000} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
        </Field>
        {tab === "customers" && (
          <Field label="Daimi endirim (%)" error={errors.discountPercent} hint="Kassada bu müştəri seçiləndə çekə avtomatik tətbiq olunur">
            <Input inputMode="decimal" value={discountPct} onChange={(e) => setDiscountPct(e.target.value)} placeholder="0" />
          </Field>
        )}
        {tab === "customers" && (
          <Field label="Doğum günü" hint="Ad günündə bildiriş gəlir və WhatsApp-da təbrik etmək olur">
            <Input type="date" value={birthday} onChange={(e) => setBirthday(e.target.value)} />
          </Field>
        )}
        {tab === "customers" && (
          <Field label="VÖEN (şirkətdirsə)" hint="Topdan satışın qaimə-fakturasında alıcı kimi çıxır">
            <Input maxLength={20} value={taxId} onChange={(e) => setTaxId(e.target.value)} placeholder="Boş qala bilər" />
          </Field>
        )}
        {tab === "customers" && (
          <Field label="Borc limiti (₼)" error={errors.creditLimit} hint="Müştəri bundan çox borc ala bilməz — kassada nisyə satış dayandırılır (yalnız sahib icazə verə bilər). Boş = limitsiz">
            <Input inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value)} placeholder="Limitsiz" />
          </Field>
        )}
      </form>
    </Modal>
  );
}
