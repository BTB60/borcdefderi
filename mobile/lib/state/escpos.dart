import 'dart:typed_data';

/// ESC/POS helpers for Bluetooth receipt printers: the receipt goes as a picture (so ə, ı, ş, ğ print as shown,
/// whatever code pages the printer has).

/// Printable dots across the roll at 203 dpi: 576 on 80 mm paper, 384 on 58 mm paper.
int printableDots(String paper) => paper == '58' ? 384 : 576;

/// Black-and-white dots (1 = black) from RGBA pixels: dark and not transparent prints.
Uint8List rgbaToBits(Uint8List rgba, int width, int height, {int threshold = 160}) {
  final bits = Uint8List(width * height);
  for (var i = 0, p = 0; i < bits.length; i++, p += 4) {
    final lum = 0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2];
    if (rgba[p + 3] > 0 && lum < threshold) bits[i] = 1;
  }
  return bits;
}

/// Rows down to the last printed one, plus a little paper.
int usedHeight(Uint8List bits, int width, int height, {int margin = 16}) {
  var last = height - 1;
  while (last > 0) {
    final o = last * width;
    var blank = true;
    for (var x = 0; x < width; x++) {
      if (bits[o + x] != 0) {
        blank = false;
        break;
      }
    }
    if (!blank) break;
    last--;
  }
  final h = last + 1 + margin;
  return h < height ? h : height;
}

/// GS v 0 raster in bands (small printers drop one huge image), then feed and cut.
Uint8List escposRaster(Uint8List bits, int width, int height, {bool cut = true}) {
  final bytesPerRow = (width + 7) >> 3;
  final out = BytesBuilder(copy: false)..add(const [0x1b, 0x40]); // ESC @: reset
  const band = 128;
  for (var y0 = 0; y0 < height; y0 += band) {
    final rows = height - y0 < band ? height - y0 : band;
    final data = Uint8List(bytesPerRow * rows);
    for (var r = 0; r < rows; r++) {
      final o = (y0 + r) * width;
      for (var x = 0; x < width; x++) {
        if (bits[o + x] != 0) data[r * bytesPerRow + (x >> 3)] |= 0x80 >> (x & 7);
      }
    }
    out
      ..add([0x1d, 0x76, 0x30, 0x00, bytesPerRow & 0xff, bytesPerRow >> 8, rows & 0xff, rows >> 8])
      ..add(data);
  }
  out.add(const [0x1b, 0x64, 0x04]); // ESC d 4: feed past the cutter
  if (cut) out.add(const [0x1d, 0x56, 0x42, 0x00]); // GS V B 0: cut (printers without a cutter ignore it)
  return out.toBytes();
}
