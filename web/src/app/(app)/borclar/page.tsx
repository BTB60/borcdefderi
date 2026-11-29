"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { AppCard, AppEmpty, Chevron, ListTile, isPhoneNow, useIsPhone } from "@/components/mobile/AppUI";
import { PageHeader } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import type { Permission } from "@/lib/types";

const SECTIONS: { href: string; title: string; subtitle: string; permission: Permission }[] = [
  { href: "/borclar/musteriler", title: "Müştəri borcları", subtitle: "Müştərilərin borcları", permission: "CUSTOMER_DEBTS" },
  { href: "/borclar/debitorlar", title: "Tədarükçünün bizə borcu", subtitle: "Şirkətlərlə hesablaşma", permission: "COMPANY_RECEIVABLES" },
  { href: "/borclar/kreditorlar", title: "Bizim tədarükçüyə borcumuz", subtitle: "Şirkətlərlə hesablaşma", permission: "COMPANY_PAYABLES" },
];

/** "Borclar": the three debt sections, like the mobile app's tab; on a desktop it opens the first one. */
export default function DebtSectionsPage() {
  const { can } = useAuth();
  const phone = useIsPhone();
  const router = useRouter();
  const sections = SECTIONS.filter((s) => can(s.permission));
  const first = sections[0]?.href;
  useEffect(() => {
    // the first render does not know the screen yet: ask the browser itself
    if (!isPhoneNow() && first) router.replace(first);
  }, [phone, first, router]);

  return (
    <>
      <PageHeader title="Borclar" />
      {sections.length === 0 ? (
        <AppEmpty title="Bu modullar üçün icazəniz yoxdur" text="Mağaza sahibindən icazə tələb edin." />
      ) : (
        <div className="-mx-1 space-y-2 pt-2">
          {sections.map((s) => (
            <AppCard key={s.href}>
              <ListTile href={s.href} title={s.title} titleClass="font-bold text-navy-800" subtitle={s.subtitle} trailing={<Chevron />} />
            </AppCard>
          ))}
        </div>
      )}
    </>
  );
}
