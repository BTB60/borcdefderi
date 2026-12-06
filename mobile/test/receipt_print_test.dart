import 'dart:typed_data';

import 'package:borcdefteri_mobile/state/barcode.dart';
import 'package:borcdefteri_mobile/state/escpos.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('printer width in dots for 58 and 80 mm rolls', () {
    expect(printableDots('58'), 384);
    expect(printableDots('80'), 576);
  });

  test('RGBA to dots: dark prints, white and transparent do not', () {
    final rgba = Uint8List.fromList([
      0, 0, 0, 255, // black
      255, 255, 255, 255, // white
      0, 0, 0, 0, // transparent
      100, 100, 100, 255, // dark grey
    ]);
    expect(rgbaToBits(rgba, 4, 1), [1, 0, 0, 1]);
  });

  test('ESC/POS raster: reset, GS v 0 bands, bits, feed and cut', () {
    const width = 16, height = 130; // two bands: 128 + 2 rows
    final bits = Uint8List(width * height);
    bits[0] = 1;
    bits[129 * width + 15] = 1;
    final out = escposRaster(bits, width, height);
    expect(out.sublist(0, 2), [0x1b, 0x40]);
    expect(out.sublist(2, 10), [0x1d, 0x76, 0x30, 0x00, 2, 0, 128, 0]);
    expect(out[10], 0x80);
    const second = 10 + 2 * 128;
    expect(out.sublist(second, second + 8), [0x1d, 0x76, 0x30, 0x00, 2, 0, 2, 0]);
    expect(out[second + 8 + 3], 0x01);
    expect(out.sublist(out.length - 7), [0x1b, 0x64, 0x04, 0x1d, 0x56, 0x42, 0x00]);
  });

  test('empty paper under the receipt is cut off', () {
    final bits = Uint8List(4 * 100)..[10 * 4] = 1;
    expect(usedHeight(bits, 4, 100, margin: 5), 16);
  });

  test('scanner codes: control characters stripped, EAN-13 = UPC-A up to leading zeros', () {
    expect(cleanBarcode('4760000000059\r\n'), '4760000000059');
    expect(cleanBarcode('\t 123 '), '123');
    expect(sameBarcode('0049000006346', '049000006346'), isTrue);
    expect(sameBarcode('4760000000059', '04760000000059'), isTrue);
    expect(sameBarcode('4760000000059', '4760000000058'), isFalse);
    expect(sameBarcode('012', '12'), isFalse); // short internal codes stay exact
    expect(sameBarcode(null, '12'), isFalse);
  });
}
