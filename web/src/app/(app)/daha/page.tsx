"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Avatar } from "@/components/Avatar";
import { Icon, useStoreNav, type NavItem } from "@/components/AppShell";
import { BranchSwitcher } from "@/components/BranchSwitcher";
import { Countdown } from "@/components/Countdown";
import { useMobileTabs } from "@/components/MobileNav";
import { PageHeader } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { JOB_TITLE_LABEL } from "@/lib/format";

/** One line under each section, the same words as the mobile app's "Daha" screen. */
const SUBTITLE: Record<string, string> = {
  "/komekci": "Mağazanız haqqında adi dillə soruşun",
  "/borclar/musteriler": "Müştərilərin borcu, son ödəmə tarixi, tarixçə",
  "/borclar/debitorlar": "Tədarükçünün bizə olan borcu",
  "/borclar/kreditorlar": "Tədarükçüyə olan borcumuz",
  "/odenisler": "Alınan və verilən ödənişlər",
  "/zemanet": "IMEI və seriya nömrəsi ilə zəmanət",
  "/taksitler": "Hissə-hissə ödəniş qrafiki",
  "/xatirlatmalar": "Kimə xatırlatmaq lazımdır — bir toxunuşla WhatsApp / SMS",
  "/satis": "Yeni satış, çek, qaytarma",
  "/sifarisler": "Saytdan gələn sifarişlər",
  "/bonus-kartlari": "Müştəri bonus kartları və bonus balansı",
  "/kart-studio": "Bonus kartının dizaynı",
  "/reklamlar": "HesabPro Kart tətbiqində endirim postları",
  "/catdirilma": "Kuryerə ver, statusu izlə, müştəriyə link",
  "/anbar": "Məhsullar, qalıq, giriş / çıxış",
  "/maliyye": "Satış, mənfəət, ən çox satılan məhsullar",
  "/kassa": "Balans, mədaxil, məxaric, köçürmə, gün sonu",
  "/xercler": "Xərc, təkrarlanan xərc, büdcə",
  "/cib-pulu": "Cibə qoyduğum və xərclədiyim pul, gün sonu qalıq",
  "/kontragentlar": "Əlavə et, redaktə et, axtar",
  "/hesabatlar": "Excel və PDF hesabatları",
  "/filiallar": "Bir neçə mağaza, filiallar arası mal",
  "/isciler": "Əlavə et, icazələr, şifrə sıfırlama",
  "/maas": "Maaş, avans, ödəniş tarixçəsi",
  "/fealiyyet": "Kim nə edib — əməliyyat jurnalı",
  "/tetbiqler": "Android, Windows kassa, iPhone",
};

/** A white card with an icon, a title, a grey line and an arrow — the app's ListTile in a Card. */
function Row({ href, icon, title, subtitle, trailing }: { href: string; icon: ReactNode; title: string; subtitle?: ReactNode; trailing?: ReactNode }) {
  return (
    <Link href={href} className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white px-4 py-3.5 transition active:bg-slate-50">
      <span className="text-navy-800">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-base text-navy-900">{title}</span>
        {subtitle && <span className="mt-0.5 block text-sm leading-snug text-slate-500">{subtitle}</span>}
      </span>
      <span className="text-slate-400">
        {trailing ?? <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2}><path d="m9 6 6 6-6 6" /></svg>}
      </span>
    </Link>
  );
}

const LOCK = <svg viewBox="0 0 24 24" className="h-5 w-5 text-gold-500" fill="none" stroke="currentColor" strokeWidth={2} aria-label="Paketdə yoxdur"><path d="M6 11h12v10H6V11Zm3 0V8a3 3 0 0 1 6 0v3" /></svg>;

/** "Daha": every section that is not a bottom tab, like the mobile app. */
export default function MorePage() {
  const { me, isOwner, signOut } = useAuth();
  const { items, lockedHref } = useStoreNav();
  const tabs = useMobileTabs();
  const inTabs = (i: NavItem) => tabs.some((t) => t.href === i.href);
  const rest = items.filter((i) => !inTabs(i) && i.href !== "/profil" && i.href !== "/abunelik" && !(i.href === "/dashboard"));
  const sub = me?.subscription;
  const role = isOwner ? "Mağaza sahibi" : me?.jobTitle ? JOB_TITLE_LABEL[me.jobTitle] : "İşçi";

  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title="Daha" />
      <div className="space-y-2">
        {/* who is signed in — opens the settings */}
        <Link href="/profil" className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white px-4 py-3.5">
          <Avatar name={me?.fullName} version={me?.hasAvatar ? me?.avatarVersion : null} size={44} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-base font-bold text-navy-900">{me?.fullName}</span>
            <span className="block truncate text-sm text-slate-500">{me?.email}</span>
            <span className="block text-sm text-slate-500">{role}{me?.storeName ? ` · ${me.storeName}` : ""}</span>
          </span>
          <Icon d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.4-3a7.4 7.4 0 0 0-.1-1.3l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-2.2-1.3L14.3 3h-4l-.4 2.5a7.6 7.6 0 0 0-2.2 1.3l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.6l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 0 0 2.2 1.3l.4 2.5h4l.4-2.5a7.6 7.6 0 0 0 2.2-1.3l2.4 1 2-3.4-2-1.6c.1-.4.1-.9.1-1.3Z" className="text-slate-500" />
        </Link>
        {isOwner && <BranchSwitcher card />}

        {isOwner && sub && (
          <Row href="/abunelik" title="Abunəlik"
            icon={<Icon d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7l8-4Z" />}
            subtitle={sub.active ? <>{sub.planName}{sub.expiresAt && <span className="mt-1 block w-fit rounded-md bg-slate-100 px-2 py-0.5 text-xs"><Countdown expiresAt={sub.expiresAt} /></span>}</> : "Aktiv deyil — paket seçin"} />
        )}

        {rest.map((i) => {
          const href = lockedHref(i);
          return (
            <Row key={i.href} href={href} title={i.label} icon={<Icon d={i.icon} />}
              subtitle={i.href === "/davamiyyet" ? (isOwner ? "Kim neçədə gəlib-gedib, gecikmələr, iş saatı" : "Gəldim / Getdim") : SUBTITLE[i.href]}
              trailing={href !== i.href ? LOCK : undefined} />
          );
        })}

        <button onClick={signOut} className="mt-2 flex w-full items-center gap-4 rounded-2xl border border-slate-200 bg-white px-4 py-3.5 text-left text-rose-600">
          <Icon d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10" />
          <span className="text-base">Çıxış</span>
        </button>
      </div>
    </div>
  );
}
