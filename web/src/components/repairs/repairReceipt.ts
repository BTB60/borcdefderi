import { api } from "@/lib/api";

export type RepairStatus = "RECEIVED" | "IN_PROGRESS" | "READY" | "DELIVERED" | "CANCELLED";
export type Repair = {
  id: string; number: string; status: RepairStatus; customerId: string | null; customerName: string; customerPhone: string;
  device: string; imei: string | null; problem: string; conditionNote: string | null; accessories: string | null;
  passcode: string | null; estimatedPrice: number | null; finalPrice: number | null; prepaid: number; paid: number;
  due: number | null; dueDate: string | null; workNote: string | null; warrantyDays: number | null;
  cancelReason: string | null; readySmsSent: boolean; createdByName: string; createdAt: string;
  startedAt: string | null; readyAt: string | null; deliveredAt: string | null; cancelledAt: string | null;
};

type Store = { name: string; phone?: string | null; address?: string | null };

const esc = (s: string | null | undefined) =>
  (s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const money = (v: number | null | undefined) => (v == null ? "—" : `${v.toFixed(2).replace(".", ",")} ₼`);
const dt = (v: string | null | undefined) => (v ? new Date(v).toLocaleString("az-AZ", { timeZone: "Asia/Baku", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "");
const d = (v: string | null | undefined) => (v ? v.split("-").reverse().join(".") : "");

/**
 * The repair receipt: two copies on one A4 page (the customer's and the service's, cut apart). At intake it is the
 * qəbul qəbzi; once handed back it is the təhvil qəbzi with the work done, the price and the warranty.
 * The screen-lock code is printed on the service copy only, never on the customer's.
 */
export function repairHtml(store: Store, r: Repair): string {
  const delivered = r.status === "DELIVERED";
  const title = delivered ? "TƏMİR TƏHVİL QƏBZİ" : r.status === "CANCELLED" ? "TƏMİR QƏBZİ (LƏĞV EDİLİB)" : "TƏMİRƏ QƏBUL QƏBZİ";
  const price = r.finalPrice ?? r.estimatedPrice;
  const row = (k: string, v: string | null | undefined) => (v ? `<tr><th>${k}</th><td>${esc(v)}</td></tr>` : "");
  const copy = (who: string, service = false) => `
    <section class="copy">
      <div class="head">
        <div><div class="store">${esc(store.name)}</div>
          <div class="muted">${esc([store.address, store.phone].filter(Boolean).join(" · "))}</div></div>
        <div class="no"><div class="muted">${who}</div><b>${esc(r.number)}</b><div class="muted">${esc(dt(r.createdAt))}</div></div>
      </div>
      <h1>${title}</h1>
      <table>
        ${row("Müştəri", `${r.customerName}, ${r.customerPhone}`)}
        ${row("Cihaz", r.device)}
        ${row("IMEI / seriya", r.imei)}
        ${row("Problem", r.problem)}
        ${row("Vəziyyəti", r.conditionNote)}
        ${row("Cihazla verilənlər", r.accessories)}
        ${service ? row("Ekran kilidi", r.passcode) : ""}
        ${row("Hazır olacaq", d(r.dueDate))}
        ${row("Görülən iş", r.workNote)}
        ${price != null ? `<tr><th>${r.finalPrice != null ? "Qiymət" : "Təxmini qiymət"}</th><td><b>${money(price)}</b></td></tr>` : ""}
        ${r.paid > 0 ? `<tr><th>Ödənib</th><td>${money(r.paid)}</td></tr>` : ""}
        ${!delivered && r.due != null && r.due > 0 ? `<tr><th>Qalıq</th><td><b>${money(r.due)}</b></td></tr>` : ""}
        ${delivered ? row("Verildi", dt(r.deliveredAt)) : ""}
        ${delivered && r.warrantyDays ? row("Zəmanət", `${r.warrantyDays} gün (görülən işə)`) : ""}
        ${r.status === "CANCELLED" ? row("Ləğv səbəbi", r.cancelReason) : ""}
      </table>
      <ol class="terms">
        <li>Cihaz bu qəbz ilə verilir. Qəbzi itirsəniz, şəxsiyyət vəsiqəsi tələb olunur.</li>
        <li>Təxmini qiymət diaqnostikadan sonra dəyişə bilər; dəyişiklik müştəri ilə razılaşdırılır.</li>
        <li>Cihazdakı məlumatların (şəkil, kontakt) itməsinə görə servis məsuliyyət daşımır — əvvəlcədən ehtiyat nüsxə çıxarın.</li>
        <li>Hazır olduğu bildiriləndən sonra 30 gün ərzində götürülməyən cihaza görə servis məsuliyyət daşımır.</li>
        <li>Zəmanət yalnız görülən işə aiddir; zərbə, su və müştəri müdaxiləsi zəmanətə daxil deyil.</li>
      </ol>
      <div class="sign"><div>Qəbul edən: ${esc(r.createdByName)} ________</div><div>Müştəri: ________</div></div>
    </section>`;
  return `<!DOCTYPE html><html lang="az"><head><meta charset="utf-8"><title>${esc(r.number)}</title><style>
    @page { size: A4; margin: 10mm; }
    body { font: 11px/1.35 Arial, sans-serif; color: #111; margin: 0; }
    .copy { height: 132mm; box-sizing: border-box; padding: 2mm 0; overflow: hidden; }
    .copy + .copy { border-top: 1px dashed #888; padding-top: 5mm; margin-top: 3mm; }
    .head { display: flex; justify-content: space-between; gap: 10px; }
    .store { font-size: 15px; font-weight: bold; }
    .no { text-align: right; } .no b { font-size: 16px; }
    .muted { color: #555; font-size: 10px; }
    h1 { font-size: 13px; text-align: center; margin: 6px 0; letter-spacing: .5px; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #bbb; padding: 3px 6px; text-align: left; vertical-align: top; }
    th { width: 32%; background: #f3f3f3; font-weight: normal; }
    .terms { font-size: 9px; color: #333; margin: 6px 0 0; padding-left: 14px; }
    .sign { display: flex; justify-content: space-between; margin-top: 10px; }
  </style></head><body>${copy("Müştəri nüsxəsi")}${copy("Servis nüsxəsi", true)}</body></html>`;
}

export async function printRepair(store: Store, r: Repair) {
  const prof = await api<{ storePhone?: string | null; storeAddress?: string | null }>("/api/profile").catch(() => null);
  const html = repairHtml({ ...store, phone: store.phone ?? prof?.storePhone, address: store.address ?? prof?.storeAddress }, r);
  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
  frame.srcdoc = html;
  frame.onload = () => setTimeout(() => { frame.contentWindow?.focus(); frame.contentWindow?.print(); }, 200);
  document.body.appendChild(frame);
  setTimeout(() => frame.remove(), 60_000);
}
