"use client";

/** The app's "Ödənişlər" (payments_screen.dart) for the website on phones. */
import { useState } from "react";
import { Modal } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import type { Payment } from "@/lib/types";
import { AppCard, AppEmpty, C, Chip, ListTile, MI, SearchField, appDateTime, appMoney } from "./AppUI";

const METHODS: [string, string][] = [["", "Hamısı"], ["CASH", "Nağd"], ["CARD", "Kart"], ["TRANSFER", "Köçürmə"], ["OTHER", "Digər"]];
const LABEL: Record<string, string> = { CASH: "Nağd", CARD: "Kart", TRANSFER: "Köçürmə", OTHER: "Digər" };
const TONE: Record<string, { bg: string; fg: string; icon: string }> = {
  CASH: { bg: "#E8F5E9", fg: "#4CAF50", icon: "money" },
  CARD: { bg: "#E3F2FD", fg: "#2196F3", icon: "credit_card" },
  TRANSFER: { bg: "#FFF8E1", fg: "#FFC107", icon: "swap_horiz" },
  OTHER: { bg: "#FAFAFA", fg: "#9E9E9E", icon: "more_horiz" },
};

export function MobilePayments({ items, method, onMethod, onEdit, onCancel }: {
  items: Payment[] | null; method: string; onMethod: (m: string) => void; onEdit: (p: Payment) => void; onCancel: (p: Payment) => void;
}) {
  const { mayChange } = useAuth();
  const [query, setQuery] = useState("");
  const [menu, setMenu] = useState<Payment | null>(null);
  const q = query.trim().toLowerCase();
  const visible = (items ?? []).filter((p) => !q || p.partyName.toLowerCase().includes(q));
  const total = visible.filter((p) => !p.voidedAt).reduce((s, p) => s + p.amount, 0);

  return (
    <div className="-mx-4 pt-2">
      <div className="px-4 pb-2"><SearchField value={query} onChange={setQuery} placeholder="Ad üzrə axtar" /></div>
      <div className="flex h-11 items-center gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
        {METHODS.map(([k, l]) => <Chip key={k} selected={method === k} onClick={() => onMethod(k)}>{l}</Chip>)}
      </div>
      {items === null ? (
        <div className="flex justify-center p-10"><span className="h-6 w-6 animate-spin rounded-full border-2 border-navy-800 border-t-transparent" /></div>
      ) : visible.length === 0 ? (
        <AppEmpty title="Ödəniş tapılmadı" />
      ) : (
        <div className="px-4 pb-6 pt-1">
          <p className="mb-2.5 font-bold text-[#1b1b1f]">Cəmi: {appMoney(total)}</p>
          <div className="-mx-1">
            {visible.map((p) => {
              const voided = !!p.voidedAt;
              const t = TONE[p.paymentMethod] ?? TONE.OTHER;
              const editable = mayChange(p.recordedBy) && !voided;
              const extra = voided
                ? `Ləğv edildi${p.voidReason ? `: ${p.voidReason}` : ""}`
                : [p.description, p.editedAt ? "düzəldilib" : null].filter(Boolean).join(" · ");
              return (
                <AppCard key={p.id} className={voided ? "bg-[#F5F5F5]" : undefined}>
                  <ListTile
                    onClick={editable ? () => setMenu(p) : undefined}
                    leading={
                      <span className="flex h-10 w-10 items-center justify-center rounded-full" style={{ background: voided ? "#EEEEEE" : t.bg }}>
                        <MI name={voided ? "remove" : t.icon} style={{ color: voided ? C.grey600 : t.fg }} />
                      </span>
                    }
                    title={<span className={voided ? "text-[#757575] line-through" : undefined}>{p.partyName}</span>}
                    subtitle={<>{appDateTime(p.paidAt)} · {LABEL[p.paymentMethod] ?? p.paymentMethod}{extra && <><br />{extra}</>}</>}
                    trailing={<>
                      <span className={voided ? "font-bold line-through" : "font-bold"} style={{ color: voided ? C.grey600 : C.green700 }}>{appMoney(p.amount)}</span>
                      {editable && <MI name="more_vert" />}
                    </>}
                  />
                </AppCard>
              );
            })}
          </div>
        </div>
      )}
      {menu && (
        <Modal open title={menu.partyName} onClose={() => setMenu(null)}>
          <div className="-mx-2 space-y-1">
            <button type="button" onClick={() => { const p = menu; setMenu(null); onEdit(p); }} className="flex w-full items-center gap-4 rounded-xl px-3 py-3 text-left hover:bg-slate-50">
              <MI name="settings" style={{ color: C.navy }} /> <span>Düzəlt</span>
            </button>
            <button type="button" onClick={() => { const p = menu; setMenu(null); onCancel(p); }} className="flex w-full items-center gap-4 rounded-xl px-3 py-3 text-left text-rose-600 hover:bg-rose-50">
              <MI name="remove" /> <span>Ləğv et</span>
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
