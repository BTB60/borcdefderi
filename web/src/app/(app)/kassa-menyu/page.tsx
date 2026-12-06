"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatMoney, todayBaku } from "@/lib/format";
import type { SalePage } from "@/lib/types";
import { ShiftBar } from "@/components/sales/Shift";
import { PinPad } from "@/components/sales/PinPad";
import { SetPinModal } from "@/components/sales/SetPin";
import { DayEndModal } from "@/components/sales/DayEnd";
import { lockNow } from "@/components/sales/TillLock";

type Tile = { key: string; title: string; text: string; icon: ReactNode; go: () => void; off?: boolean };

const icon = (d: string) => (
  <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);

/** HesabPro Kassa (Windows): the cashier's home after the PIN — start selling, history, day end, settings. */
export default function TillHomePage() {
  const router = useRouter();
  const { me, signOut, isOwner, can } = useAuth();
  // Parametrlər only for the owner and members with TILL_SETTINGS; for the others the tile is shown switched off
  const mayConfigure = isOwner || can("TILL_SETTINGS");
  const [today, setToday] = useState<{ count: number; sum: number } | null>(null);
  const [switching, setSwitching] = useState(false);
  const [pinOpen, setPinOpen] = useState(false);
  const [dayEnd, setDayEnd] = useState(false);
  const [hasPin, setHasPin] = useState<boolean | null>(null);

  useEffect(() => {
    if (!window.hesabDesktop) { router.replace("/satis"); return; }
    api<SalePage>(`/api/sales?from=${todayBaku()}&size=1`).then((p) => setToday({ count: p.total, sum: p.sum })).catch(() => setToday(null));
    api<{ hasPin: boolean }>("/api/profile/pin").then((r) => setHasPin(r.hasPin)).catch(() => setHasPin(null));
  }, [router, me?.userId, pinOpen]);

  const open = (tab?: string) => router.push(tab ? `/satis?tab=${tab}` : "/satis");
  const tiles: Tile[] = [
    { key: "2", title: "Satışlar", text: "Çeklər, təkrar çap və qaytarma", icon: icon("M8 4h8l3 3v13H5V4h3Zm0 6h8M8 14h8M8 18h5"), go: () => open("list") },
    { key: "3", title: "Gün sonu çeki", text: "Günün yekununu çap et", icon: icon("M7 3h10v6H7V3Zm-2 6h14v8h-3v4H8v-4H5V9Zm3 8h8"), go: () => setDayEnd(true) },
    { key: "4", title: "Növbələr", text: "Növbə tarixçəsi və Z-hesabat", icon: icon("M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"), go: () => open("shifts") },
    { key: "5", title: "Parametrlər", text: mayConfigure ? "Printer, çek və kassa ayarları" : "İcazə yoxdur", off: !mayConfigure, icon: icon("M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.4-3a7.4 7.4 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14.5 2h-4L10 4.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2l.5 2.6h4l.4-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2Z"), go: () => { if (mayConfigure) open("settings"); } },
    { key: "6", title: "Kassir dəyiş", text: "Başqa kassir PIN ilə keçsin", icon: icon("M16 3h5v5M21 3l-7 7M8 21H3v-5M3 21l7-7"), go: () => setSwitching(true) },
    { key: "7", title: "Ekranı kilidlə", text: "Ara verəndə, PIN ilə açılır", icon: icon("M6 11h12v10H6V11Zm3 0V8a3 3 0 0 1 6 0v3"), go: lockNow },
  ];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (switching || pinOpen || dayEnd) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      if (document.querySelector("[role=dialog]")) return;
      if (e.key === "1" || e.key === "Enter") { e.preventDefault(); open(); return; }
      const t = tiles.find((x) => x.key === e.key);
      if (t && !t.off) { e.preventDefault(); t.go(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const first = (me?.fullName ?? "").split(" ")[0];

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex min-h-full max-w-6xl flex-col px-2 py-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-serif text-4xl font-semibold text-navy-800">Xoş gəldiniz, {first}</h1>
            <p className="mt-1 text-slate-500">Nə etmək istəyirsiniz? Rəqəm düyməsi ilə də seçə bilərsiniz.</p>
          </div>
          <div className="flex gap-3">
            <div className="rounded-2xl bg-white px-5 py-3 ring-1 ring-slate-200">
              <p className="text-xs text-slate-500">Bu gün satış</p>
              <p className="font-serif text-2xl font-semibold tabular-nums text-navy-800">{today ? today.count : "—"}</p>
            </div>
            <div className="rounded-2xl bg-white px-5 py-3 ring-1 ring-slate-200">
              <p className="text-xs text-slate-500">Bu gün məbləğ</p>
              <p className="font-serif text-2xl font-semibold tabular-nums text-navy-800">{today ? formatMoney(today.sum) : "—"}</p>
            </div>
          </div>
        </div>

        <div className="mt-5 [&>div]:mb-0"><ShiftBar /></div>

        {hasPin === false && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-800 ring-1 ring-amber-200">
            <span>Sizin kassa PIN-iniz yoxdur. PIN olmadan növbəti dəfə kassaya yalnız e-poçt və şifrə ilə girə bilərsiniz.</span>
            <button type="button" onClick={() => setPinOpen(true)} className="rounded-xl bg-amber-600 px-4 py-2 font-semibold text-white hover:bg-amber-700">PIN təyin et</button>
          </div>
        )}

        <div className="mt-5 grid flex-1 gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,2fr)]">
          <button type="button" onClick={() => open()}
            className="group relative flex min-h-[260px] flex-col justify-between overflow-hidden rounded-3xl bg-gradient-to-br from-navy-800 via-navy-800 to-navy-600 p-8 text-left text-white shadow-xl shadow-navy-900/10 transition hover:shadow-2xl focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-gold-500/60 active:scale-[0.995]">
            <span className="pointer-events-none absolute -right-20 -top-20 h-72 w-72 rounded-full bg-gold-500/15 blur-3xl" />
            <span className="relative flex h-14 w-14 items-center justify-center rounded-2xl bg-gold-500 text-navy-900">
              {icon("M3 4h2l2.4 11.2a1 1 0 0 0 1 .8h9.2a1 1 0 0 0 1-.8L20 8H6M9 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2Zm9 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z")}
            </span>
            <span className="relative">
              <span className="block font-serif text-4xl font-semibold">Satışa başla</span>
              <span className="mt-2 block text-white/65">Barkodu oxudun, çeki vurun</span>
            </span>
            <span className="relative flex items-center justify-between border-t border-white/15 pt-4 text-sm text-white/70">
              <span>Yeni satış</span>
              <span className="flex items-center gap-2"><kbd className="rounded-md bg-white/10 px-2 py-0.5 text-xs">1</kbd><kbd className="rounded-md bg-white/10 px-2 py-0.5 text-xs">Enter</kbd></span>
            </span>
          </button>

          <div className="grid grid-cols-2 gap-4 xl:grid-cols-3">
            {tiles.map((t) => (
              <button key={t.key} type="button" onClick={t.go} disabled={t.off} title={t.off ? "Parametrlər üçün mağaza sahibinin icazəsi lazımdır" : undefined}
                className="group flex disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:shadow-none disabled:hover:ring-slate-200 min-h-[122px] flex-col justify-between rounded-3xl bg-white p-5 text-left ring-1 ring-slate-200 transition hover:shadow-lg hover:ring-gold-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-500 active:scale-[0.99]">
                <span className="flex items-start justify-between">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-navy-50 text-navy-800 transition group-hover:bg-navy-800 group-hover:text-gold-400">{t.icon}</span>
                  <kbd className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-500">{t.key}</kbd>
                </span>
                <span>
                  <span className="block text-lg font-semibold text-navy-800">{t.title}</span>
                  <span className="block text-sm text-slate-500">{t.text}</span>
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 flex justify-end">
          <button type="button" onClick={signOut}
            className="flex items-center gap-2 rounded-2xl bg-white px-6 py-3 font-semibold text-rose-600 ring-1 ring-slate-200 transition hover:bg-rose-50 hover:ring-rose-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400">
            {icon("M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3")}
            Çıxış
          </button>
        </div>
      </div>

      {switching && <PinPad title="Kassir dəyiş" subtitle="Növbəti kassir PIN-ini yazsın" onDone={() => setSwitching(false)} onCancel={() => setSwitching(false)} />}
      {pinOpen && <SetPinModal onClose={() => setPinOpen(false)} />}
      {dayEnd && <DayEndModal onClose={() => setDayEnd(false)} />}
    </div>
  );
}
