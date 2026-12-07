/**
 * How a product is counted at the till: by piece (ədəd), by weight (kq / qram), by volume (litr / ml — tökmə ətir,
 * yağ, kimya) or anything else (metr, m², ton…: a decimal typed by hand).
 */
export type UnitKind = "piece" | "kg" | "g" | "l" | "ml" | "other";

const KG = ["kq", "kg", "kilo", "kiloqram", "kilogram"];
const G = ["q", "qr", "qram", "gr", "g", "gram"];
const L = ["l", "lt", "litr", "litre", "liter"];
const ML = ["ml", "millilitr", "mililitr"];
const PIECE = ["", "ədəd", "əd", "eded", "ed", "dənə", "dene", "ad", "pcs", "şt"];

export function unitKind(unit: string | null | undefined): UnitKind {
  const u = (unit ?? "").trim().toLowerCase().replace(/\.$/, "");
  if (KG.includes(u)) return "kg";
  if (G.includes(u)) return "g";
  if (L.includes(u)) return "l";
  if (ML.includes(u)) return "ml";
  if (PIECE.includes(u)) return "piece";
  return "other";
}

export const isWeighed = (unit: string | null | undefined) => {
  const k = unitKind(unit);
  return k === "kg" || k === "g";
};

/** Sold by volume: the till asks for millilitres (or litres), like it asks for grams. */
export const isPoured = (unit: string | null | undefined) => {
  const k = unitKind(unit);
  return k === "l" || k === "ml";
};

/** Weighed or poured: the till opens the measure window (qram/kq or ml/litr) instead of counting pieces. */
export const isMeasured = (unit: string | null | undefined) => isWeighed(unit) || isPoured(unit);

/** "q", "kq", "ml", "l" for a measured product ("" otherwise): the unit a price is per. */
export function unitShort(unit: string | null | undefined): string {
  return ({ kg: "kq", g: "q", l: "l", ml: "ml" } as Record<UnitKind, string>)[unitKind(unit)] ?? "";
}

/** Units offered in the product form (any other text still works). */
export const UNIT_SUGGESTIONS = ["ədəd", "kq", "qram", "ton", "litr", "ml", "metr", "m²", "m³", "paket", "qutu", "kisə", "rulon"];

const num3 = (n: number) => n.toLocaleString("az-AZ", { maximumFractionDigits: 3 });

/** "2 ədəd", "1,25 kq", "0,35 kq (350 q)", "350 q". */
export function qtyWithUnit(q: number, unit: string | null | undefined): string {
  const k = unitKind(unit);
  if (k === "kg") return q > 0 && q < 1 ? `${num3(q)} kq (${Math.round(q * 1000)} q)` : `${num3(q)} kq`;
  if (k === "g") return `${num3(q)} q`;
  if (k === "l") return q > 0 && q < 1 ? `${num3(q)} l (${Math.round(q * 1000)} ml)` : `${num3(q)} l`;
  if (k === "ml") return `${num3(q)} ml`;
  return `${num3(q)} ${unit?.trim() || "ədəd"}`;
}

/**
 * Quantity in the product's own unit from grams (or millilitres) typed at the till, 3 decimals at most:
 * a product kept in q / ml takes the number as it is, one kept in kq / litr a thousandth of it.
 */
export function fromGrams(grams: number, unit: string | null | undefined): number {
  const k = unitKind(unit);
  return k === "g" || k === "ml" ? Math.round(grams) : Math.round(grams) / 1000;
}
