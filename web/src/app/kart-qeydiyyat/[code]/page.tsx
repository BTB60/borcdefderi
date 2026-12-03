"use client";

import { useParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { PhoneInput } from "@/components/PhoneInput";
import { ApiError, api } from "@/lib/api";
import { formatMoney } from "@/lib/format";

type Info = { storeName: string; percent: number; birthdayAmount: number; referralAmount: number };
type Done = { number: string; storeName: string; percent: number; appLink: string };

/**
 * Müştəri özü qeydiyyat: opened from the store's QR (no login). Name, phone and birthday → a bonus card at once.
 * "?ref=HP-000123" carries the inviting customer's card (dəvət).
 */
export default function CardSignupPage() {
  const { code } = useParams<{ code: string }>();
  const [info, setInfo] = useState<Info | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ firstName: "", lastName: "", phone: "", birthday: "" });
  const [ref, setRef] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);

  useEffect(() => {
    setRef(new URLSearchParams(window.location.search).get("ref"));
    api<Info>(`/api/public/card-signup/${encodeURIComponent(code)}`).then(setInfo)
      .catch((e) => setError(e instanceof ApiError ? e.message : "Səhifə açılmadı"));
  }, [code]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFormError(null);
    try {
      setDone(await api<Done>(`/api/public/card-signup/${encodeURIComponent(code)}`, { method: "POST", json: {
        firstName: form.firstName, lastName: form.lastName, phone: form.phone, birthday: form.birthday || null, ref,
      } }));
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Qeydiyyat alınmadı");
    } finally {
      setBusy(false);
    }
  }

  const input = "w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-gold-500 focus:outline-none focus:ring-4 focus:ring-gold-500/15";

  return (
    <main className="min-h-screen bg-gradient-to-b from-navy-800 to-navy-900 px-4 py-10">
      <div className="mx-auto max-w-md rounded-3xl bg-white p-6 shadow-2xl">
        {error ? <p className="text-center text-rose-600">{error}</p> : !info ? <p className="text-center text-slate-500">Yüklənir…</p> : done ? (
          <div className="space-y-4 text-center">
            <div className="text-5xl">🎉</div>
            <h1 className="font-serif text-2xl font-semibold text-navy-800">Kartınız hazırdır!</h1>
            <p className="text-slate-600">{done.storeName} bonus kartı</p>
            <div className="rounded-2xl bg-navy-800 p-5 text-white">
              <p className="text-xs uppercase tracking-widest text-white/60">Kart nömrəsi</p>
              <p className="font-mono text-2xl font-bold tracking-wider">{done.number}</p>
              <p className="mt-1 text-sm text-gold-400">Hər alışdan {Number(done.percent)}% bonus</p>
            </div>
            <p className="text-sm text-slate-600">Kassada kart nömrəsini və ya telefon nömrənizi deyin.</p>
            <a href={`https://${done.appLink}`} className="block rounded-xl bg-gold-500 px-4 py-3 font-semibold text-navy-900">“HesabPro Kart” tətbiqini yüklə</a>
            <p className="text-xs text-slate-400">Tətbiqdə balansınızı, endirimləri və dostunuzu dəvət linkini görəcəksiniz.</p>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <div className="text-center">
              <p className="text-sm font-semibold uppercase tracking-widest text-gold-600">Bonus kartı</p>
              <h1 className="mt-1 font-serif text-2xl font-semibold text-navy-800">{info.storeName}</h1>
              <p className="mt-2 text-slate-600">Pulsuz qeydiyyat — hər alışdan <b>{Number(info.percent)}%</b> bonus.</p>
              {Number(info.birthdayAmount) > 0 && <p className="mt-1 text-sm text-slate-500">🎂 Ad gününüzdə {formatMoney(info.birthdayAmount)} hədiyyə</p>}
              {ref && Number(info.referralAmount) > 0 && <p className="mt-1 text-sm text-emerald-700">🤝 Dostunuz sizi dəvət edib: ilk alışınızda {formatMoney(info.referralAmount)} bonus</p>}
            </div>
            {formError && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{formError}</p>}
            <label className="block text-sm font-medium text-slate-700">Ad<input required maxLength={60} className={input} value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} /></label>
            <label className="block text-sm font-medium text-slate-700">Soyad<input required maxLength={60} className={input} value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} /></label>
            <div className="text-sm font-medium text-slate-700">Telefon<PhoneInput required value={form.phone} onChange={(phone) => setForm({ ...form, phone })} /></div>
            <label className="block text-sm font-medium text-slate-700">Doğum tarixi (istəyə bağlı)<input type="date" className={input} value={form.birthday} onChange={(e) => setForm({ ...form, birthday: e.target.value })} /></label>
            <button type="submit" disabled={busy} className="w-full rounded-xl bg-navy-800 px-4 py-3 font-semibold text-white hover:bg-navy-700 disabled:opacity-60">
              {busy ? "Yaradılır…" : "Kartı al"}
            </button>
            <p className="text-center text-xs text-slate-400">HesabPro ilə · məlumatlarınız yalnız bu mağazaya görünür</p>
          </form>
        )}
      </div>
    </main>
  );
}
