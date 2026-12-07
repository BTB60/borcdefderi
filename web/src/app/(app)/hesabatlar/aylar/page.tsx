"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Alert, Card, EmptyState, PageHeader, Spinner, StatCard, Table, Td, Th } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatMoney, todayBaku } from "@/lib/format";
import type { MonthPoint } from "@/lib/types";

const MONTHS = ["Yan", "Fev", "Mar", "Apr", "May", "İyn", "İyl", "Avq", "Sen", "Okt", "Noy", "Dek"];
/** Categorical slots 1 and 2 (validated together for colour-blind separation and contrast on white). */
const NOW = "#257de0";
const BEFORE = "#f47230";

const label = (ym: string) => `${MONTHS[Number(ym.slice(5)) - 1]} ${ym.slice(2, 4)}`;

function change(now: number, before: number): { text: string; up: boolean | null } {
  if (before === 0) return { text: now === 0 ? "—" : "yeni", up: now === 0 ? null : true };
  const pct = Math.round(((now - before) / Math.abs(before)) * 100);
  return { text: `${pct >= 0 ? "+" : "−"}${Math.abs(pct)}%`, up: pct === 0 ? null : pct > 0 };
}

function Change({ now, before }: { now: number; before: number }) {
  const c = change(now, before);
  return <span className={c.up === null ? "text-slate-400" : c.up ? "text-emerald-700" : "text-rose-600"}>{c.up === null ? "" : c.up ? "▲ " : "▼ "}{c.text}</span>;
}

/** Grouped bars: net sales of each month next to the same month a year earlier; hover shows the month's figures. */
function Chart({ months }: { months: MonthPoint[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 720, H = 240, top = 12, bottom = 26, left = 56;
  const max = Math.max(1, ...months.flatMap((m) => [m.netSales, m.previousYear.netSales]));
  const step = niceStep(max / 4);
  const yMax = Math.ceil(max / step) * step;
  const y = (v: number) => top + (H - top - bottom) * (1 - Math.max(0, v) / yMax);
  const slot = (W - left) / months.length;
  const bar = Math.min(18, (slot - 10) / 2);
  const ticks = Array.from({ length: Math.round(yMax / step) + 1 }, (_, i) => i * step);
  const h = hover !== null ? months[hover] : null;

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Aylara görə xalis satış, keçən illə müqayisə">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={left} x2={W} y1={y(t)} y2={y(t)} stroke="#e2e8f0" strokeWidth={1} />
            <text x={left - 8} y={y(t) + 4} textAnchor="end" fontSize={11} fill="#64748b">{compact(t)}</text>
          </g>
        ))}
        {months.map((m, i) => {
          const x0 = left + i * slot + (slot - bar * 2 - 2) / 2;
          return (
            <g key={m.month} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect x={left + i * slot} y={top} width={slot} height={H - top - bottom} fill={hover === i ? "#f1f5f9" : "transparent"} />
              <Bar x={x0} w={bar} y={y(m.previousYear.netSales)} base={y(0)} fill={BEFORE} />
              <Bar x={x0 + bar + 2} w={bar} y={y(m.netSales)} base={y(0)} fill={NOW} />
              <text x={left + i * slot + slot / 2} y={H - 8} textAnchor="middle" fontSize={11} fill="#64748b">{label(m.month)}</text>
            </g>
          );
        })}
        <line x1={left} x2={W} y1={y(0)} y2={y(0)} stroke="#94a3b8" strokeWidth={1} />
      </svg>
      {h && hover !== null && (
        <div className="pointer-events-none absolute top-0 z-10 w-56 rounded-xl border border-slate-200 bg-white p-3 text-xs shadow-lg"
          style={{ left: `min(calc(${((left + (hover + 0.5) * slot) / W) * 100}% + 8px), calc(100% - 14rem))` }}>
          <p className="mb-1.5 font-semibold text-navy-800">{label(h.month)}</p>
          <p className="flex justify-between"><span><i className="mr-1.5 inline-block h-2 w-2 rounded-sm" style={{ background: NOW }} />Xalis satış</span><span className="tabular-nums">{formatMoney(h.netSales)}</span></p>
          <p className="flex justify-between"><span><i className="mr-1.5 inline-block h-2 w-2 rounded-sm" style={{ background: BEFORE }} />{label(h.previousYear.month)}</span><span className="tabular-nums">{formatMoney(h.previousYear.netSales)}</span></p>
          <p className="mt-1 flex justify-between text-slate-500"><span>Dəyişmə</span><Change now={h.netSales} before={h.previousYear.netSales} /></p>
          <p className="flex justify-between text-slate-500"><span>Satış sayı</span><span className="tabular-nums">{h.saleCount}</span></p>
          <p className="flex justify-between text-slate-500"><span>Mənfəət</span><span className="tabular-nums">{formatMoney(h.grossProfit)}</span></p>
        </div>
      )}
      <div className="mt-2 flex gap-4 text-xs text-slate-600">
        <span><i className="mr-1.5 inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ background: NOW }} />Bu dövr</span>
        <span><i className="mr-1.5 inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ background: BEFORE }} />Keçən il, eyni ay</span>
      </div>
    </div>
  );
}

/** A bar with 4px rounded top corners, square at the baseline. */
function Bar({ x, w, y, base, fill }: { x: number; w: number; y: number; base: number; fill: string }) {
  const hgt = base - y;
  if (hgt <= 0.5) return null;
  const r = Math.min(4, w / 2, hgt);
  return <path d={`M${x},${base} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${base} Z`} fill={fill} />;
}

function niceStep(raw: number) {
  const p = Math.pow(10, Math.floor(Math.log10(Math.max(raw, 1))));
  const n = raw / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

function compact(v: number) {
  if (v >= 1_000_000) return `${+(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `${+(v / 1_000).toFixed(1)}K`;
  return String(v);
}

/** Aylara görə satış statistikası: per month sales count, returns, net sales, cost, profit and average check, with last year. */
export default function MonthlySalesPage() {
  const { isOwner, can } = useAuth();
  const allowed = isOwner || can("REPORTS");
  const thisYear = Number(todayBaku().slice(0, 4));
  const [year, setYear] = useState<number | null>(null);
  const [months, setMonths] = useState<MonthPoint[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!allowed) return;
    setMonths(null);
    setError(null);
    api<MonthPoint[]>(year === null ? "/api/finance/monthly?months=12" : `/api/finance/monthly?year=${year}`)
      .then(setMonths)
      .catch((e) => { setError(e instanceof ApiError ? e.message : "Yüklənmədi"); setMonths([]); });
  }, [year, allowed]);

  if (!allowed) return <Card><EmptyState title="Bu bölmə üçün “Hesabatlar” icazəsi lazımdır" /></Card>;

  const sum = (f: (m: MonthPoint) => number) => (months ?? []).reduce((a, m) => a + f(m), 0);
  const t = {
    count: sum((m) => m.saleCount), sales: sum((m) => m.sales), returns: sum((m) => m.returns), net: sum((m) => m.netSales),
    cost: sum((m) => m.costOfGoods), profit: sum((m) => m.grossProfit),
    pCount: sum((m) => m.previousYear.saleCount), pNet: sum((m) => m.previousYear.netSales), pProfit: sum((m) => m.previousYear.grossProfit),
  };
  const avg = t.count ? t.net / t.count : 0;
  const pAvg = t.pCount ? t.pNet / t.pCount : 0;
  const empty = months !== null && months.every((m) => m.saleCount === 0 && m.sales === 0 && m.returns === 0 && m.previousYear.sales === 0);

  return (
    <>
      <PageHeader title="Aylara görə satış" subtitle="Hər ay: satış sayı, qaytarmalar, xalis satış, maya dəyəri, mənfəət və orta çek — keçən ilin eyni ayı ilə müqayisə"
        actions={<Link href="/hesabatlar" className="inline-flex items-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-navy-800 hover:border-gold-500 hover:text-gold-600">← Hesabatlar</Link>} />
      <div className="mb-5 flex flex-wrap gap-2">
        {[null, ...Array.from({ length: 5 }, (_, i) => thisYear - i)].map((y) => (
          <button key={y ?? "last"} type="button" onClick={() => setYear(y)}
            className={`rounded-full px-3 py-1.5 text-xs font-medium ${year === y ? "bg-navy-800 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}>
            {y === null ? "Son 12 ay" : y}
          </button>
        ))}
      </div>
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      {!months ? <Spinner /> : months.length === 0 ? null : (
        <>
          <section className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Xalis satış" value={formatMoney(t.net)} tone="emerald" hint={`keçən il ${formatMoney(t.pNet)} · ${change(t.net, t.pNet).text}`} />
            <StatCard label="Mənfəət" value={formatMoney(t.profit)} tone={t.profit >= 0 ? "navy" : "rose"}
              hint={`satış − maya dəyəri${t.net ? ` · marja ${Math.round((t.profit / t.net) * 100)}%` : ""} · keçən il ${formatMoney(t.pProfit)}`} />
            <StatCard label="Satış sayı" value={String(t.count)} tone="sky" hint={`keçən il ${t.pCount} · qaytarma ${formatMoney(t.returns)}`} />
            <StatCard label="Orta çek" value={formatMoney(avg)} tone="gold" hint={`keçən il ${formatMoney(pAvg)}`} />
          </section>
          <Card className="mb-6">
            <h2 className="mb-3 font-serif text-lg font-semibold text-navy-800">Xalis satış: bu il və keçən il</h2>
            {empty ? <EmptyState title="Bu dövrdə satış yoxdur" /> : <Chart months={months} />}
          </Card>
          <Card>
            <h2 className="mb-1 font-serif text-lg font-semibold text-navy-800">Aylar üzrə cədvəl</h2>
            <p className="mb-4 text-xs text-slate-500">Qaytarma baş verdiyi ayda çıxılır; ləğv edilmiş satış sayıya daxil deyil. Orta çek = xalis satış ÷ satış sayı. Mənfəət = xalis satış − maya dəyəri (xərclər “Gəlir və mənfəət”dədir).</p>
            <Table>
              <thead className="bg-slate-50/70"><tr>
                <Th>Ay</Th><Th className="text-right">Satış sayı</Th><Th className="text-right">Satış</Th><Th className="text-right">Qaytarma</Th>
                <Th className="text-right">Xalis satış</Th><Th className="text-right">Maya dəyəri</Th><Th className="text-right">Mənfəət</Th>
                <Th className="text-right">Orta çek</Th><Th className="text-right">Keçən il</Th><Th className="text-right">Dəyişmə</Th>
              </tr></thead>
              <tbody className="divide-y divide-slate-100">
                {months.map((m) => (
                  <tr key={m.month}>
                    <Td className="font-medium text-navy-800">{label(m.month)}</Td>
                    <Td className="text-right tabular-nums">{m.saleCount}</Td>
                    <Td className="text-right tabular-nums">{formatMoney(m.sales)}</Td>
                    <Td className="text-right tabular-nums text-slate-500">{m.returns ? `−${formatMoney(m.returns)}` : formatMoney(0)}</Td>
                    <Td className="text-right font-semibold tabular-nums">{formatMoney(m.netSales)}</Td>
                    <Td className="text-right tabular-nums text-slate-500">{formatMoney(m.costOfGoods)}</Td>
                    <Td className={`text-right font-semibold tabular-nums ${m.grossProfit < 0 ? "text-rose-600" : "text-emerald-700"}`}>{formatMoney(m.grossProfit)}</Td>
                    <Td className="text-right tabular-nums">{formatMoney(m.averageCheck)}</Td>
                    <Td className="text-right tabular-nums text-slate-500">{formatMoney(m.previousYear.netSales)}</Td>
                    <Td className="text-right tabular-nums"><Change now={m.netSales} before={m.previousYear.netSales} /></Td>
                  </tr>
                ))}
                <tr className="bg-slate-50/70 font-semibold text-navy-800">
                  <Td>Cəmi</Td>
                  <Td className="text-right tabular-nums">{t.count}</Td>
                  <Td className="text-right tabular-nums">{formatMoney(t.sales)}</Td>
                  <Td className="text-right tabular-nums">{t.returns ? `−${formatMoney(t.returns)}` : formatMoney(0)}</Td>
                  <Td className="text-right tabular-nums">{formatMoney(t.net)}</Td>
                  <Td className="text-right tabular-nums">{formatMoney(t.cost)}</Td>
                  <Td className="text-right tabular-nums">{formatMoney(t.profit)}</Td>
                  <Td className="text-right tabular-nums">{formatMoney(avg)}</Td>
                  <Td className="text-right tabular-nums">{formatMoney(t.pNet)}</Td>
                  <Td className="text-right tabular-nums"><Change now={t.net} before={t.pNet} /></Td>
                </tr>
              </tbody>
            </Table>
          </Card>
        </>
      )}
    </>
  );
}
