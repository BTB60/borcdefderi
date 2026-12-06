/**
 * Barcodes as scanners send them. A scanner may add control characters or spaces, and the same product can come
 * as EAN-13 (0 in front) or as UPC-A / GTIN-14 (without it, or with one more 0) — they are the same code.
 */
export function cleanCode(raw: string): string {
  // eslint-disable-next-line no-control-regex
  return raw.replace(/[\u0000-\u001f\u007f]/g, "").trim();
}

/** The stored barcode and the scanned one are the same code (exact, or the same long number up to leading zeros). */
export function sameBarcode(stored: string | null | undefined, scanned: string): boolean {
  if (!stored) return false;
  const a = stored.trim(), b = cleanCode(scanned);
  if (!a || !b) return false;
  if (a === b) return true;
  return /^\d{8,14}$/.test(a) && /^\d{8,14}$/.test(b) && a.replace(/^0+/, "") === b.replace(/^0+/, "");
}
