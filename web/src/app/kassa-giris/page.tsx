"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { forgetTill, setTillSession, tillBinding, tillPinLogin, type TillBinding } from "@/lib/till";

// written out by hand: many Windows / Chromium builds have no Azerbaijani date names
const WEEKDAYS = ["Bazar", "Bazar ertəsi", "Çərşənbə axşamı", "Çərşənbə", "Cümə axşamı", "Cümə", "Şənbə"];
const MONTHS = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avqust", "sentyabr", "oktyabr", "noyabr", "dekabr"];
const MAX = 6;

/** HesabPro Kassa (Windows): every start of the app opens here; a cashier comes in with their 4–6 digit PIN. */
export default function TillPinPage() {
  const router = useRouter();
  const { signIn, refresh } = useAuth();
  const [bind, setBind] = useState<TillBinding | null>(null);
  const [version, setVersion] = useState<string | null>(null);
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState<Date | null>(null);
  const [online, setOnline] = useState(true);

  useEffect(() => {
    const b = window.hesabDesktop ? tillBinding() : null;
    if (!b) { router.replace("/login"); return; }
    setBind(b);
    setVersion(window.hesabDesktop?.version ?? null);
    setNow(new Date());
    setOnline(navigator.onLine);
    const t = setInterval(() => setNow(new Date()), 1000);
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => { clearInterval(t); window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, [router]);

  const submit = useCallback(async (value: string) => {
    if (value.length < 4 || busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await tillPinLogin(value);
      if (r === "offline") await refresh();
      else signIn(r);
      setTillSession(true);
      router.replace("/kassa-menyu");
    } catch (e) {
      setPin("");
      setError(e instanceof ApiError || e instanceof Error ? e.message : "Alınmadı");
      setBusy(false);
    }
  }, [busy, refresh, signIn, router]);

  const press = useCallback((k: string) => {
    if (busy) return;
    setError(null);
    if (k === "back") setPin((p) => p.slice(0, -1));
    else if (k === "clear") setPin("");
    else setPin((p) => (p.length < MAX ? p + k : p));
  }, [busy]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) { e.preventDefault(); press(e.key); }
      else if (e.key === "Backspace") { e.preventDefault(); press("back"); }
      else if (e.key === "Escape") { e.preventDefault(); press("clear"); }
      else if (e.key === "Enter") { e.preventDefault(); void submit(pin); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [press, submit, pin]);

  function unbind() {
    if (!window.confirm("Bu kompüter mağazadan ayrılsın? Yenidən qoşmaq üçün mağaza sahibi e-poçt və şifrə ilə daxil olmalıdır.")) return;
    forgetTill();
    router.replace("/login");
  }

  if (!bind) return <div className="min-h-screen bg-navy-900" />;

  const time = now ? `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}` : "";
  const date = now ? `${WEEKDAYS[now.getDay()]}, ${now.getDate()} ${MONTHS[now.getMonth()]} ${now.getFullYear()}` : "";
  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "clear", "0", "back"];

  return (
    <div className="grid h-screen overflow-hidden bg-[#EEF1F7] lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      {/* brand side: store, clock, connection */}
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-navy-900 via-navy-800 to-navy-700 p-12 text-white lg:flex">
        <div className="pointer-events-none absolute -right-32 -top-32 h-[28rem] w-[28rem] rounded-full bg-gold-500/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-40 -left-24 h-[26rem] w-[26rem] rounded-full bg-gold-500/[0.07] blur-3xl" />
        <div className="relative">
          <div className="inline-flex rounded-2xl bg-white px-4 py-2.5 shadow-lg">
            <Image src="/logo.png" alt="HesabPro" width={800} height={392} priority className="h-11 w-auto" />
          </div>
        </div>
        <div className="relative">
          <p className="text-sm font-medium text-gold-400">Kassa</p>
          <h1 className="mt-2 max-w-lg font-serif text-5xl font-semibold leading-tight">{bind.storeName}</h1>
          <p className="mt-10 font-serif text-7xl font-semibold tabular-nums leading-none tracking-wide" suppressHydrationWarning>{time}</p>
          <p className="mt-3 text-lg text-white/60">{date}</p>
        </div>
        <div className="relative flex items-center gap-4 text-sm text-white/60">
          <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1 ${online ? "bg-emerald-400/15 text-emerald-300" : "bg-rose-500/20 text-rose-200"}`}>
            <span className={`h-2 w-2 rounded-full ${online ? "bg-emerald-400" : "bg-rose-400"}`} />
            {online ? "Onlayn" : "İnternet yoxdur"}
          </span>
          {version && <span>HesabPro Kassa v{version}</span>}
        </div>
      </aside>

      {/* PIN side */}
      <main className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <div className="mb-6 flex items-center justify-between lg:hidden">
            <Image src="/logo.png" alt="HesabPro" width={800} height={392} priority className="h-10 w-auto" />
            <span className="font-serif text-2xl font-semibold tabular-nums text-navy-800">{time}</span>
          </div>
          <div className="rounded-3xl bg-white p-7 shadow-xl shadow-navy-900/5 ring-1 ring-slate-200">
            <div className="flex items-center gap-3">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-navy-800 text-gold-400">
                <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true"><path d="M6 11h12v10H6V11Zm3 0V8a3 3 0 0 1 6 0v3" /></svg>
              </span>
              <div>
                <h2 className="font-serif text-2xl font-semibold text-navy-800">Kassaya giriş</h2>
                <p className="text-sm text-slate-500">PIN kodunuzu daxil edin</p>
              </div>
            </div>

            <div className="mt-6 flex h-14 items-center justify-center gap-3 rounded-2xl bg-slate-50 ring-1 ring-slate-200" aria-live="polite" aria-label={`${pin.length} rəqəm yazılıb`}>
              {/* four places; a fifth and sixth appear only while a longer PIN is typed */}
              {Array.from({ length: Math.max(4, pin.length) }).map((_, i) => (
                <span key={i} className={`h-3.5 w-3.5 rounded-full transition-colors ${i < pin.length ? "bg-navy-800" : "bg-slate-300"}`} />
              ))}
            </div>
            <p className={`mt-2 min-h-[1.25rem] text-center text-sm font-medium ${error ? "text-rose-600" : "text-slate-400"}`} role={error ? "alert" : undefined}>
              {error ?? (busy ? "Yoxlanılır…" : "PIN-i yazıb Enter basın")}
            </p>

            <div className="mt-3 grid grid-cols-3 gap-2.5">
              {keys.map((k) => (
                <button key={k} type="button" disabled={busy} onClick={() => press(k)}
                  aria-label={k === "back" ? "Son rəqəmi sil" : k === "clear" ? "Hamısını sil" : k}
                  className={`flex h-16 items-center justify-center rounded-2xl text-2xl font-semibold transition active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-500 disabled:opacity-50 ${
                    k === "clear" || k === "back" ? "bg-slate-100 text-base text-slate-600 hover:bg-slate-200" : "bg-white text-navy-800 ring-1 ring-slate-200 hover:bg-slate-50 hover:ring-slate-300"}`}>
                  {k === "back" ? (
                    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true"><path d="M21 5H9l-6 7 6 7h12V5ZM17 9l-6 6m0-6 6 6" /></svg>
                  ) : k === "clear" ? "Sil" : k}
                </button>
              ))}
            </div>
            <button type="button" disabled={busy || pin.length < 4} onClick={() => void submit(pin)}
              className="mt-4 flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-gold-500 text-lg font-semibold text-navy-900 shadow-sm transition hover:bg-gold-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-800 disabled:opacity-40">
              {busy ? "Yoxlanılır…" : "Daxil ol"}
              <span className="text-xs font-medium opacity-60">Enter</span>
            </button>
          </div>

          <div className="mt-5 flex items-center justify-between text-sm">
            <Link href="/login" className="font-medium text-navy-800 underline decoration-gold-500 underline-offset-4 hover:text-gold-600">E-poçt və şifrə ilə</Link>
            <button type="button" onClick={unbind} className="text-slate-400 hover:text-rose-600">Kassanı ayır</button>
          </div>
          <p className="mt-4 text-center text-xs text-slate-400">PIN-iniz yoxdur? Mağaza sahibi və ya siz kassada “Kassa PIN-im” düyməsi ilə təyin edə bilərsiniz.</p>
        </div>
      </main>
    </div>
  );
}
