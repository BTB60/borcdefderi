"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Button, Card, Select } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { desktop, isVirtualPrinter, printOnTill, receiptSettings, saveReceiptSettings, type PrintMode, type UpdateStatus } from "@/lib/desktop";
import type { Product } from "@/lib/types";
import { SetPinModal } from "@/components/sales/SetPin";
import { ReceiptDesigner } from "@/components/sales/ReceiptDesigner";
import { ScaleSettings } from "@/components/sales/ScaleSettings";
import { TillLabelsModal } from "@/components/sales/TillLabels";
import { lockMinutes, setLockMinutes } from "@/components/sales/TillLock";

const AUTO_PRINT_KEY = "pos_auto_print";

function Row({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="text-sm font-medium text-navy-800">{title}</p>
        {hint && <p className="text-xs text-slate-500">{hint}</p>}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}
      className={`relative h-7 w-12 rounded-full transition ${on ? "bg-emerald-500" : "bg-slate-300"}`}>
      <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
    </button>
  );
}

function Section({ icon, title, children }: { icon: string; title: string; children: ReactNode }) {
  return (
    <Card>
      <h2 className="mb-1 flex items-center gap-2 font-serif text-lg font-semibold text-navy-800"><span aria-hidden="true">{icon}</span>{title}</h2>
      <div className="divide-y divide-slate-100">{children}</div>
    </Card>
  );
}

/**
 * Parametrlər of the Windows kassa: printers and receipt, cash drawer, customer display, PIN and screen lock,
 * touch mode, start with Windows, app version / update and the sales waiting to be sent — all in one place.
 */
export function TillSettings() {
  const app = desktop();
  const { me, isOwner, can } = useAuth();
  const full = isOwner || can("TILL_SETTINGS");
  const [printers, setPrinters] = useState<{ name: string; isDefault: boolean }[]>([]);
  const [printer, setPrinter] = useState("");
  const [labelPrinter, setLabelPrinter] = useState("");
  const [printMode, setPrintMode] = useState<PrintMode | null>(null);
  const [paper, setPaper] = useState<"80" | "58">("80");
  const [footer, setFooter] = useState("Təşəkkür edirik!");
  const [autoPrint, setAutoPrint] = useState(true);
  const [touch, setTouch] = useState(false);
  const [drawerAuto, setDrawerAuto] = useState(false);
  const [autoStart, setAutoStart] = useState<boolean | null>(null);
  const [lockMin, setLockMin] = useState(5);
  const [pending, setPending] = useState<{ count: number; failed: { total: number; error: string; savedAt: string }[] }>({ count: 0, failed: [] });
  const [update, setUpdate] = useState<UpdateStatus | null>(null);
  const [pinOpen, setPinOpen] = useState(false);
  const [labels, setLabels] = useState<Product[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [printerWarning, setPrinterWarning] = useState<string | null>(null);
  const effective = printer || printers.find((p) => p.isDefault)?.name || "";
  const virtual = isVirtualPrinter(effective);
  const missing = !!printer && printers.length > 0 && !printers.some((p) => p.name === printer);

  useEffect(() => {
    const r = receiptSettings();
    setPaper(r.paper);
    setFooter(r.footer);
    setLockMin(lockMinutes());
    try {
      setAutoPrint(localStorage.getItem(AUTO_PRINT_KEY) !== "false");
      setTouch(localStorage.getItem("hp_touch") === "1");
    } catch { /* ignore */ }
    if (!app) return;
    app.getPrinters().then(setPrinters).catch(() => undefined);
    app.getPrinter().then((p) => setPrinter(p ?? "")).catch(() => undefined);
    app.getLabelPrinter?.().then((p) => setLabelPrinter(p ?? "")).catch(() => undefined);
    app.getPrintMode?.().then(setPrintMode).catch(() => undefined);
    app.getDrawerAuto?.().then(setDrawerAuto).catch(() => undefined);
    app.getAutoStart?.().then(setAutoStart).catch(() => undefined);
    app.pending().then(setPending).catch(() => undefined);
    app.updateStatus?.().then(setUpdate).catch(() => undefined);
    const offP = app.onPendingChange(() => { app.pending().then(setPending).catch(() => undefined); });
    const offU = app.onUpdate?.(setUpdate);
    return () => { offP(); offU?.(); };
  }, [app]);

  const flash = (m: string) => { setNote(m); setTimeout(() => setNote(null), 2500); };
  const store = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } };

  async function testReceipt() {
    if (!app) return;
    const problem = await printOnTill(app, `<!doctype html><html><head><meta charset="utf-8"><style>@page{size:${paper}mm auto;margin:0}body{width:${paper === "58" ? 50 : 72}mm;margin:0 auto;padding:4mm 0;font:12px 'Segoe UI',Arial;text-align:center}</style></head>
      <body><b>${me?.storeName ?? "HesabPro"}</b><br>Sınaq çeki<br>${new Date().toLocaleString()}<br>----------------<br>${footer || ""}</body></html>`);
    setPrinterWarning(problem);
    flash(problem ? "Çap alınmadı" : "Sınaq çeki göndərildi");
  }

  async function openLabels() {
    setLabels(await api<Product[]>("/api/products?active=true").catch(() => []));
  }

  const printerOptions = (
    <>
      <option value="">Windows-un əsas printeri</option>
      {printers.map((p) => <option key={p.name} value={p.name}>{p.name}{p.isDefault ? " (əsas)" : ""}</option>)}
    </>
  );

  if (!full) {
    return (
      <div className="mx-auto grid max-w-3xl gap-4 pb-6">
        <Section icon="🔐" title="Mənim kassa PIN-im">
          <Row title="PIN təyin et / dəyiş" hint="“Kassir dəyiş” və kilidi açmaq üçün">
            <Button variant="outline" onClick={() => setPinOpen(true)}>PIN təyin et / dəyiş</Button>
          </Row>
        </Section>
        <Card>
          <p className="text-sm text-slate-600">
            🔒 Printer, çek dizaynı, pul qutusu, ekran kilidi və digər kassa ayarları bağlıdır.
            Mağaza sahibi <b>İşçilər → İcazələr</b> bölməsində <b>“Kassa parametrləri”</b> icazəsini verə bilər.
          </p>
        </Card>
        {pinOpen && <SetPinModal onClose={() => setPinOpen(false)} />}
      </div>
    );
  }

  return (
    <div className="mx-auto grid max-w-5xl gap-4 pb-6 lg:grid-cols-2">
      {note && <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-navy-800 px-4 py-2 text-sm text-white shadow-lg">{note}</div>}

      <Section icon="🖨" title="Çek printeri">
        <Row title="Printer" hint="Satış çeki və Z-hesabat buraya çıxır">
          <Select value={printer} onChange={(e) => { setPrinter(e.target.value); setPrinterWarning(null); void app?.setPrinter(e.target.value || null); }} className="w-56">{printerOptions}</Select>
        </Row>
        {app && (printers.length === 0 || virtual || missing || printerWarning) && (
          <div role="alert" className="my-2 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800 ring-1 ring-rose-200">
            {printers.length === 0 ? "Windows heç bir printer görmür. Çek printerini qoşun və drayverini quraşdırın."
              : missing ? `Seçilmiş printer “${printer}” tapılmadı — söndürülüb və ya ayrılıb.`
              : virtual ? `“${effective}” real printer deyil (fayla çap edir), çek kağıza çıxmayacaq. Siyahıdan çek printerini seçin.`
              : printerWarning}
          </div>
        )}
        {printMode && (
          <Row title="Çap üsulu" hint="Çek boş, yarımçıq və ya heç çıxmırsa digərini seçib sınaq çeki çap edin">
            <Select value={printMode} onChange={(e) => { const m = e.target.value as PrintMode; setPrintMode(m); setPrinterWarning(null); void app?.setPrintMode?.(m); }} className="w-56">
              <option value="driver">Windows drayveri ilə (adi)</option>
              <option value="escpos">Birbaşa çek printerinə (ESC/POS)</option>
            </Select>
          </Row>
        )}
        <Row title="Satışdan sonra çeki avtomatik çap et">
          <Toggle label="Avtomatik çap" on={autoPrint} onChange={(v) => { setAutoPrint(v); store(AUTO_PRINT_KEY, String(v)); }} />
        </Row>
        <Row title="Printeri yoxla"><Button variant="outline" onClick={() => void testReceipt()}>Sınaq çeki çap et</Button></Row>
      </Section>

      <ReceiptDesigner />

      <ScaleSettings />

      <Section icon="🏷" title="Etiket printeri">
        <Row title="Printer" hint="Barkod etiketləri birbaşa bu printerə gedir">
          <Select value={labelPrinter} onChange={(e) => { setLabelPrinter(e.target.value); void app?.setLabelPrinter?.(e.target.value || null); }} className="w-56">{printerOptions}</Select>
        </Row>
        <Row title="Etiket çap et" hint="Məhsulu seçin, sayını yazın"><Button variant="outline" onClick={() => void openLabels()}>Etiketlər…</Button></Row>
      </Section>

      <Section icon="💰" title="Pul qutusu və müştəri ekranı">
        <Row title="Nağd satışdan sonra pul qutusunu aç" hint="Qutu çek printerinə qoşulmalıdır">
          <Toggle label="Pul qutusu" on={drawerAuto} onChange={(v) => { setDrawerAuto(v); void app?.setDrawerAuto?.(v); }} />
        </Row>
        <Row title="Pul qutusunu indi aç">
          <Button variant="outline" onClick={async () => flash((await app?.openDrawer?.()) ? "Qutu açıldı" : "Açılmadı — printeri yoxlayın")}>Qutunu aç</Button>
        </Row>
        <Row title="Müştəri ekranı" hint="İkinci monitor varsa, orada tam ekran açılır">
          <Button variant="outline" onClick={() => void app?.openCustomerDisplay?.()}>Aç</Button>
        </Row>
      </Section>

      <Section icon="🔐" title="PIN və ekran kilidi">
        <Row title="Mənim kassa PIN-im" hint="“Kassir dəyiş” və kilidi açmaq üçün">
          <Button variant="outline" onClick={() => setPinOpen(true)}>PIN təyin et / dəyiş</Button>
        </Row>
        <Row title="Ekran kilidi" hint="Bu müddət toxunulmasa, ekran kilidlənir">
          <Select value={String(lockMin)} onChange={(e) => { const v = Number(e.target.value); setLockMin(v); setLockMinutes(v); }} className="w-40">
            <option value="0">Söndür</option>
            <option value="2">2 dəqiqə</option>
            <option value="5">5 dəqiqə</option>
            <option value="10">10 dəqiqə</option>
            <option value="30">30 dəqiqə</option>
          </Select>
        </Row>
      </Section>

      <Section icon="🖥" title="Ekran və Windows">
        <Row title="Sensor ekran rejimi" hint="Böyük düymələr və ödənişdə rəqəm klaviaturası">
          <Toggle label="Sensor rejimi" on={touch} onChange={(v) => { setTouch(v); store("hp_touch", v ? "1" : "0"); }} />
        </Row>
        {autoStart !== null && (
          <Row title="Kompüter açılanda kassa özü açılsın">
            <Toggle label="Avtomatik başlama" on={autoStart} onChange={(v) => { setAutoStart(v); void app?.setAutoStart?.(v); }} />
          </Row>
        )}
        <Row title="Proqramın versiyası" hint={update?.state === "ready" ? `Yeni versiya ${update.version ?? ""} hazırdır` : update?.state === "downloading" ? `Yeni versiya yüklənir ${update.percent}%` : "Ən son versiya"}>
          <span className="font-mono text-sm text-slate-600">v{app?.version ?? "—"}</span>
          {update?.state === "ready" && <Button variant="gold" onClick={() => { setUpdate({ ...update, state: "installing" }); setTimeout(() => void app?.installUpdate?.(), 1500); }}>Yenilə</Button>}
          {update?.state === "installing" && <span className="text-sm font-medium text-navy-800">Yenilənir — proqram bağlanıb yenidən açılacaq…</span>}
        </Row>
      </Section>

      <Section icon="📡" title="İnternetsiz satışlar">
        <Row title={pending.count > 0 ? `${pending.count} satış serverə göndərilməyib` : "Hamısı serverə göndərilib ✓"}
          hint="İnternet gələndə özü göndərilir; ehtiyat nüsxə: Sənədlər → HesabPro Kassa → ehtiyat">
          {pending.count > 0 && <Button variant="outline" onClick={async () => flash(`${(await app?.syncNow()) ?? 0} satış göndərildi`)}>İndi göndər</Button>}
        </Row>
        {pending.failed.length > 0 && (
          <div className="py-3">
            <p className="mb-1 text-sm font-medium text-rose-700">Server qəbul etmədi:</p>
            <ul className="space-y-1 text-xs text-slate-600">
              {pending.failed.map((f, i) => <li key={i}>{new Date(f.savedAt).toLocaleString()} · {f.total.toFixed(2)} ₼ — {f.error}</li>)}
            </ul>
          </div>
        )}
      </Section>

      {pinOpen && <SetPinModal onClose={() => setPinOpen(false)} />}
      {labels && <TillLabelsModal products={labels} onClose={() => setLabels(null)} />}
    </div>
  );
}
