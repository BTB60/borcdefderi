"use client";

import { FormEvent, useEffect, useState } from "react";
import { Alert, Button, Card, Field, Input, Modal, Select, Spinner } from "@/components/ui";
import { API_URL, ApiError, api } from "@/lib/api";
import { formatMoney } from "@/lib/format";

export type Tier = { name: string; min: number | string; percent: number | string };
export type Rules = {
  expiryMonths: number; birthdayAmount: number | string; maxPayPercent: number; weekdays: string | null; tiers: Tier[];
  referralAmount: number | string; stampProductId: string | null; stampProductName: string | null; stampGoal: number;
  signupEnabled: boolean; signupCode: string | null; signupPercent: number | string | null;
};
export type Stats = {
  cards: number; activeCards: number; active30: number; returning90: number; owed: number;
  earnedMonth: number; usedMonth: number; giftsMonth: number; expiredMonth: number;
  top: { cardId: string; name: string; spent: number; purchases: number; balance: number }[];
};
export type CardProgram = {
  tierName: string | null; tierPercent: number | null; nextTierName: string | null; toNextTier: number | null;
  stamps: number; stampGoal: number; stampProductName: string | null; expiresOn: string | null;
};

const DAYS = ["B.e.", "Ç.a.", "Çər.", "C.a.", "Cümə", "Şən.", "Baz."];

export const signupLink = (code: string) => `${typeof window !== "undefined" ? window.location.origin : "https://hesabpro.cloud"}/kart-qeydiyyat/${code}`;

/** The owner's numbers: how many cards, who comes back, how much bonus the store owes. */
export function BonusStats() {
  const [s, setS] = useState<Stats | null>(null);
  useEffect(() => { api<Stats>("/api/bonus/stats").then(setS).catch(() => setS(null)); }, []);
  if (!s) return null;
  const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 100)}%` : "—");
  return (
    <Card className="mb-4">
      <h2 className="mb-3 font-serif text-lg font-semibold text-navy-800">Bonus proqramının nəticəsi</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Num label="Kartlar" value={String(s.cards)} hint={`${s.activeCards} aktiv`} />
        <Num label="Son 30 gündə alış edən" value={String(s.active30)} hint={`kartların ${pct(s.active30, s.activeCards)}-i`} />
        <Num label="Qayıdan müştəri (90 gün)" value={String(s.returning90)} hint="ən azı 2 dəfə alış edib" />
        <Num label="Müştərilərə bonus borcu" value={formatMoney(s.owed)} hint="kartlardakı ümumi bonus" />
      </div>
      <p className="mt-3 text-xs text-slate-500">
        Bu ay: yığılıb {formatMoney(s.earnedMonth)} · xərclənib {formatMoney(s.usedMonth)} · hədiyyə {formatMoney(s.giftsMonth)} · yanıb {formatMoney(s.expiredMonth)}
      </p>
      {s.top.length > 0 && (
        <div className="mt-3">
          <p className="mb-1 text-sm font-semibold text-navy-800">Ən yaxşı müştərilər (90 gün)</p>
          <ul className="divide-y divide-slate-100 text-sm">
            {s.top.map((t) => (
              <li key={t.cardId} className="flex justify-between py-1.5">
                <span className="text-navy-800">{t.name}</span>
                <span className="tabular-nums text-slate-600">{formatMoney(t.spent)} · {t.purchases} alış · bonus {formatMoney(t.balance)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

function Num({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-xl bg-slate-50 p-3">
      <p className="text-xs text-slate-500">{label}</p>
      <p className="font-serif text-2xl font-semibold tabular-nums text-navy-800">{value}</p>
      <p className="text-xs text-slate-400">{hint}</p>
    </div>
  );
}

/** Tier, stamps and when the bonus burns, on a card's page. */
export function ProgramChips({ p }: { p: CardProgram | null }) {
  if (!p) return null;
  const chips: string[] = [];
  if (p.tierName) chips.push(`Səviyyə: ${p.tierName} · ${Number(p.tierPercent)}%`);
  if (p.nextTierName && p.toNextTier != null) chips.push(`${p.nextTierName} üçün daha ${formatMoney(p.toNextTier)}`);
  if (p.stampGoal > 0) chips.push(`Möhür: ${p.stamps}/${p.stampGoal}${p.stampProductName ? ` · ${p.stampProductName}` : ""}`);
  if (p.expiresOn) chips.push(`Bonus yanır: ${p.expiresOn.split("-").reverse().join(".")}`);
  if (chips.length === 0) return null;
  return <div className="mb-3 flex flex-wrap gap-1.5">{chips.map((c) => <span key={c} className="rounded-full bg-gold-500/15 px-2.5 py-1 text-xs font-medium text-navy-800">{c}</span>)}</div>;
}

/** "Bonus qaydaları": the owner sets every rule in one place; the QR for customers' own sign-up is here too. */
export function BonusRulesModal({ onClose, onSaved }: { onClose: () => void; onSaved: (m: string) => void }) {
  const [r, setR] = useState<Rules | null>(null);
  const [products, setProducts] = useState<{ id: string; name: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<Rules>("/api/bonus/rules").then((x) => setR({ ...x, tiers: x.tiers ?? [] })).catch((e) => setError(e instanceof ApiError ? e.message : "Yüklənmədi"));
    api<{ id: string; name: string }[]>("/api/products?active=true").then((l) => setProducts(l.slice(0, 1000))).catch(() => undefined);
  }, []);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!r) return;
    setBusy(true);
    setError(null);
    try {
      const saved = await api<Rules>("/api/bonus/rules", { method: "PUT", json: {
        ...r, birthdayAmount: Number(String(r.birthdayAmount).replace(",", ".")) || 0, referralAmount: Number(String(r.referralAmount).replace(",", ".")) || 0,
        signupPercent: r.signupPercent === null || r.signupPercent === "" ? null : Number(String(r.signupPercent).replace(",", ".")),
        tiers: r.tiers.filter((t) => String(t.name).trim()).map((t) => ({ name: String(t.name).trim(), min: Number(String(t.min).replace(",", ".")) || 0, percent: Number(String(t.percent).replace(",", ".")) || 0 })),
        stampProductId: r.stampGoal > 0 ? r.stampProductId : null,
      } });
      setR({ ...saved, tiers: saved.tiers ?? [] });
      onSaved("Bonus qaydaları yadda saxlanıldı");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Saxlanmadı");
    } finally {
      setBusy(false);
    }
  }

  const set = <K extends keyof Rules>(k: K, v: Rules[K]) => setR((x) => (x ? { ...x, [k]: v } : x));
  const days = (r?.weekdays ?? "1111111").split("");

  return (
    <Modal open size="xl" title="Bonus qaydaları" onClose={onClose}
      footer={<><Button variant="ghost" onClick={onClose}>Bağla</Button><Button type="submit" form="bonus-rules" disabled={busy || !r}>Yadda saxla</Button></>}>
      {error && <div className="mb-3"><Alert>{error}</Alert></div>}
      {!r ? <Spinner /> : (
        <form id="bonus-rules" onSubmit={save} className="space-y-6">
          <Section title="📱 Müştəri özü qeydiyyatdan keçsin (QR)" text="Kassada QR asın: müştəri skan edib ad və telefonunu yazır, kart dərhal yaranır (kart balansınızdan 1 kart çıxılır).">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-gold-500" checked={r.signupEnabled} onChange={(e) => set("signupEnabled", e.target.checked)} /> QR ilə qeydiyyat açıqdır</label>
            {r.signupEnabled && (
              <Field label="Yeni kartın faizi (%)" hint="Boş qalsa: mağazanın ümumi bonus faizi">
                <Input inputMode="decimal" value={r.signupPercent ?? ""} onChange={(e) => set("signupPercent", e.target.value)} className="w-32" />
              </Field>
            )}
            {r.signupEnabled && r.signupCode && <SignupQr code={r.signupCode} />}
            {r.signupEnabled && !r.signupCode && <p className="text-xs text-slate-500">Yadda saxlayandan sonra QR burada görünəcək.</p>}
          </Section>

          <Section title="🎂 Ad günü hədiyyəsi" text="Müştərinin ad günündə kartına avtomatik bonus düşür (ildə bir dəfə). Avtomatik SMS açıqdırsa, təbrik SMS-i də gedir.">
            <Field label="Hədiyyə bonus (₼), 0 = yoxdur"><Input inputMode="decimal" value={r.birthdayAmount} onChange={(e) => set("birthdayAmount", e.target.value)} className="w-32" /></Field>
          </Section>

          <Section title="⏳ Bonusun vaxtı" text="Müştəri bu qədər ay alış etməsə, bonusu yanır. 7 gün əvvəl SMS ilə xəbərdarlıq gedir — müştəri mağazaya qayıdır.">
            <Field label="Neçə aydan sonra yansın"><Select value={String(r.expiryMonths)} onChange={(e) => set("expiryMonths", Number(e.target.value))} className="w-48">
              <option value="0">Yanmasın</option>{[1, 2, 3, 6, 9, 12, 18, 24].map((m) => <option key={m} value={m}>{m} ay</option>)}
            </Select></Field>
          </Section>

          <Section title="🏅 Səviyyələr" text="Müştəri nə qədər çox alırsa, faizi o qədər artır. Ümumi alış məbləğinə görə avtomatik keçir (kartın öz faizi daha yüksəkdirsə, o qalır).">
            {r.tiers.map((t, i) => (
              <div key={i} className="grid grid-cols-[1fr_8rem_6rem_auto] items-end gap-2">
                <Field label={i === 0 ? "Ad" : ""}><Input value={t.name} onChange={(e) => set("tiers", r.tiers.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} placeholder="Gümüş" /></Field>
                <Field label={i === 0 ? "Alış (₼)-dan" : ""}><Input inputMode="decimal" value={t.min} onChange={(e) => set("tiers", r.tiers.map((x, j) => (j === i ? { ...x, min: e.target.value } : x)))} /></Field>
                <Field label={i === 0 ? "Faiz %" : ""}><Input inputMode="decimal" value={t.percent} onChange={(e) => set("tiers", r.tiers.map((x, j) => (j === i ? { ...x, percent: e.target.value } : x)))} /></Field>
                <Button type="button" variant="ghost" aria-label="Səviyyəni sil" onClick={() => set("tiers", r.tiers.filter((_, j) => j !== i))}>✕</Button>
              </div>
            ))}
            {r.tiers.length < 6 && <Button type="button" variant="outline" onClick={() => set("tiers", [...r.tiers, { name: "", min: "", percent: "" }])}>+ Səviyyə əlavə et</Button>}
          </Section>

          <Section title="☕ Möhür kartı" text="Bir məhsul seçin: müştəri hər N ədəd alanda 1 ədədin qiyməti bonus kimi kartına düşür (“9 qəhvə al, 10-cu hədiyyə”).">
            <div className="grid gap-3 sm:grid-cols-[1fr_10rem]">
              <Field label="Məhsul"><Select value={r.stampProductId ?? ""} onChange={(e) => set("stampProductId", e.target.value || null)}>
                <option value="">— seçin —</option>{products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </Select></Field>
              <Field label="Neçə ədəddən bir (0 = yox)"><Input type="number" min={0} max={100} value={r.stampGoal} onChange={(e) => set("stampGoal", Number(e.target.value) || 0)} /></Field>
            </div>
          </Section>

          <Section title="📅 Kampaniya günləri" text="Seçdiyiniz günlərdə bonus neçə qat yığılsın (məs. bazar günü x2).">
            <div className="flex flex-wrap gap-2">
              {DAYS.map((d, i) => (
                <label key={d} className="flex flex-col items-center gap-1 text-xs">
                  <span className="text-slate-600">{d}</span>
                  <Select value={days[i]} className="w-16 px-2" onChange={(e) => { const n = [...days]; n[i] = e.target.value; set("weekdays", n.join("")); }}>
                    {[1, 2, 3, 4, 5].map((m) => <option key={m} value={m}>x{m}</option>)}
                  </Select>
                </label>
              ))}
            </div>
          </Section>

          <Section title="🤝 Dostunu dəvət et" text="Müştəri öz linkini paylaşır (HesabPro Kart tətbiqində); dəvət olunan ilk alışını edəndə hər ikisinə bonus düşür. QR qeydiyyatı açıq olmalıdır.">
            <Field label="Hər birinə bonus (₼), 0 = yoxdur"><Input inputMode="decimal" value={r.referralAmount} onChange={(e) => set("referralAmount", e.target.value)} className="w-32" /></Field>
          </Section>

          <Section title="🧾 Bonusla ödəniş limiti" text="Çekin ən çox neçə faizi bonusla ödənə bilər.">
            <Field label="Limit (%)"><Input type="number" min={1} max={100} value={r.maxPayPercent} onChange={(e) => set("maxPayPercent", Math.min(100, Math.max(1, Number(e.target.value) || 100)))} className="w-32" /></Field>
          </Section>
        </form>
      )}
    </Modal>
  );
}

function Section({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2 border-b border-slate-100 pb-5 last:border-0">
      <h3 className="font-semibold text-navy-800">{title}</h3>
      <p className="text-xs text-slate-500">{text}</p>
      {children}
    </section>
  );
}

/** The sign-up QR with its link, to show on screen or print and hang at the till. */
function SignupQr({ code }: { code: string }) {
  const link = signupLink(code);
  const qr = `${API_URL}/api/public/qr.svg?text=${encodeURIComponent(link)}&color=%230f1b3d`;
  function print() {
    const w = window.open("", "_blank");
    if (!w) return;
    w.document.write(`<html><head><title>Bonus kart QR</title></head><body style="font-family:sans-serif;text-align:center;padding:40px">
      <h1 style="color:#0f1b3d">Bonus kartı al — pulsuz</h1><p style="font-size:20px">Telefonla skan edin, adınızı yazın, kart dərhal hazırdır.</p>
      <img src="${qr}" style="width:360px;height:360px"/><p style="font-size:14px;color:#555">${link}</p></body></html>`);
    w.document.close();
    setTimeout(() => w.print(), 600);
  }
  return (
    <div className="flex flex-wrap items-center gap-4 rounded-xl bg-slate-50 p-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={qr} alt="QR" className="h-32 w-32 rounded-lg bg-white p-1 ring-1 ring-slate-200" />
      <div className="min-w-0 space-y-2">
        <code className="block truncate text-xs text-navy-800">{link}</code>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => void navigator.clipboard.writeText(link)}>Linki kopyala</Button>
          <Button variant="gold" onClick={print}>QR-ı çap et</Button>
        </div>
      </div>
    </div>
  );
}
