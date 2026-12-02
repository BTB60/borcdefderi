"use client";

import { useEffect, useState } from "react";
import { Card } from "@/components/ui";
import { api } from "@/lib/api";

type Mine = { code: string; days: number; invited: number; rewarded: number; pendingBonusDays: number };

/**
 * Dəvət proqramı: the owner shares the store's link; when an invited store pays for its first package, both get
 * bonus days. Hidden when the program is off (0 days) or the API is not reachable (e.g. no active package).
 */
export function InviteCard() {
  const [mine, setMine] = useState<Mine | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => { api<Mine>("/api/referrals").then(setMine).catch(() => setMine(null)); }, []);
  if (!mine || mine.days <= 0) return null;
  const link = `${window.location.origin}/register?ref=${mine.code}`;
  const text = `Mağazanı HesabPro ilə idarə edirəm — satış, borc, anbar bir yerdə. Bu linklə qoşul, ilk ödənişində ikimizə də ${mine.days} gün hədiyyə: ${link}`;
  return (
    <Card className="mb-8 border-gold-500/30 bg-gradient-to-br from-gold-500/10 to-white">
      <h2 className="font-serif text-lg font-semibold text-navy-800">🎁 Dostunu dəvət et — {mine.days} gün hədiyyə</h2>
      <p className="mt-1 text-sm text-slate-600">
        Linkinizlə qeydiyyatdan keçən mağaza ilk paketini alanda həm sizə, həm ona {mine.days} gün pulsuz əlavə olunur.
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <code className="min-w-0 flex-1 truncate rounded-xl bg-white px-3 py-2 text-sm ring-1 ring-slate-200">{link}</code>
        <button type="button" onClick={() => { void navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000); }}
          className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-navy-800 hover:border-gold-500">{copied ? "Kopyalandı ✓" : "Kopyala"}</button>
        <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer"
          className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700">WhatsApp-da paylaş</a>
      </div>
      <p className="mt-3 text-xs text-slate-500">
        Dəvət etdiyiniz: <strong>{mine.invited}</strong> · bonus qazandıran: <strong>{mine.rewarded}</strong>
        {mine.pendingBonusDays > 0 && <> · növbəti paketinizə əlavə olunacaq: <strong>{mine.pendingBonusDays} gün</strong></>}
      </p>
    </Card>
  );
}
