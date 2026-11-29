"use client";

/** The app's Panel (dashboard_screen.dart + finance_cards.dart + the pocket card), for the website on phones. */
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { PocketEntryModal, type PocketDay } from "@/components/pocket/Pocket";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { setMobileTitle } from "@/lib/mobileTitle";
import type { Dashboard } from "@/lib/types";
import { AppCard, AppEmpty, C, ListTile, MI, SectionTitle, StatTile, appDateTime, appMoney } from "./AppUI";

const METHOD: Record<string, string> = { CASH: "Nağd", CARD: "Kart", TRANSFER: "Köçürmə", OTHER: "Digər" };

type Fig = { count: number; sum: number };
type Overview = Record<"customerDebts" | "companyReceivables" | "companyPayables" | "todayDebts" | "activeDebts" | "overdueDebts" | "closedDebts" | "paymentsIn" | "paymentsOut", Fig>;

const list = (kind: string) => `/dashboard/siyahi/${kind}`;

function QuickActions() {
  const { can } = useAuth();
  const items = [
    can("REPORTS") && { label: "Hesabat", icon: "insights", href: "/maliyye" },
    can("SALES") && { label: "Satış", icon: "point_of_sale", fill: true, href: "/satis" },
    (can("INVENTORY") || can("SALES")) && { label: "Anbar", icon: "inventory_2", href: "/anbar" },
    can("CASH") && { label: "Kassa", icon: "account_balance_wallet", href: "/kassa" },
    can("EXPENSES") && { label: "Xərclər", icon: "receipt_long", href: "/xercler" },
  ].filter((x): x is { label: string; icon: string; fill?: boolean; href: string } => !!x);
  if (!items.length) return null;
  return (
    <div className="mb-4 flex gap-2">
      {items.map((i) => (
        <Link key={i.href} href={i.href} className="flex min-w-0 flex-1 flex-col items-center rounded-2xl border border-[#EEEEEE] bg-white py-3.5 active:bg-black/5">
          <MI name={i.icon} size={28} fill={i.fill} style={{ color: C.navy }} />
          <span className="mt-1.5 max-w-full truncate px-1 text-[13px] font-semibold text-[#1b1b1f]">{i.label}</span>
        </Link>
      ))}
    </div>
  );
}

function PocketCard() {
  const [day, setDay] = useState<PocketDay | null>(null);
  const [failed, setFailed] = useState(false);
  const [kind, setKind] = useState<"IN" | "OUT" | null>(null);
  const load = useCallback(() => { api<PocketDay>("/api/pocket").then(setDay).catch(() => setFailed(true)); }, []);
  useEffect(load, [load]);
  if (failed) return null;
  return (
    <div className="mb-4 overflow-hidden rounded-[22px] bg-gradient-to-br from-[#1E3A5F] to-navy-800 px-[18px] pb-3.5 pt-4 text-white">
      <Link href="/cib-pulu" className="block">
        <div className="flex items-center gap-2.5">
          <span className="flex rounded-xl bg-white/[.12] p-2"><MI name="account_balance_wallet" fill size={22} style={{ color: C.gold }} /></span>
          <span className="flex-1 text-[15px] font-bold">Cib pulu</span>
          <MI name="chevron_right" className="text-white/55" />
        </div>
        <p className="mt-3 text-xs text-white/60">Cibimdə qalan</p>
        <p className="truncate text-[28px] font-extrabold leading-tight text-gold-500">{day ? appMoney(day.closingBalance) : "…"}</p>
        {day && <p className="text-[11px] text-white/70">Bu gün: +{appMoney(day.added)} qoyuldu · −{appMoney(day.spent)} xərcləndi</p>}
      </Link>
      <div className="mt-3 flex gap-2.5">
        <button type="button" onClick={() => setKind("IN")} className="flex flex-1 items-center justify-center gap-2 rounded-full py-2.5 text-sm font-medium" style={{ background: C.green600 }}>
          <MI name="add" size={18} /> Pul qoy
        </button>
        <button type="button" onClick={() => setKind("OUT")} className="flex flex-1 items-center justify-center gap-2 rounded-full py-2.5 text-sm font-medium" style={{ background: C.red600 }}>
          <MI name="remove" size={18} /> Xərclə
        </button>
      </div>
      {kind && <PocketEntryModal kind={kind} onClose={() => setKind(null)} onSaved={() => { setKind(null); load(); }} />}
    </div>
  );
}

function BigCard({ colors, icon, label, value, hint, href, compact }: { colors: [string, string]; icon: string; label: string; value: string; hint: string; href: string; compact?: boolean }) {
  return (
    <Link href={href} className={compact ? "block rounded-[22px] p-3.5 text-white" : "block rounded-[22px] p-[18px] text-white"}
      style={{ backgroundImage: `linear-gradient(to bottom right, ${colors[0]}, ${colors[1]})` }}>
      <span className="inline-flex rounded-xl bg-white/[.24] p-2"><MI name={icon} size={compact ? 20 : 24} /></span>
      <p className={compact ? "mt-2.5 text-[13px] text-white/70" : "mt-3.5 text-[13px] text-white/70"}>{label}</p>
      <p className={compact ? "truncate text-[22px] font-extrabold leading-tight" : "truncate text-[28px] font-extrabold leading-tight"}>{value}</p>
      <p className="line-clamp-2 text-[11px] text-white/70">{hint}</p>
    </Link>
  );
}

function SmallCard({ label, value, hint, icon, color, href }: { label: string; value: string; hint: string; icon: string; color: string; href: string }) {
  return (
    <Link href={href} className="flex aspect-[1.7] flex-col justify-center rounded-2xl border border-[#EEEEEE] bg-white p-3 active:bg-black/5">
      <span className="flex items-center gap-1.5">
        <MI name={icon} size={18} style={{ color }} />
        <span className="truncate text-[11px]" style={{ color: C.grey700 }}>{label}</span>
      </span>
      <span className="mt-1 truncate text-[17px] font-extrabold" style={{ color }}>{value}</span>
      <span className="truncate text-[10px]" style={{ color: C.grey500 }}>{hint}</span>
    </Link>
  );
}

function FinanceCards() {
  const [o, setO] = useState<Overview | null>(null);
  useEffect(() => { api<Overview>("/api/dashboard/overview").then(setO).catch(() => undefined); }, []);
  if (!o) return <div className="flex justify-center p-6"><span className="h-6 w-6 animate-spin rounded-full border-2 border-navy-800 border-t-transparent" /></div>;
  return (
    <div className="space-y-3">
      <BigCard colors={["#7C3AED", "#5B21B6"]} icon="account_balance_wallet" label="Toplam borc" value={appMoney(o.activeDebts.sum)} href={list("active-debts")}
        hint={`${o.activeDebts.count} açıq borc · müştəri ${appMoney(o.customerDebts.sum)} · şirkət ${appMoney(o.companyReceivables.sum)} · borcum ${appMoney(o.companyPayables.sum)}`} />
      <div className="grid grid-cols-2 gap-3">
        <BigCard compact colors={["#14B8A6", "#0E7490"]} icon="payments" label="Ödədiyim" value={appMoney(o.paymentsOut.sum)} hint={`${o.paymentsOut.count} ödəniş`} href={list("payments-out")} />
        <BigCard compact colors={["#10B981", "#15803D"]} icon="task_alt" label="Bitmiş borc" value={`${o.closedDebts.count}`} hint={`Bağlanmış: ${appMoney(o.closedDebts.sum)}`} href={list("closed-debts")} />
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <SmallCard label="Müştəri borcu" value={appMoney(o.customerDebts.sum)} hint={`${o.customerDebts.count} müştəri`} icon="group" color={C.navy} href={list("customer-debts")} />
        <SmallCard label="Tədarükçünün bizə borcu" value={appMoney(o.companyReceivables.sum)} hint={`${o.companyReceivables.count} şirkət`} icon="business" color={C.blue700} href={list("company-receivables")} />
        <SmallCard label="Bu gün yazılan" value={appMoney(o.todayDebts.sum)} hint={`${o.todayDebts.count} əməliyyat`} icon="today" color={C.deepPurple} href={list("today-debts")} />
        <SmallCard label="Gecikmiş borclar" value={`${o.overdueDebts.count}`} hint={appMoney(o.overdueDebts.sum)} icon="warning" color={C.red700} href={list("overdue-debts")} />
        <SmallCard label="Alınan ödənişlər" value={appMoney(o.paymentsIn.sum)} hint={`${o.paymentsIn.count} ödəniş`} icon="south_west" color={C.green700} href={list("payments-in")} />
        <SmallCard label="Bizim tədarükçüyə borcumuz" value={appMoney(o.companyPayables.sum)} hint={`${o.companyPayables.count} şirkətə açıq öhdəlik`} icon="north_east" color={C.deepPurple400} href={list("company-payables")} />
      </div>
    </div>
  );
}

function MiniCard({ label, value }: { label: string; value: string }) {
  return (
    <AppCard className="m-0 flex-1 p-3.5">
      <p className="text-xs" style={{ color: C.grey600 }}>{label}</p>
      <p className="mt-1 truncate text-sm font-bold text-[#1b1b1f]">{value}</p>
    </AppCard>
  );
}

export function MobilePanel({ data }: { data: Dashboard }) {
  const { me, isOwner } = useAuth();
  const storeName = me?.storeName;
  // the app's top bar shows the store's name on the Panel
  useEffect(() => {
    setMobileTitle(storeName ?? "Panel");
    return () => setMobileTitle(null);
  }, [storeName]);
  const s = data.summary;
  return (
    <div className="pt-2">
      <QuickActions />
      {isOwner && <PocketCard />}
      <FinanceCards />
      <div className="mt-[22px]">
        <SectionTitle>Alınan ödənişlər</SectionTitle>
        <div className="grid grid-cols-2 gap-3">
          <StatTile label="Bu gün" value={appMoney(s.todayTotal)} />
          <StatTile label="Bu ay" value={appMoney(s.monthTotal)} />
        </div>
        <div className="mt-3 flex gap-3">
          <MiniCard label="Nağd (cəmi)" value={appMoney(s.cashReceived)} />
          <MiniCard label="Kart (cəmi)" value={appMoney(s.cardReceived)} />
          <MiniCard label="Köçürmə/digər" value={appMoney(s.otherReceived ?? 0)} />
        </div>
      </div>
      <div className="mt-6">
        <SectionTitle>Son əməliyyatlar</SectionTitle>
        {data.recentTransactions.length === 0 ? <AppEmpty title="Hələ ödəniş yoxdur" /> : (
          <div className="-mx-1">
            {data.recentTransactions.map((p) => (
              <AppCard key={p.id}>
                <ListTile title={p.partyName} subtitle={`${appDateTime(p.paidAt)} · ${METHOD[p.paymentMethod] ?? p.paymentMethod}`}
                  trailing={<span className="font-bold" style={{ color: C.green700 }}>{appMoney(p.amount)}</span>} />
              </AppCard>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
