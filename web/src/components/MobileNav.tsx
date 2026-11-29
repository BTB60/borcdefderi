"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth";
import type { Permission } from "@/lib/types";
import { cx } from "./ui";

/**
 * The phone's bottom tabs, the same as the mobile app (HomeShell): the owner gets three of
 * Panel · Borclar · Ödənişlər · Satış · Anbar · Kassa, an employee up to four of the sections their
 * permissions open, and "Daha" holds the rest.
 */
export type MobileTab = { href: string; match: string; label: string; icon: string };

const ICONS = {
  panel: "M3 13h8V3H3v10Zm10 8h8V11h-8v10ZM3 21h8v-6H3v6Zm10-18v6h8V3h-8Z",
  borclar: "M3 7a2 2 0 0 1 2-2h12v4M3 7v10a2 2 0 0 0 2 2h15V9H5a2 2 0 0 1-2-2Zm13.5 6.5h.01",
  odenisler: "M2 8h15v9H2V8Zm5-3h15v9M9.5 12.5a2 2 0 1 0 0-.01",
  satis: "M4 3h10v6H4V3Zm-1 9h18l-1.2 8H4.2L3 12Zm4.5 4h.01m4 0h.01m4 0h.01",
  anbar: "M3 7.5 12 3l9 4.5v9L12 21l-9-4.5v-9Zm0 0L12 12l9-4.5M12 12v9",
  kassa: "M3 10l9-6 9 6M5 10v8m4.7-8v8m4.6-8v8m4.7-8v8M3 20h18",
  xercler: "M6 3h12v18l-3-2-3 2-3-2-3 2V3Zm3 5h6m-6 4h6",
  catdirilma: "M3 7h11v9H3V7Zm11 3h4l3 3v3h-7v-6ZM7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm10 0a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z",
  daha: "M5 12h.01M12 12h.01M19 12h.01",
};

const DEBT: Permission[] = ["CUSTOMER_DEBTS", "COMPANY_RECEIVABLES", "COMPANY_PAYABLES"];

export const DAHA_TAB: MobileTab = { href: "/daha", match: "/daha", label: "Daha", icon: ICONS.daha };

export function useMobileTabs(): MobileTab[] {
  const { me, can, isOwner } = useAuth();
  const anyDebt = DEBT.some(can);
  const debtHref = can("CUSTOMER_DEBTS") ? "/borclar/musteriler" : can("COMPANY_RECEIVABLES") ? "/borclar/debitorlar" : "/borclar/kreditorlar";
  const panel: MobileTab = { href: "/dashboard", match: "/dashboard", label: "Panel", icon: ICONS.panel };
  const borclar: MobileTab = { href: debtHref, match: "/borclar", label: "Borclar", icon: ICONS.borclar };
  const odenisler: MobileTab = { href: "/odenisler", match: "/odenisler", label: "Ödənişlər", icon: ICONS.odenisler };
  const satis: MobileTab = { href: "/satis", match: "/satis", label: "Satış", icon: ICONS.satis };
  const anbar: MobileTab = { href: "/anbar", match: "/anbar", label: "Anbar", icon: ICONS.anbar };
  const kassa: MobileTab = { href: "/kassa", match: "/kassa", label: "Kassa", icon: ICONS.kassa };
  const xercler: MobileTab = { href: "/xercler", match: "/xercler", label: "Xərclər", icon: ICONS.xercler };
  const catdirilma: MobileTab = { href: "/catdirilma", match: "/catdirilma", label: "Çatdırılma", icon: ICONS.catdirilma };

  const pick = (list: (MobileTab | false)[], n: number) => list.filter((t): t is MobileTab => !!t).slice(0, n);
  const tabs = isOwner
    ? pick([can("REPORTS") && panel, anyDebt && borclar, anyDebt && odenisler, can("SALES") && satis, can("INVENTORY") && anbar, can("CASH") && kassa], 3)
    : pick([
        can("REPORTS") && panel, can("SALES") && satis, can("INVENTORY") && anbar, anyDebt && borclar, anyDebt && odenisler,
        can("CASH") && kassa, can("EXPENSES") && xercler, me?.jobTitle === "COURIER" && !can("SALES") && catdirilma,
      ], 4);
  return [...tabs, DAHA_TAB];
}

/** Which tab a path belongs to: its own section, else "Daha" (the pages opened from it). */
export function activeTab(tabs: MobileTab[], pathname: string): MobileTab {
  return tabs.find((t) => t !== DAHA_TAB && (pathname === t.match || pathname.startsWith(t.match + "/"))) ?? DAHA_TAB;
}

export function MobileTabBar({ tabs }: { tabs: MobileTab[] }) {
  const pathname = usePathname();
  const current = activeTab(tabs, pathname);
  return (
    <nav
      aria-label="Bölmələr"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200/60 bg-[#EEF1F7] pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      <div className="mx-auto flex h-20 max-w-xl items-stretch">
        {tabs.map((t) => {
          const on = t === current;
          return (
            <Link key={t.href} href={t.href} aria-current={on ? "page" : undefined}
              className="flex flex-1 flex-col items-center justify-center gap-1 text-navy-800">
              <span className={cx("flex h-8 w-16 items-center justify-center rounded-full transition-colors", on ? "bg-gold-500/25" : "bg-transparent")}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={t === DAHA_TAB ? 3 : 1.8} strokeLinecap="round" strokeLinejoin="round" className="h-6 w-6" aria-hidden="true">
                  <path d={t.icon} />
                </svg>
              </span>
              <span className="text-xs font-semibold">{t.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
