"use client";

import { ChangeEvent, useCallback, useEffect, useState } from "react";
import { Alert, Badge, Button, EmptyState, Field, Input, Modal, Select, Spinner, useConfirm } from "@/components/ui";
import { ApiError, api, download } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import { CardFace, artworkUrl, type CardDesign } from "@/components/LoyaltyCard";

/** A card front the store uploaded (CorelDRAW / Illustrator / Canva export). */
export type Artwork = {
  id: string; name: string; originalType: string; originalName: string | null; widthPx: number; heightPx: number;
  bleed: boolean; dpi: number; createdAt: string;
};
type Tier = { name: string; min: number; percent: number };
/** The look of one bonus level; every field optional (empty = the store's own design). */
export type LevelDesign = {
  artworkId?: string | null; color1?: string | null; color2?: string | null; textColor?: string | null;
  title?: string | null; plain?: boolean | null;
};
type Levels = { tiers: Tier[]; designs: Record<string, LevelDesign>; artworks: Artwork[] };

/** ID-1 card at 300 dpi, with and without 3 mm bleed (the server checks the same). */
const TRIM = { w: 1011, h: 638, ratio: 85.6 / 54 };
const BLEED = { w: 1082, h: 709, ratio: 91.6 / 60 };
const MIN_W = 1000, MIN_W_BLEED = 1070, MAX_BYTES = 5 * 1024 * 1024;

type Check = { ok: boolean; bleed: boolean; message: string };

/** Same rule as the server: landscape, card or card+bleed proportions (±1.5%), about 300 dpi. */
function checkSize(w: number, h: number): Check {
  if (h > w) return { ok: false, bleed: false, message: `Kart üfüqi olmalıdır (${w}×${h} px). Dizaynı 90° döndərib ixrac edin.` };
  const r = w / h, toTrim = Math.abs(r / TRIM.ratio - 1), toBleed = Math.abs(r / BLEED.ratio - 1);
  if (Math.min(toTrim, toBleed) > 0.015) return { ok: false, bleed: false, message: `Ölçü kart ölçüsünə uyğun deyil (${w}×${h} px).` };
  const bleed = toBleed < toTrim;
  const dpi = Math.round(w / ((bleed ? 91.6 : 85.6) / 25.4));
  if (w < (bleed ? MIN_W_BLEED : MIN_W)) return { ok: false, bleed, message: `Şəkil çap üçün kiçikdir: ${w}×${h} px (~${dpi} dpi). 300 dpi lazımdır.` };
  return { ok: true, bleed, message: `${w}×${h} px · ${dpi} dpi · ${bleed ? "3 mm bleed ilə" : "bleed-siz (kənara qədər)"}` };
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Şəkil açılmadı"));
    img.src = src;
  });
}

/** SVG to a 300 dpi PNG of the card (the server keeps no SVG: a picture file is safer to show to every customer). */
async function svgToPng(file: File): Promise<{ file: File; url: string; w: number; h: number }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const w0 = img.naturalWidth || img.width, h0 = img.naturalHeight || img.height;
    if (!w0 || !h0) throw new Error("SVG-də ölçü (width / height və ya viewBox) yoxdur");
    const r = w0 / h0;
    const target = Math.abs(r / BLEED.ratio - 1) < Math.abs(r / TRIM.ratio - 1) ? BLEED : TRIM;
    if (Math.abs(r / target.ratio - 1) > 0.015 || h0 > w0) throw new Error(`SVG-nin nisbəti kart ölçüsünə uyğun deyil (${Math.round(w0)}×${Math.round(h0)}).`);
    const c = document.createElement("canvas");
    c.width = target.w;
    c.height = target.h;
    const g = c.getContext("2d");
    if (!g) throw new Error("Şəkil hazırlanmadı");
    g.fillStyle = "#fff";
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((res) => c.toBlob(res, "image/png"));
    if (!blob) throw new Error("SVG PNG-yə çevrilmədi");
    const png = new File([blob], file.name.replace(/\.svg$/i, "") + ".png", { type: "image/png" });
    return { file: png, url: URL.createObjectURL(blob), w: c.width, h: c.height };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** The server's merge (CardLevelDesignService.designFor), for the previews on this page. */
export function withLevel(base: CardDesign | null, d: LevelDesign | undefined, level: string): CardDesign | null {
  if (!d) return base;
  const out: CardDesign = { ...(base ?? {}), level };
  if (d.color1) out.color1 = d.color1;
  if (d.color2) out.color2 = d.color2;
  if (d.textColor) out.textColor = d.textColor;
  if (d.title) out.title = d.title;
  if (d.artworkId) {
    out.backgroundImage = null;
    out.artwork = `/api/public/card-artworks/${d.artworkId}`;
    out.shade = 0;
    if (d.plain) { out.plain = true; out.showStore = false; out.logo = null; }
  }
  return out;
}

/** The sizes the print shop and the apps need, shown before the upload. */
function SizeGuide() {
  return (
    <div className="rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-700 ring-1 ring-slate-200">
      <p className="mb-1 font-semibold text-navy-800">Kart ölçüsü (ID-1, bank kartı)</p>
      <div className="grid gap-x-4 gap-y-0.5 sm:grid-cols-2">
        <span>Kart: <b>85.6 × 54 mm</b>, üfüqi</span>
        <span>Çap keyfiyyəti: <b>300 dpi</b></span>
        <span>Bleed-siz: <b>1011 × 638 px</b></span>
        <span>3 mm bleed ilə: <b>91.6 × 60 mm = 1082 × 709 px</b></span>
        <span>Fayl: <b>PNG, JPG (RGB), PDF, SVG</b>, ən çox 5 MB</span>
        <span>Kəsiləcək xəttdən 3 mm içəridə vacib yazı olmasın</span>
      </div>
      <p className="mt-2 text-slate-500">
        CorelDRAW: Fayl → İxrac → PNG (300 dpi, RGB) və ya Fayl → PDF kimi dərc et (səhifə ölçüsü 85.6×54 mm, bleed 3 mm).
        .cdr faylını yükləməyə ehtiyac yoxdur. Kartın üzərinə müştərinin adı, balansı və barkodu avtomatik yazılır.
      </p>
    </div>
  );
}

function Uploader({ onUploaded }: { onUploaded: (a: Artwork) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [check, setCheck] = useState<Check | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  async function pick(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    setError(null); setCheck(null); setFile(null); setPreview(null);
    if (!f) return;
    if (f.size > MAX_BYTES) { setError("Faylın ölçüsü 5 MB-dan çox ola bilməz"); return; }
    if (/\.cdr$/i.test(f.name)) { setError(".cdr faylı birbaşa oxunmur. CorelDRAW-da Fayl → İxrac → PNG və ya PDF seçin."); return; }
    setName(f.name.replace(/\.[^.]+$/, "").slice(0, 80));
    try {
      if (f.type === "image/svg+xml" || /\.svg$/i.test(f.name)) {
        const png = await svgToPng(f);
        setFile(png.file); setPreview(png.url); setCheck(checkSize(png.w, png.h));
      } else if (f.type === "application/pdf" || /\.pdf$/i.test(f.name)) {
        setFile(f);
        setCheck({ ok: true, bleed: false, message: "PDF: ilk səhifə 300 dpi ilə serverdə çəkilib yoxlanılacaq (səhifə 85.6×54 mm və ya 91.6×60 mm)" });
      } else if (/^image\/(png|jpeg)$/.test(f.type) || /\.(png|jpe?g)$/i.test(f.name)) {
        const url = URL.createObjectURL(f);
        const img = await loadImage(url);
        setFile(f); setPreview(url); setCheck(checkSize(img.naturalWidth, img.naturalHeight));
      } else {
        setError("Yalnız PNG, JPG, PDF və ya SVG faylı");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Fayl oxunmadı");
    }
  }

  async function upload() {
    if (!file || !check?.ok) return;
    setBusy(true); setError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("name", name.trim() || "Kart dizaynı");
      const a = await api<Artwork>("/api/card-studio/artworks", { method: "POST", body: fd });
      setFile(null); setPreview(null); setCheck(null); setName("");
      onUploaded(a);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Yüklənmədi");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <SizeGuide />
      <div className="flex flex-wrap items-end gap-3">
        <label className="cursor-pointer rounded-xl bg-navy-800 px-3 py-2 text-sm font-semibold text-white hover:bg-navy-700">
          📁 Dizayn faylı seç
          <input type="file" className="hidden" accept=".png,.jpg,.jpeg,.pdf,.svg,image/png,image/jpeg,application/pdf,image/svg+xml" onChange={pick} />
        </label>
        {file && <span className="text-xs text-slate-500">{file.name}</span>}
      </div>
      {error && <Alert>{error}</Alert>}
      {file && check && (
        <div className="grid gap-3 sm:grid-cols-[320px_1fr]">
          {preview ? (
            <div className="relative overflow-hidden rounded-xl shadow ring-1 ring-slate-200" style={{ aspectRatio: check.bleed ? "91.6/60" : "85.6/54" }}>
              {/* eslint-disable-next-line @next/next/no-img-element -- local preview of the picked file */}
              <img src={preview} alt="Ön görünüş" className="h-full w-full object-cover" />
              {check.bleed && (
                <div className="pointer-events-none absolute rounded-[3%] border border-dashed border-rose-500"
                  style={{ left: `${(3 / 91.6) * 100}%`, right: `${(3 / 91.6) * 100}%`, top: `${(3 / 60) * 100}%`, bottom: `${(3 / 60) * 100}%` }} />
              )}
            </div>
          ) : <div className="grid aspect-[85.6/54] place-items-center rounded-xl bg-slate-100 text-sm text-slate-500">📄 PDF</div>}
          <div className="space-y-2">
            <p className={`text-sm font-medium ${check.ok ? "text-emerald-700" : "text-rose-600"}`}>{check.ok ? "✓ " : "✗ "}{check.message}</p>
            {check.bleed && <p className="text-xs text-slate-500">Qırmızı qırıq xətt kartın kəsiləcəyi yerdir: tətbiqdə kart bu xəttin içi ilə görünür.</p>}
            {!check.ok && <p className="text-xs text-slate-500">Lazımdır: 1011×638 px və ya bleed ilə 1082×709 px (300 dpi).</p>}
            <Field label="Dizaynın adı"><Input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="Məs.: Qızıl kart" /></Field>
            <Button variant="gold" disabled={!check.ok || busy} onClick={upload}>{busy ? "Yüklənir…" : "Yüklə"}</Button>
          </div>
        </div>
      )}
    </div>
  );
}

function LevelRow({ tier, value, artworks, base, store, onChange }: {
  tier: Tier; value: LevelDesign; artworks: Artwork[]; base: CardDesign | null; store: string; onChange: (d: LevelDesign) => void;
}) {
  const colors = !!(value.color1 || value.color2 || value.textColor);
  const set = (p: Partial<LevelDesign>) => onChange({ ...value, ...p });
  return (
    <div className="grid gap-4 rounded-2xl p-3 ring-1 ring-slate-200 md:grid-cols-[260px_1fr]">
      <CardFace design={withLevel(base, value, tier.name)} store={store} name="Ad Soyad" code="0000000001" percent={tier.percent} balance={12.5} />
      <div className="space-y-2">
        <p className="text-sm font-semibold text-navy-800">{tier.name}
          <span className="ml-2 text-xs font-normal text-slate-500">{formatMoney(tier.min)}-dan alış · {Number(tier.percent)}% bonus</span></p>
        <Field label="Kartın dizaynı">
          <Select value={value.artworkId ?? ""} onChange={(e) => set({ artworkId: e.target.value || null, plain: e.target.value ? value.plain : null })}>
            <option value="">Mağazanın əsas dizaynı</option>
            {artworks.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </Select>
        </Field>
        {value.artworkId && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={!!value.plain} onChange={(e) => set({ plain: e.target.checked || null })} />
            Dizaynda mağazanın adı və loqosu var (üstünə yazma)
          </label>
        )}
        <div className="grid gap-2 sm:grid-cols-2">
          <Field label="Başlıq (boş = əsas dizayndakı)">
            <Input value={value.title ?? ""} maxLength={30} placeholder="Məs.: GOLD kart" onChange={(e) => set({ title: e.target.value || null })} />
          </Field>
          <Field label="Yazı rəngi">
            <div className="flex items-center gap-2">
              <input type="color" value={value.textColor ?? base?.textColor ?? "#ffffff"} onChange={(e) => set({ textColor: e.target.value })} className="h-9 w-12 cursor-pointer rounded" />
              {value.textColor && <button type="button" className="text-xs text-slate-500 underline" onClick={() => set({ textColor: null })}>əsas</button>}
            </div>
          </Field>
        </div>
        {!value.artworkId && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={colors} onChange={(e) => set(e.target.checked
              ? { color1: base?.color1 ?? "#0f1f3d", color2: base?.color2 ?? "#3b1f6b" } : { color1: null, color2: null })} />
            Bu səviyyənin öz rəngləri
            {colors && <>
              <input type="color" value={value.color1 ?? "#0f1f3d"} onChange={(e) => set({ color1: e.target.value })} className="h-8 w-10 cursor-pointer rounded" />
              <input type="color" value={value.color2 ?? "#3b1f6b"} onChange={(e) => set({ color2: e.target.value })} className="h-8 w-10 cursor-pointer rounded" />
            </>}
          </label>
        )}
      </div>
    </div>
  );
}

/**
 * Bonus kartları → Səviyyə dizaynları: the store's own card designs (uploaded from CorelDRAW etc.) and the look of
 * every bonus level. A customer's card takes its level's look by itself, in HesabPro Kart and on paper.
 */
export function LevelDesignsModal({ base, store, onClose, onSaved }: {
  base: CardDesign | null; store: string; onClose: () => void; onSaved: (message: string) => void;
}) {
  const [data, setData] = useState<Levels | null>(null);
  const [designs, setDesigns] = useState<Record<string, LevelDesign>>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, confirmDialog] = useConfirm();

  const load = useCallback(() => {
    api<Levels>("/api/card-studio/levels").then((d) => { setData(d); setDesigns(d.designs ?? {}); })
      .catch((e) => setError(e instanceof ApiError ? e.message : "Yüklənmədi"));
  }, []);
  useEffect(() => { load(); }, [load]);

  async function save() {
    setBusy(true); setError(null);
    try {
      const body: Record<string, LevelDesign> = {};
      for (const [k, v] of Object.entries(designs)) {
        if (v.artworkId || v.color1 || v.color2 || v.textColor || v.title) body[k] = v;
      }
      await api<Levels>("/api/card-studio/levels", { method: "PUT", json: body });
      onSaved("Səviyyə dizaynları yadda saxlanıldı — müştərinin kartı səviyyəsi qalxanda avtomatik dəyişir");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Yadda saxlanmadı");
    } finally {
      setBusy(false);
    }
  }

  async function remove(a: Artwork) {
    if (!(await confirm(<>“{a.name}” dizaynı silinsin? Bu dizaynı istifadə edən səviyyələr əsas dizayna qayıdacaq.</>, { title: "Dizaynı sil" }))) return;
    try {
      await api(`/api/card-studio/artworks/${a.id}`, { method: "DELETE" });
      setDesigns((d) => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v.artworkId === a.id ? { ...v, artworkId: null, plain: null } : v])));
      setData((d) => d && { ...d, artworks: d.artworks.filter((x) => x.id !== a.id) });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Silinmədi");
    }
  }

  return (
    <Modal open size="xl" title="Səviyyə dizaynları və öz dizaynınız" onClose={onClose}
      footer={<><Button variant="ghost" onClick={onClose}>Bağla</Button>
        <Button variant="gold" disabled={busy || !data || data.tiers.length === 0} onClick={save}>{busy ? "Saxlanılır…" : "Yadda saxla"}</Button></>}>
      {confirmDialog}
      {error && <div className="mb-3"><Alert>{error}</Alert></div>}
      {notice && <div className="mb-3"><Alert kind="success">{notice}</Alert></div>}
      {!data ? <Spinner /> : (
        <div className="space-y-6">
          <section>
            <h3 className="mb-2 text-sm font-semibold text-navy-800">1. Öz dizaynınızı yükləyin</h3>
            <Uploader onUploaded={(a) => { setData((d) => d && { ...d, artworks: [a, ...d.artworks] }); setNotice(`“${a.name}” yükləndi — indi onu səviyyəyə təyin edin`); }} />
            {data.artworks.length > 0 && (
              <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {data.artworks.map((a) => (
                  <div key={a.id} className="rounded-xl p-2 ring-1 ring-slate-200">
                    {/* eslint-disable-next-line @next/next/no-img-element -- the store's uploaded card front */}
                    <img src={artworkUrl(`/api/public/card-artworks/${a.id}`)} alt={a.name} className="aspect-[85.6/54] w-full rounded-lg object-cover" />
                    <p className="mt-1 truncate text-sm font-medium text-navy-800">{a.name}</p>
                    <p className="text-xs text-slate-500">{a.widthPx}×{a.heightPx} px · {a.dpi} dpi {a.bleed && <Badge tone="sky">bleed</Badge>} {a.originalType === "application/pdf" && <Badge>PDF</Badge>}</p>
                    <div className="mt-1 flex gap-3 text-xs">
                      <button type="button" className="text-navy-700 underline" onClick={() => download(`/api/card-studio/artworks/${a.id}/original`, a.name).catch(() => setError("Fayl yüklənmədi"))}>Orijinalı endir (çap üçün)</button>
                      <button type="button" className="text-rose-600 underline" onClick={() => remove(a)}>Sil</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
          <section>
            <h3 className="mb-2 text-sm font-semibold text-navy-800">2. Hər bonus səviyyəsinə dizayn seçin</h3>
            {data.tiers.length === 0 ? (
              <EmptyState title="Bonus səviyyəsi yoxdur" text="Əvvəlcə “⚙️ Bonus qaydaları”-nda səviyyələr yaradın (məs.: Gümüş, Qızıl). Səviyyəsi olmayan müştərinin kartı əsas dizaynla görünür." />
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-slate-500">Müştəri səviyyəyə çatanda kartı “HesabPro Kart” tətbiqində, kabinetdə və çapda avtomatik bu dizaynla görünür. Səviyyənin adını dəyişsəniz, dizaynı yenidən seçin.</p>
                {data.tiers.map((t) => (
                  <LevelRow key={t.name} tier={t} value={designs[t.name] ?? {}} artworks={data.artworks} base={base} store={store}
                    onChange={(d) => setDesigns((all) => ({ ...all, [t.name]: d }))} />
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </Modal>
  );
}
