/// A code as scanners send it, without control characters (some add a tab or a CR) and spaces around it.
String cleanBarcode(String raw) => raw.replaceAll(RegExp(r'[\x00-\x1f\x7f]'), '').trim();

/// The stored barcode and the scanned one are the same code: exact, or the same 8–14 digit number up to leading
/// zeros (EAN-13 with a 0 in front = UPC-A; GTIN-14).
bool sameBarcode(Object? stored, String scanned) {
  if (stored is! String) return false;
  final a = stored.trim(), b = cleanBarcode(scanned);
  if (a.isEmpty || b.isEmpty) return false;
  if (a == b) return true;
  final long = RegExp(r'^\d{8,14}$');
  return long.hasMatch(a) &&
      long.hasMatch(b) &&
      a.replaceFirst(RegExp(r'^0+'), '') == b.replaceFirst(RegExp(r'^0+'), '');
}
