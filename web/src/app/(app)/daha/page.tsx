"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Avatar } from "@/components/Avatar";
import { useStoreNav } from "@/components/AppShell";
import { BranchSwitcher } from "@/components/BranchSwitcher";
import { countdown, countdownText, useNow } from "@/components/Countdown";
import { AppCard, C, Chevron, ListTile, MI, appDate } from "@/components/mobile/AppUI";
import { PageHeader } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { JOB_TITLE_LABEL } from "@/lib/format";
import type { Permission } from "@/lib/types";

type Contact = { whatsapp?: string | null; phone?: string | null };

const LOCK = <MI name="lock" style={{ color: C.gold }} />;

/** The website's own sections that the app does not have, kept reachable under the app's list. */
const WEB_ONLY: { href: string; icon: string; title: string; subtitle: string; ok: (a: { can: (p: Permission) => boolean; isOwner: boolean }) => boolean }[] = [
  { href: "/sifarisler", icon: "local_shipping", title: "Onlayn sifarişlər", subtitle: "Saytdan gələn sifarişlər", ok: ({ can }) => can("SALES") },
  { href: "/bonus-kartlari", icon: "credit_card", title: "Bonus kartları", subtitle: "Müştəri bonus kartları və bonus balansı", ok: ({ can }) => can("SALES") || can("CUSTOMER_DEBTS") },
  { href: "/kart-studio", icon: "auto_awesome", title: "Kart Studio", subtitle: "Bonus kartının dizaynı", ok: ({ can }) => can("SALES") || can("TILL_SETTINGS") },
  { href: "/reklamlar", icon: "notifications_active", title: "Reklamlar", subtitle: "HesabPro Kart tətbiqində endirim postları", ok: ({ can }) => can("SALES") },
  { href: "/zemanet", icon: "task_alt", title: "Zəmanət (IMEI)", subtitle: "IMEI və seriya nömrəsi ilə zəmanət", ok: ({ can }) => can("SALES") },
  { href: "/taksitler", icon: "today", title: "Taksitlər", subtitle: "Hissə-hissə ödəniş qrafiki", ok: ({ can }) => can("CUSTOMER_DEBTS") },
  { href: "/hesabatlar", icon: "summarize", title: "Hesabatlar", subtitle: "Excel və PDF hesabatları", ok: ({ can }) => can("REPORTS") || can("CUSTOMER_DEBTS") },
  { href: "/maas", icon: "payments", title: "İşçi maaşı", subtitle: "Maaş, avans, ödəniş tarixçəsi", ok: ({ isOwner }) => isOwner },
  { href: "/fealiyyet", icon: "insights", title: "İşçi fəaliyyəti", subtitle: "Kim nə edib — əməliyyat jurnalı", ok: ({ isOwner }) => isOwner },
  { href: "/filiallar", icon: "business", title: "Filiallar", subtitle: "Bir neçə mağaza, filiallar arası mal", ok: ({ isOwner }) => isOwner },
  { href: "/tetbiqler", icon: "inventory_2", title: "Tətbiqi yüklə", subtitle: "Android, Windows kassa, iPhone", ok: ({ isOwner }) => isOwner },
];

/** The app's CountdownText: green, red with a warning sign when expired or under 7 days. */
function AppCountdown({ expiresAt }: { expiresAt: string }) {
  const c = countdown(expiresAt, useNow());
  if (!c) return null;
  const color = c.warning ? C.red700 : C.green700;
  return (
    <span className="mt-0.5 flex items-center gap-1 text-[13px] tabular-nums" style={{ color, fontWeight: c.warning ? 700 : 500 }}>
      <MI name={c.warning ? "warning" : "timer"} size={16} />{countdownText(c)}
    </span>
  );
}

function Item({ href, icon, fill, title, subtitle, locked }: { href: string; icon: string; fill?: boolean; title: string; subtitle?: ReactNode; locked?: boolean }) {
  return (
    <AppCard>
      <ListTile href={locked ? "/abunelik" : href} leading={<MI name={icon} fill={fill} style={{ color: C.navy }} />}
        title={title} subtitle={subtitle} trailing={locked ? LOCK : <Chevron />} />
    </AppCard>
  );
}

/** "Daha" — the mobile app's more_screen.dart, card for card. */
export default function MorePage() {
  const { me, can, isOwner, isLocked, signOut } = useAuth();
  const { sectionLocked, items } = useStoreNav();
  const [contact, setContact] = useState<Contact | null>(null);
  useEffect(() => { api<Contact>("/api/public/contact").then(setContact).catch(() => setContact(null)); }, []);
  const sub = me?.subscription;
  const role = isOwner ? "Mağaza sahibi" : me?.jobTitle ? JOB_TITLE_LABEL[me.jobTitle] : "İşçi";
  const lockedFor = (module: string) => isOwner && isLocked(module);
  const navLocked = (href: string) => { const i = items.find((x) => x.href === href); return !!i && isOwner && sectionLocked(i); };
  const wa = contact?.whatsapp ? `https://wa.me/${contact.whatsapp}?text=${encodeURIComponent("Salam! HesabPro ilə bağlı kömək lazımdır.")}` : null;

  return (
    <>
      <PageHeader title="Daha" />
      <div className="-mx-1 pt-2">
        <AppCard>
          <ListTile href="/profil"
            leading={<Avatar name={me?.fullName} version={me?.hasAvatar ? me?.avatarVersion : null} size={40} />}
            title={<span className="font-bold">{me?.fullName}</span>}
            subtitle={<>{me?.email}<br />{role}</>}
            trailing={<MI name="settings" />} />
        </AppCard>
        <div className="h-3" />
        {isOwner && <div className="mb-1"><BranchSwitcher card /></div>}

        {isOwner && (
          <AppCard>
            <ListTile href="/abunelik" leading={<MI name="workspace_premium" style={{ color: C.navy }} />} title="Abunəlik"
              subtitle={<>
                {!sub ? "Məlumat yoxdur" : sub.active ? `${sub.planName ?? ""} · bitmə: ${appDate(sub.endDate)}` : "Aktiv deyil"}
                {sub?.expiresAt && <AppCountdown expiresAt={sub.expiresAt} />}
              </>}
              trailing={<Chevron />} />
          </AppCard>
        )}
        {isOwner && sub?.renewalReminder && (
          <p className="m-1 mt-3 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">Abunəliyinizin müddəti {sub.daysRemaining} gün sonra bitir. Abunəlik bölməsindən yeniləyin.</p>
        )}
        {isOwner && <Item href="/komekci" icon="auto_awesome" fill title="Köməkçi (AI)" subtitle="Mağazanız haqqında adi dillə soruşun" />}
        {isOwner && <Item href="/cib-pulu" icon="account_balance_wallet" fill title="Cib pulu" subtitle="Cibə qoyduğum və xərclədiyim pul, gün sonu qalıq" locked={lockedFor("POCKET")} />}
        {(can("REPORTS") || lockedFor("REPORTS")) && <Item href="/maliyye" icon="insights" title="Hesabat" subtitle="Satış, mənfəət, ən çox satılan məhsullar" locked={lockedFor("REPORTS")} />}
        {(can("SALES") || lockedFor("SALES")) && <Item href="/satis" icon="point_of_sale" fill title="Satış" subtitle="Yeni satış, çek, qaytarma" locked={lockedFor("SALES")} />}
        {(can("SALES") || me?.jobTitle === "COURIER") && <Item href="/catdirilma" icon="local_shipping" title={can("SALES") ? "Çatdırılma" : "Mənim çatdırılmalarım"} subtitle="Kuryerə ver, statusu izlə, müştəriyə link" />}
        {(can("INVENTORY") || can("SALES") || lockedFor("INVENTORY")) && <Item href="/anbar" icon="inventory_2" title="Anbar" subtitle="Məhsullar, qalıq, giriş / çıxış" locked={lockedFor("INVENTORY")} />}
        {(can("CASH") || lockedFor("CASH")) && <Item href="/kassa" icon="account_balance_wallet" title="Kassa və bank" subtitle="Balans, mədaxil, məxaric, köçürmə, gün sonu" locked={lockedFor("CASH")} />}
        {(can("EXPENSES") || lockedFor("EXPENSES")) && <Item href="/xercler" icon="receipt_long" title="Xərclər" subtitle="Xərc, təkrarlanan xərc, büdcə" locked={lockedFor("EXPENSES")} />}
        {isOwner && <Item href="/isciler" icon="badge" title="İşçilər" subtitle="Əlavə et, icazələr, şifrə sıfırlama" locked={lockedFor("EMPLOYEES")} />}
        {can("CUSTOMER_DEBTS") && <Item href="/xatirlatmalar" icon="notifications_active" title="Borc xatırlatmaları" subtitle="Kimə xatırlatmaq lazımdır — bir toxunuşla WhatsApp / SMS" />}
        {can("CUSTOMER_DEBTS") && <Item href="/kontragentlar" icon="group" title="Müştərilər" subtitle="Əlavə et, redaktə et, axtar" />}
        {(can("COMPANY_RECEIVABLES") || can("COMPANY_PAYABLES")) && <Item href="/kontragentlar?tip=sirket" icon="business" title="Tədarükçülər" subtitle="Əlavə et, redaktə et, axtar" />}
        <Item href="/davamiyyet" icon="schedule" fill title="Davamiyyət" subtitle={isOwner ? "Kim neçədə gəlib-gedib, gecikmələr, iş saatı" : "Gəldim / Getdim"} />

        {/* the website's extra sections, in the same cards */}
        {WEB_ONLY.filter((w) => w.ok({ can, isOwner })).map((w) => (
          <Item key={w.href} href={w.href} icon={w.icon} title={w.title} subtitle={w.subtitle} locked={navLocked(w.href)} />
        ))}

        <Item href="/bildirisler" icon="notifications" title="Bildirişlər" />
        {wa && (
          <AppCard>
            <a href={wa} target="_blank" rel="noreferrer" className="block active:bg-black/5">
              <span className="flex items-center gap-4 px-4 py-3">
                <MI name="support_agent" fill style={{ color: C.navy }} />
                <span className="flex-1"><span className="block text-base text-[#1b1b1f]">Əlaqə</span><span className="block text-sm text-[#45464f]">Dəstək: WhatsApp, zəng</span></span>
                <Chevron />
              </span>
            </a>
          </AppCard>
        )}

        <button type="button" onClick={signOut}
          className="mx-1 mb-2 mt-6 flex h-10 w-[calc(100%-0.5rem)] items-center justify-center gap-2 rounded-full border border-[#767680] text-sm font-medium text-navy-800">
          <MI name="logout" size={18} /> Çıxış
        </button>
      </div>
    </>
  );
}
