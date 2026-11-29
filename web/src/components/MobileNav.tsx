"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth";
import type { Permission } from "@/lib/types";
import { MI } from "./mobile/AppUI";
import { cx } from "./ui";

/**
 * The phone's bottom tabs, the same as the mobile app (home_shell.dart): the owner gets three of
 * Panel · Borclar · Ödənişlər · Satış · Anbar · Kassa, an employee up to four of the sections their
 * permissions open, and "Daha" holds the rest.
 */
export type MobileTab = { href: string; match: string; label: string; icon: string };

const DEBT: Permission[] = ["CUSTOMER_DEBTS", "COMPANY_RECEIVABLES", "COMPANY_PAYABLES"];

export const DAHA_TAB: MobileTab = { href: "/daha", match: "/daha", label: "Daha", icon: "more_horiz" };

export function useMobileTabs(): MobileTab[] {
  const { me, can, isOwner } = useAuth();
  const anyDebt = DEBT.some(can);
  const panel: MobileTab = { href: "/dashboard", match: "/dashboard", label: "Panel", icon: "dashboard" };
  const borclar: MobileTab = { href: "/borclar", match: "/borclar", label: "Borclar", icon: "account_balance_wallet" };
  const odenisler: MobileTab = { href: "/odenisler", match: "/odenisler", label: "Ödənişlər", icon: "payments" };
  const satis: MobileTab = { href: "/satis", match: "/satis", label: "Satış", icon: "point_of_sale" };
  const anbar: MobileTab = { href: "/anbar", match: "/anbar", label: "Anbar", icon: "inventory_2" };
  const kassa: MobileTab = { href: "/kassa", match: "/kassa", label: "Kassa", icon: "account_balance" };
  const xercler: MobileTab = { href: "/xercler", match: "/xercler", label: "Xərclər", icon: "receipt_long" };
  const catdirilma: MobileTab = { href: "/catdirilma", match: "/catdirilma", label: "Çatdırılma", icon: "local_shipping" };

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

/** Material 3 NavigationBar: 80 px, surface-container colour, a pill behind the selected icon. */
export function MobileTabBar({ tabs }: { tabs: MobileTab[] }) {
  const pathname = usePathname();
  const current = activeTab(tabs, pathname);
  return (
    <nav aria-label="Bölmələr" className="fixed inset-x-0 bottom-0 z-30 bg-[#EFF0F7] pb-[env(safe-area-inset-bottom)] lg:hidden">
      <div className="mx-auto flex h-20 max-w-xl items-stretch">
        {tabs.map((t) => {
          const on = t === current;
          return (
            <Link key={t.href} href={t.href} aria-current={on ? "page" : undefined}
              className="flex flex-1 flex-col items-center justify-center gap-1 text-navy-800">
              <span className={cx("flex h-8 w-16 items-center justify-center rounded-full transition-colors", on ? "bg-gold-500/25" : "bg-transparent")}>
                <MI name={t.icon} />
              </span>
              <span className="text-xs font-semibold">{t.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
