"use client";

import { useEffect, useState } from "react";
import { Card, Spinner, cx } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import { TodayPanel } from "@/components/admin/TodayPanel";

export type AdminOverview = {
  stores: { total: number; active: number; expired: number; neverPaid: number; suspended: number; new7: number; new30: number; expiring: number };
  pendingRequests: number;
  monthRevenue: number;
  totalRevenue: number;
  monthlyRecurring: number;
  signups: { date: string; count: number }[];
  revenueByMonth: { month: string; amount: number }[];
  planMix: { name: string; stores: number }[];
  openTickets?: number;
  funnel?: FunnelStep[];
  funnel90?: FunnelStep[];
  moduleUsage?: { module: string; stores: number }[];
};

type FunnelStep = { key: string; label: string; count: number };

const MONTHS = ["Yan", "Fev", "Mar", "Apr", "May", "İyn", "İyl", "Avq", "Sen", "Okt", "Noy", "Dek"];

function Kpi({ label, value, hint, tone, onClick }: { label: string; value: string; hint?: string; tone: "navy" | "emerald" | "rose" | "amber" | "gold" | "sky"; onClick?: () => void }) {
  const tones = {
    navy: "from-navy-800 to-navy-600 text-white",
    emerald: "from-emerald-600 to-emerald-500 text-white",
    rose: "from-rose-600 to-rose-500 text-white",
    amber: "from-amber-500 to-amber-400 text-navy-900",
    gold: "from-gold-500 to-gold-400 text-navy-900",
    sky: "from-sky-600 to-sky-500 text-white",
  }[tone];
  const Tag = onClick ? "button" : "div";
  return (
    <Tag onClick={onClick} className={cx("rounded-2xl bg-gradient-to-br p-5 text-left shadow-card transition", tones, onClick && "hover:-translate-y-0.5 hover:shadow-lg")}>
      <p className="text-xs font-medium uppercase tracking-wider opacity-80">{label}</p>
      <p className="mt-2 font-serif text-3xl font-semibold tabular-nums">{value}</p>
      {hint && <p className="mt-1 text-xs opacity-80">{hint}</p>}
    </Tag>
  );
}

/** Bar chart. With {@code showValues} every bar carries its amount on top (bars then stop at 85% to leave room). */
function Bars({ data, format, color, showValues = false }: { data: { label: string; value: number }[]; format: (v: number) => string; color: string; showValues?: boolean }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const top = showValues ? 85 : 100;
  return (
    <div className="flex h-44 gap-1.5">
      {data.map((d, i) => {
        const h = Math.max(d.value > 0 ? 4 : 1.5, (d.value / max) * top);
        return (
        <div key={i} className="group relative flex h-full flex-1 flex-col items-center" title={`${d.label}: ${format(d.value)}`}>
          <div className="relative flex w-full flex-1 items-end">
            {showValues ? (
              <span className={cx("pointer-events-none absolute left-1/2 mb-1 -translate-x-1/2 whitespace-nowrap text-[11px] font-semibold tabular-nums", d.value > 0 ? "text-navy-800" : "text-slate-300")} style={{ bottom: `${h}%` }}>{format(d.value)}</span>
            ) : (
              <span className="pointer-events-none absolute -top-1 left-1/2 z-10 hidden -translate-x-1/2 -translate-y-full whitespace-nowrap rounded bg-navy-800 px-1.5 py-0.5 text-[10px] text-white group-hover:block">{format(d.value)}</span>
            )}
            <div className={cx("w-full rounded-t-md transition-all", color)} style={{ height: `${h}%`, opacity: d.value > 0 ? 1 : 0.25 }} />
          </div>
          <span className="mt-1 h-3 text-[10px] text-slate-400">{d.label}</span>
        </div>
        );
      })}
    </div>
  );
}

/** Platform dashboard: the numbers that matter at a glance, with links to the lists behind them. */
export function OverviewTab({ onError, go }: { onError: (m: string | null) => void; go: (tab: "stores" | "expiring" | "subscriptions" | "plans" | "support") => void }) {
  const [data, setData] = useState<AdminOverview | null>(null);
  useEffect(() => {
    api<AdminOverview>("/api/admin/overview").then(setData).catch((e) => onError(e instanceof ApiError ? e.message : "İcmal yüklənmədi"));
  }, [onError]);
  if (!data) return <Spinner />;
  const s = data.stores;
  const signups = data.signups.map((d, i) => ({ label: i % 5 === 4 ? d.date.slice(8, 10) : "", value: d.count }));
  const revenue = data.revenueByMonth.map((m) => ({ label: MONTHS[Number(m.month.slice(5, 7)) - 1], value: m.amount }));
  const mixTotal = Math.max(1, data.planMix.reduce((a, p) => a + p.stores, 0));
  const MIX_COLORS = ["bg-navy-800", "bg-gold-500", "bg-emerald-500", "bg-sky-500", "bg-rose-500", "bg-violet-500"];

  return (
    <div className="space-y-6">
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi tone="navy" label="Mağazalar" value={String(s.total)} hint={`${s.new7} yeni (7 gün) · ${s.new30} (30 gün)`} onClick={() => go("stores")} />
        <Kpi tone="emerald" label="Aktiv abunəlik" value={String(s.active)} hint={`${s.total ? Math.round((s.active / s.total) * 100) : 0}% mağaza ödəyir`} onClick={() => go("stores")} />
        <Kpi tone="gold" label="Bu ayın gəliri" value={formatMoney(data.monthRevenue)} hint={`Aylıq təkrarlanan: ~${formatMoney(data.monthlyRecurring)}`} />
        <Kpi tone={data.pendingRequests > 0 ? "amber" : "sky"} label="Gözləyən ödəniş" value={String(data.pendingRequests)} hint={data.pendingRequests > 0 ? "Təsdiq gözləyir — baxın" : "Hamısı baxılıb"} onClick={() => go("subscriptions")} />
      </section>

      {(data.openTickets ?? 0) > 0 && (
        <button onClick={() => go("support")} className="flex w-full items-center justify-between rounded-2xl bg-amber-50 px-4 py-3 text-left text-sm text-amber-800 ring-1 ring-amber-600/20 hover:bg-amber-100">
          <span>💬 <strong>{data.openTickets}</strong> dəstək müraciəti cavab gözləyir</span><span className="font-medium">Bax →</span>
        </button>
      )}

      <TodayPanel pending={data.pendingRequests} go={go} />

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Az qalıb", value: s.expiring, tone: "text-amber-600", tab: "expiring" as const, hint: "Abunəliyi bitmək üzrə" },
          { label: "Vaxtı bitib", value: s.expired, tone: "text-rose-600", tab: "expiring" as const, hint: "Yeniləməli" },
          { label: "Heç ödəməyib", value: s.neverPaid, tone: "text-slate-700", tab: "stores" as const, hint: "Qeydiyyatdan keçib, abunə yoxdur" },
          { label: "Dayandırılıb", value: s.suspended, tone: "text-slate-700", tab: "stores" as const, hint: "Admin tərəfindən" },
        ].map((k) => (
          <button key={k.label} onClick={() => go(k.tab)} className="rounded-2xl bg-white p-4 text-left shadow-card ring-1 ring-slate-200/70 transition hover:ring-gold-500">
            <p className="text-xs font-medium text-slate-500">{k.label}</p>
            <p className={cx("mt-1 font-serif text-2xl font-semibold tabular-nums", k.tone)}>{k.value}</p>
            <p className="text-xs text-slate-400">{k.hint}</p>
          </button>
        ))}
      </section>

      <section className="grid gap-6 xl:grid-cols-2">
        <Card>
          <div className="mb-4 flex items-baseline justify-between">
            <h2 className="font-serif text-lg font-semibold text-navy-800">Yeni qeydiyyatlar</h2>
            <span className="text-xs text-slate-400">son 30 gün · {data.signups.reduce((a, d) => a + d.count, 0)} mağaza</span>
          </div>
          <Bars data={signups} format={(v) => `${v} mağaza`} color="bg-navy-700" />
        </Card>
        <Card>
          <div className="mb-4 flex items-baseline justify-between">
            <h2 className="font-serif text-lg font-semibold text-navy-800">Gəlir</h2>
            <span className="text-xs text-slate-400">son 6 ay · cəmi {formatMoney(data.totalRevenue)}</span>
          </div>
          <Bars data={revenue} format={formatMoney} color="bg-gold-500" showValues />
        </Card>
      </section>

      <section className="grid gap-6 xl:grid-cols-2">
        {data.funnel && <FunnelCard all={data.funnel} recent={data.funnel90 ?? data.funnel} />}
        {data.moduleUsage && <ModuleUsageCard usage={data.moduleUsage} active={s.active} />}
      </section>

      <Card>
        <div className="mb-4 flex items-baseline justify-between">
          <h2 className="font-serif text-lg font-semibold text-navy-800">Aktiv mağazalar paketlər üzrə</h2>
          <button onClick={() => go("plans")} className="text-xs font-medium text-gold-600 hover:underline">Paketləri idarə et →</button>
        </div>
        {data.planMix.length === 0 ? <p className="text-sm text-slate-500">Hələ aktiv abunəlik yoxdur.</p> : (
          <>
            <div className="flex h-4 overflow-hidden rounded-full bg-slate-100">
              {data.planMix.map((p, i) => <div key={p.name} className={MIX_COLORS[i % MIX_COLORS.length]} style={{ width: `${(p.stores / mixTotal) * 100}%` }} title={`${p.name}: ${p.stores}`} />)}
            </div>
            <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm">
              {data.planMix.map((p, i) => (
                <li key={p.name} className="flex items-center gap-2">
                  <span className={cx("h-3 w-3 rounded-full", MIX_COLORS[i % MIX_COLORS.length])} />
                  <span className="text-navy-800">{p.name}</span>
                  <span className="tabular-nums text-slate-500">{p.stores} · {Math.round((p.stores / mixTotal) * 100)}%</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>
    </div>
  );
}

/** Qeydiyyatdan ödənişə: how many stores reach each step, and how many of the previous step went on. */
function FunnelCard({ all, recent }: { all: FunnelStep[]; recent: FunnelStep[] }) {
  const [only90, setOnly90] = useState(false);
  const steps = only90 ? recent : all;
  const top = Math.max(1, steps[0]?.count ?? 0);
  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-serif text-lg font-semibold text-navy-800">Qeydiyyatdan ödənişə</h2>
        <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs">
          {[false, true].map((v) => (
            <button key={String(v)} onClick={() => setOnly90(v)} className={cx("rounded-md px-2.5 py-1", only90 === v ? "bg-white font-medium text-navy-800 shadow" : "text-slate-500")}>
              {v ? "Son 90 gün" : "Hamısı"}
            </button>
          ))}
        </div>
      </div>
      <ul className="space-y-3">
        {steps.map((st, i) => {
          const prev = i === 0 ? null : steps[i - 1].count;
          return (
            <li key={st.key}>
              <div className="mb-1 flex items-baseline justify-between text-sm">
                <span className="text-navy-800">{st.label}</span>
                <span className="tabular-nums text-slate-600">
                  <strong>{st.count}</strong> · {Math.round((st.count / top) * 100)}%
                  {prev != null && <span className="ml-2 text-xs text-slate-400">(əvvəlkinin {prev ? Math.round((st.count / prev) * 100) : 0}%-i)</span>}
                </span>
              </div>
              <div className="h-3 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-gradient-to-r from-navy-700 to-gold-500" style={{ width: `${(st.count / top) * 100}%` }} />
              </div>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-xs text-slate-400">Filiallar sayılmır. Pulsuz sınaq “pullu paket” sayılmır.</p>
    </Card>
  );
}

/** Which sections are really used: stores that did something there in the last 30 days. */
function ModuleUsageCard({ usage, active }: { usage: { module: string; stores: number }[]; active: number }) {
  const max = Math.max(1, ...usage.map((u) => u.stores));
  return (
    <Card>
      <div className="mb-4 flex items-baseline justify-between">
        <h2 className="font-serif text-lg font-semibold text-navy-800">Modulların istifadəsi</h2>
        <span className="text-xs text-slate-400">son 30 gün · {active} aktiv abunəlik</span>
      </div>
      <ul className="space-y-1.5">
        {usage.map((u) => (
          <li key={u.module} className="grid grid-cols-[9.5rem_1fr_4.5rem] items-center gap-2 text-sm">
            <span className="truncate text-navy-800">{u.module}</span>
            <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
              <div className={cx("h-full rounded-full", u.stores > 0 ? "bg-emerald-500" : "bg-slate-200")} style={{ width: `${(u.stores / max) * 100}%` }} />
            </div>
            <span className="text-right tabular-nums text-slate-600">{u.stores} {active > 0 && <span className="text-xs text-slate-400">{Math.round((u.stores / active) * 100)}%</span>}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
