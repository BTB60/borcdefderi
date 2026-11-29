"use client";

/**
 * The mobile app's look (Flutter, Material 3, theme.dart) for the website on phones:
 * the same Material icons, white cards with a grey border and 16 px corners, navy stat tiles, choice chips.
 */
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cx } from "@/components/ui";

const PHONE = "(max-width: 1023.98px)";

/** Right now, in an effect or a handler: is this a phone-sized screen? */
export const isPhoneNow = () => typeof window !== "undefined" && window.matchMedia(PHONE).matches;

/** True on phones / small tablets (below the desktop sidebar breakpoint). */
export function useIsPhone(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(PHONE);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(PHONE).matches,
    () => false,
  );
}

/** "1.245,60 ₼" — the app's NumberFormat('#,##0.00', 'az'): dots between thousands, a comma before the qəpik. */
export function appMoney(v: number): string {
  const neg = v < 0;
  const [int, frac] = Math.abs(Math.round(v * 100) / 100).toFixed(2).split(".");
  return `${neg ? "-" : ""}${int.replace(/\B(?=(\d{3})+(?!\d))/g, ".")},${frac} ₼`;
}
const pad = (n: number) => String(n).padStart(2, "0");
/** "dd.MM.yyyy HH:mm", local time, like the app. */
export function appDateTime(iso: string): string {
  const d = new Date(iso);
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export function appDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}.${m}.${y}`;
}

/** The app's colours (Material palette shades used in the Flutter code). */
export const C = {
  navy: "#101C35", gold: "#D6AD60",
  green700: "#388E3C", green600: "#43A047", red700: "#D32F2F", red600: "#E53935", blue700: "#1976D2",
  deepPurple: "#673AB7", deepPurple400: "#7E57C2", grey700: "#616161", grey600: "#757575", grey500: "#9E9E9E",
};

/** A Material Symbols icon — the same glyphs as Flutter's Icons.* (filled = the non-"_outlined" ones). */
export function MI({ name, size = 24, fill = false, className, style }: { name: string; size?: number; fill?: boolean; className?: string; style?: React.CSSProperties }) {
  return (
    <span aria-hidden="true" className={cx("material-symbols-outlined shrink-0 select-none leading-none", className)}
      style={{ fontSize: size, width: size, height: size, fontVariationSettings: `'FILL' ${fill ? 1 : 0}, 'wght' 400, 'GRAD' 0, 'opsz' ${Math.min(48, Math.max(20, size))}`, ...style }}>
      {name}
    </span>
  );
}

/** Flutter Card (theme: white, no shadow, grey.shade200 border, radius 16, default 4 px margin). */
export function AppCard({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("m-1 overflow-hidden rounded-2xl border border-[#EEEEEE] bg-white", className)}>{children}</div>;
}

/** Flutter ListTile inside a Card: leading icon, title, grey subtitle, trailing. */
export function ListTile({ href, onClick, leading, title, subtitle, trailing, titleClass, dense }: {
  href?: string; onClick?: () => void; leading?: ReactNode; title: ReactNode; subtitle?: ReactNode; trailing?: ReactNode; titleClass?: string; dense?: boolean;
}) {
  const body = (
    <span className={cx("flex items-center gap-4 px-4 text-left", dense ? "py-2" : "py-3")}>
      {leading && <span className="flex shrink-0 items-center">{leading}</span>}
      <span className="min-w-0 flex-1">
        <span className={cx("block text-base text-[#1b1b1f]", titleClass)}>{title}</span>
        {subtitle && <span className="mt-0.5 block text-sm leading-snug text-[#45464f]">{subtitle}</span>}
      </span>
      {trailing && <span className="flex shrink-0 items-center gap-1 text-[#45464f]">{trailing}</span>}
    </span>
  );
  if (href) return <Link href={href} className="block w-full transition active:bg-black/5">{body}</Link>;
  if (onClick) return <button type="button" onClick={onClick} className="block w-full transition active:bg-black/5">{body}</button>;
  return <div>{body}</div>;
}

export const Chevron = () => <MI name="chevron_right" />;

/** common.dart StatTile: navy box, white label, gold value. */
export function StatTile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-2xl bg-navy-800 p-4">
      <p className="text-xs text-white/70">{label}</p>
      <p className="mt-1.5 truncate text-xl font-bold text-gold-500">{value}</p>
      {hint && <p className="text-[11px] text-white/55">{hint}</p>}
    </div>
  );
}

/** Material 3 ChoiceChip. */
export function Chip({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick}
      className={cx("inline-flex h-8 shrink-0 items-center gap-2 rounded-lg px-4 text-sm font-medium transition",
        selected ? "bg-[#DCE1FF] pl-2 text-[#1b1b1f]" : "border border-[#767680] bg-white text-[#45464f]")}>
      {selected && <MI name="check" size={18} />}
      {children}
    </button>
  );
}

/** The app's text field (white, grey.shade400 border, radius 12, gold when focused) with a leading search icon. */
export function SearchField({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <label className="flex h-12 items-center gap-3 rounded-xl border border-[#BDBDBD] bg-white px-3 focus-within:border-2 focus-within:border-gold-500">
      <MI name="search" className="text-[#45464f]" />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder}
        className="min-w-0 flex-1 bg-transparent text-base text-[#1b1b1f] outline-none placeholder:text-[#45464f]" />
    </label>
  );
}

/** A section heading in the app's lists ("Alınan ödənişlər", "Son əməliyyatlar"). */
export const SectionTitle = ({ children }: { children: ReactNode }) => <h2 className="mb-2 text-base font-bold text-[#1b1b1f]">{children}</h2>;

export function AppEmpty({ title, text }: { title: string; text?: string }) {
  return (
    <div className="px-6 py-16 text-center">
      <p className="text-base font-semibold text-[#1b1b1f]">{title}</p>
      {text && <p className="mt-1 text-sm text-[#45464f]">{text}</p>}
    </div>
  );
}

/** A page's buttons in the phone's top bar (the app's AppBar actions). */
export function MobileActions({ children }: { children: ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => setSlot(document.getElementById("mobile-actions")), []);
  return slot ? createPortal(children, slot) : null;
}

/** An AppBar icon button. */
export function BarIcon({ icon, label, onClick, href }: { icon: string; label: string; onClick?: () => void; href?: string }) {
  const cls = "flex rounded-full p-2 text-navy-800 active:bg-black/5";
  return href
    ? <Link href={href} aria-label={label} title={label} className={cls}><MI name={icon} /></Link>
    : <button type="button" aria-label={label} title={label} onClick={onClick} className={cls}><MI name={icon} /></button>;
}

/** The app's FloatingActionButton.extended, on <body> so page animations cannot pin it mid-page. */
export function Fab({ icon, label, onClick }: { icon: string; label: string; onClick: () => void }) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  if (!ready) return null;
  return createPortal(
    <button type="button" onClick={onClick}
      className="fixed bottom-6 right-4 z-30 flex h-14 items-center gap-3 rounded-2xl bg-[#DCE1FF] px-4 text-sm font-medium text-[#1b1b1f] shadow-lg lg:hidden">
      <MI name={icon} /> {label}
    </button>, document.body);
}

/** A list of choices from a FAB or a "⋮" (the app's bottom sheets). */
export function ActionSheet({ title, items, onClose }: { title?: string; items: { icon: string; label: string; onClick: () => void; danger?: boolean }[]; onClose: () => void }) {
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end bg-black/40 lg:hidden" onClick={onClose}>
      <div className="w-full rounded-t-[28px] bg-white px-2 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3" onClick={(e) => e.stopPropagation()}>
        <div className="mx-auto mb-3 h-1 w-8 rounded-full bg-slate-300" />
        {title && <p className="px-4 pb-2 text-base font-semibold text-[#1b1b1f]">{title}</p>}
        {items.map((i) => (
          <button key={i.label} type="button" onClick={() => { onClose(); i.onClick(); }}
            className={cx("flex w-full items-center gap-4 rounded-xl px-4 py-3.5 text-left text-base active:bg-black/5", i.danger ? "text-rose-600" : "text-[#1b1b1f]")}>
            <MI name={i.icon} style={{ color: i.danger ? undefined : C.navy }} /> {i.label}
          </button>
        ))}
      </div>
    </div>, document.body);
}
