"use client";

import { useEffect, useState } from "react";
import { Alert, Button, Card, Select } from "@/components/ui";
import { ApiError, api } from "@/lib/api";

type Status = { configured: boolean; botUsername: string; linked: boolean; hour: number; lastSent: string | null; monthly?: boolean; monthlySent?: string | null };

/**
 * Telegram hesabatı: every evening at the chosen hour the day of the store (sales, cash / card, profit, expenses,
 * till differences, accounts, best sellers, goods running out) goes to the owner's Telegram.
 */
export function TelegramCard() {
  const [st, setSt] = useState<Status | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [msg, setMsg] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = () => api<Status>("/api/telegram").then(setSt).catch(() => undefined);
  useEffect(() => { void load(); }, []);
  // while the owner is linking in Telegram, look every few seconds
  useEffect(() => {
    if (!link || st?.linked) return;
    const t = setInterval(() => void load(), 4000);
    return () => clearInterval(t);
  }, [link, st?.linked]);

  if (!st) return null;

  async function run(fn: () => Promise<unknown>, ok?: string) {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      if (ok) setMsg({ kind: "success", text: ok });
    } catch (e) {
      setMsg({ kind: "error", text: e instanceof ApiError ? e.message : "Alınmadı" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <h2 className="flex items-center gap-2 font-serif text-lg font-semibold text-navy-800"><span aria-hidden="true">✈️</span>Telegram hesabatı</h2>
      <p className="mt-1 text-sm text-slate-500">
        Hər axşam günün hesabatı telefonunuza gəlir: satış, nağd və kart, mənfəət, xərclər, kassa fərqləri, hesablar,
        ən çox satılan və bitən mallar. Hər ayın 1-i isə keçən ayın hesabatı: satış, mənfəət, xərclər və mal stoku.
      </p>
      {msg && <div className="mt-3"><Alert kind={msg.kind}>{msg.text}</Alert></div>}
      {!st.configured ? (
        <p className="mt-4 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-600">Telegram botu hələ qoşulmayıb. Tezliklə aktiv olacaq.</p>
      ) : st.linked ? (
        <div className="mt-4 space-y-3">
          <p className="flex items-center gap-2 text-sm font-medium text-emerald-700">✓ Telegram qoşulub{st.lastSent ? ` · son hesabat ${st.lastSent.split("-").reverse().join(".")}` : ""}</p>
          <div className="flex flex-wrap items-center gap-3">
            <label className="text-sm text-slate-700">Göndərmə saatı</label>
            <Select value={String(st.hour)} className="w-28" disabled={busy}
              onChange={(e) => void run(async () => setSt(await api<Status>("/api/telegram", { method: "PUT", json: { hour: Number(e.target.value) } })), "Saat yadda saxlandı")}>
              {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>)}
            </Select>
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" className="h-4 w-4 accent-gold-500" checked={st.monthly ?? true} disabled={busy}
              onChange={(e) => { const v = e.target.checked; void run(async () => setSt(await api<Status>("/api/telegram", { method: "PUT", json: { monthly: v } })),
                v ? "Aylıq hesabat açıldı" : "Aylıq hesabat söndürüldü"); }} />
            Aylıq hesabat (hər ayın 1-i: satış, mənfəət, mal stoku)
          </label>
          <p className="text-xs text-slate-500">Telegram-da istənilən vaxt yazın: <b>/bugun</b> — bu günün, <b>/ay</b> — bu ayın hesabatı.</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={busy} onClick={() => void run(async () => {
              const r = await api<{ sent: boolean }>("/api/telegram/test", { method: "POST" });
              if (!r.sent) throw new ApiError(500, "SEND_FAILED", "Göndərilmədi — Telegram-da botu bloklamamısınız?");
            }, "Bugünkü hesabat Telegram-a göndərildi")}>Günlük — indi göndər</Button>
            <Button variant="outline" disabled={busy} onClick={() => void run(async () => {
              const r = await api<{ sent: boolean }>("/api/telegram/test-monthly", { method: "POST" });
              if (!r.sent) throw new ApiError(500, "SEND_FAILED", "Göndərilmədi — Telegram-da botu bloklamamısınız?");
            }, "Bu ayın hesabatı Telegram-a göndərildi")}>Aylıq — indi göndər</Button>
            <Button variant="ghost" disabled={busy} onClick={() => void run(async () => { setSt(await api<Status>("/api/telegram", { method: "DELETE" })); setLink(null); }, "Telegram ayrıldı")}>Ayır</Button>
          </div>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-600">
            <li>“Telegram-ı qoş” basın — Telegram açılacaq.</li>
            <li>Orada <b>Start</b> (Başla) düyməsinə basın.</li>
            <li>Bu səhifə özü “qoşulub” göstərəcək.</li>
          </ol>
          <div className="flex flex-wrap gap-2">
            <Button variant="gold" disabled={busy} onClick={() => void run(async () => {
              const r = await api<{ url: string; code: string }>("/api/telegram/link", { method: "POST" });
              setLink(r.url);
              setCode(r.code);
              window.open(r.url, "_blank", "noopener");
            })}>Telegram-ı qoş</Button>
            {link && <a href={link} target="_blank" rel="noopener noreferrer" className="self-center text-sm font-medium text-navy-800 underline">Telegram açılmadı? Bura basın</a>}
          </div>
          {link && code && (
            <div className="rounded-xl bg-sky-50 p-3 text-sm text-slate-700 ring-1 ring-sky-200">
              <p className="font-medium text-navy-800">Telegram açılmadı və ya Start işləmədi?</p>
              <p className="mt-1">Telefonda Telegram-da <b>@{st.botUsername}</b> botunu tapın və bu mesajı göndərin:</p>
              <div className="mt-2 flex items-center gap-2">
                <code className="rounded-lg bg-white px-3 py-1.5 font-mono text-base font-semibold text-navy-800 ring-1 ring-slate-200">/start {code}</code>
                <Button variant="outline" onClick={() => { void navigator.clipboard?.writeText(`/start ${code}`).then(() => setCopied(true)); }}>{copied ? "Kopyalandı ✓" : "Kopyala"}</Button>
              </div>
            </div>
          )}
          {link && <p className="text-xs text-slate-500">Telegram-da Start basandan və ya mesajı göndərəndən sonra bir neçə saniyə gözləyin…</p>}
        </div>
      )}
    </Card>
  );
}
