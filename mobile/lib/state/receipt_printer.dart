import 'dart:io';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:print_bluetooth_thermal/print_bluetooth_thermal.dart';
import 'package:printing/printing.dart';

import 'escpos.dart';
import 'session.dart';

/// Why a receipt did not print, in words for the cashier.
class PrinterException implements Exception {
  PrinterException(this.message);

  final String message;

  @override
  String toString() => message;
}

/// Receipt (çek) printer settings for sales, kept on this device:
/// - [autoPrint]: print the receipt right after every sale;
/// - [printerUrl]/[printerName]: the chosen printer where the platform can print without a dialog (iOS, Windows,
///   macOS). On Android the system print screen opens with the last used printer already selected — one tap prints;
/// - [btAddress]/[btName]/[paper]: Android, a Bluetooth receipt printer paired with the phone. The receipt goes to it
///   straight, as a picture in ESC/POS: most cheap 58/80 mm printers have no Android print service, so the system
///   print screen can't reach them at all.
class ReceiptPrinter {
  ReceiptPrinter._();

  static final instance = ReceiptPrinter._();
  static const _storage = FlutterSecureStorage();

  bool autoPrint = false;
  String? printerUrl;
  String? printerName;
  String? btAddress;
  String? btName;
  String paper = '80';
  bool _loaded = false;

  /// Bluetooth printing is for Android (iOS printers go through AirPrint).
  static bool get bluetoothSupported => Platform.isAndroid;

  Future<void> load() async {
    if (_loaded) return;
    try {
      autoPrint = await _storage.read(key: 'receipt_auto_print') == 'true';
      printerUrl = await _storage.read(key: 'receipt_printer_url');
      printerName = await _storage.read(key: 'receipt_printer_name');
      btAddress = await _storage.read(key: 'receipt_bt_address');
      btName = await _storage.read(key: 'receipt_bt_name');
      paper = await _storage.read(key: 'receipt_paper') == '58' ? '58' : '80';
    } catch (_) {}
    _loaded = true;
  }

  Future<void> save() async {
    try {
      await _storage.write(key: 'receipt_auto_print', value: '$autoPrint');
      if (printerUrl == null) {
        await _storage.delete(key: 'receipt_printer_url');
        await _storage.delete(key: 'receipt_printer_name');
      } else {
        await _storage.write(key: 'receipt_printer_url', value: printerUrl);
        await _storage.write(key: 'receipt_printer_name', value: printerName ?? '');
      }
      if (btAddress == null) {
        await _storage.delete(key: 'receipt_bt_address');
        await _storage.delete(key: 'receipt_bt_name');
      } else {
        await _storage.write(key: 'receipt_bt_address', value: btAddress);
        await _storage.write(key: 'receipt_bt_name', value: btName ?? '');
      }
      await _storage.write(key: 'receipt_paper', value: paper);
    } catch (_) {}
  }

  /// Whether this platform can print straight to a saved printer (no dialog).
  Future<bool> canDirectPrint() async {
    try {
      return (await Printing.info()).directPrint;
    } catch (_) {
      return false;
    }
  }

  /// Prints a sale receipt (80 mm roll PDF from the server).
  Future<void> printSale(Session session, Map<String, dynamic> sale) async {
    final bytes = Uint8List.fromList(await session.api.getBytes('/api/sales/${sale['id']}/receipt'));
    await printPdf(bytes, 'Çek ${sale['number']}');
  }

  Future<void> printPdf(Uint8List bytes, String name) async {
    await load();
    if (bluetoothSupported && btAddress != null) return printBluetooth(bytes);
    if (printerUrl != null && await canDirectPrint()) {
      final ok = await Printing.directPrintPdf(
        printer: Printer(url: printerUrl!, name: printerName),
        onLayout: (_) async => bytes,
        name: name,
        format: PdfPageFormat.roll80,
      );
      if (ok) return;
    }
    await Printing.layoutPdf(onLayout: (_) async => bytes, name: name, format: PdfPageFormat.roll80, dynamicLayout: false);
  }

  /// Devices paired with the phone (asks for the Bluetooth permission on Android 12+).
  Future<List<BluetoothInfo>> pairedPrinters() async {
    await _bluetoothReady();
    return PrintBluetoothThermal.pairedBluetooths;
  }

  Future<void> _bluetoothReady() async {
    if (!await PrintBluetoothThermal.isPermissionBluetoothGranted) {
      throw PrinterException('Bluetooth icazəsi verilməyib. Telefonun Ayarlar → Tətbiqlər → HesabPro → İcazələr '
          'bölməsində “Yaxınlıqdakı cihazlar” icazəsini verin.');
    }
    if (!await PrintBluetoothThermal.bluetoothEnabled) {
      throw PrinterException('Bluetooth söndürülüb. Telefonda Bluetooth-u yandırın.');
    }
  }

  /// The PDF receipt as a picture, straight to the Bluetooth printer (ESC/POS raster).
  Future<void> printBluetooth(Uint8List pdf) async {
    await _bluetoothReady();
    final dots = printableDots(paper);
    final (bits, height) = await _rasterize(pdf, dots);
    final data = escposRaster(bits, dots, height);
    var ok = false;
    for (var attempt = 0; attempt < 2 && !ok; attempt++) {
      // the printer may have gone to sleep since the last receipt: connect again on the second try
      if (attempt > 0 || !await PrintBluetoothThermal.connectionStatus) {
        await PrintBluetoothThermal.disconnect;
        if (!await PrintBluetoothThermal.connect(macPrinterAddress: btAddress!)) continue;
      }
      ok = await PrintBluetoothThermal.writeBytes(data);
    }
    if (!ok) {
      throw PrinterException('“${btName?.isNotEmpty == true ? btName : btAddress}” printerinə qoşulmaq olmadı. '
          'Printerin yanılı olduğunu, kağızın yerində olduğunu və başqa telefona qoşulmadığını yoxlayın.');
    }
  }

  /// Every page of the PDF at the printer's width, one under the other, the empty paper at the bottom cut off.
  static Future<(Uint8List, int)> _rasterize(Uint8List pdf, int dots) async {
    // the page width in points first (72 dpi = a pixel per point), then the dpi that makes it `dots` wide
    final first = await Printing.raster(pdf, pages: [0], dpi: 72).first;
    final dpi = dots * 72 / first.width;
    final parts = <Uint8List>[];
    var height = 0;
    await for (final page in Printing.raster(pdf, dpi: dpi)) {
      final w = page.width;
      var bits = rgbaToBits(page.pixels, w, page.height);
      if (w != dots) {
        // rounding: a pixel more or less than the printer's width
        final fixed = Uint8List(dots * page.height);
        for (var y = 0; y < page.height; y++) {
          for (var x = 0; x < dots && x < w; x++) {
            fixed[y * dots + x] = bits[y * w + x];
          }
        }
        bits = fixed;
      }
      parts.add(bits);
      height += page.height;
    }
    final all = Uint8List(dots * height);
    var o = 0;
    for (final p in parts) {
      all.setRange(o, o + p.length, p);
      o += p.length;
    }
    return (all, usedHeight(all, dots, height));
  }

  /// A short test receipt, for when there is no sale yet.
  Future<void> printTest() async {
    final doc = pw.Document()
      ..addPage(pw.Page(
        pageFormat: paper == '58' ? PdfPageFormat.roll57 : PdfPageFormat.roll80,
        build: (_) => pw.Column(children: [
          pw.Text('HesabPro', style: pw.TextStyle(fontSize: 18, fontWeight: pw.FontWeight.bold)),
          pw.SizedBox(height: 6),
          pw.Text('Sinaq ceki / Test'),
          pw.Text(DateTime.now().toString().substring(0, 16)),
          pw.SizedBox(height: 6),
          pw.Text('--------------------------------'),
          pw.Text('Printer isleyir'),
        ]),
      ));
    await printPdf(await doc.save(), 'Sınaq çeki');
  }
}

/// Settings sheet: automatic receipt printing after a sale, the printer, and a test print of the last receipt.
Future<void> showReceiptPrinterSheet(BuildContext context, Session session, {Map<String, dynamic>? lastSale}) =>
    showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (_) => _ReceiptPrinterSheet(session: session, lastSale: lastSale),
    );

class _ReceiptPrinterSheet extends StatefulWidget {
  const _ReceiptPrinterSheet({required this.session, this.lastSale});

  final Session session;
  final Map<String, dynamic>? lastSale;

  @override
  State<_ReceiptPrinterSheet> createState() => _ReceiptPrinterSheetState();
}

class _ReceiptPrinterSheetState extends State<_ReceiptPrinterSheet> {
  final _p = ReceiptPrinter.instance;
  bool _direct = false;
  bool _ready = false;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    () async {
      await _p.load();
      final direct = await _p.canDirectPrint();
      if (mounted) {
        setState(() {
          _direct = direct;
          _ready = true;
        });
      }
    }();
  }

  Future<void> _pick() async {
    final printer = await Printing.pickPrinter(context: context, title: 'Çek printeri');
    if (printer == null || !mounted) return;
    setState(() {
      _p.printerUrl = printer.url;
      _p.printerName = printer.name;
    });
    await _p.save();
  }

  Future<void> _test() async {
    setState(() => _busy = true);
    try {
      if (widget.lastSale != null) {
        await _p.printSale(widget.session, widget.lastSale!);
      } else {
        await _p.printTest();
      }
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Çap alınmadı: $e')));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// Bluetooth printer: one of the devices paired with the phone.
  Future<void> _pickBluetooth() async {
    List<BluetoothInfo> devices;
    try {
      devices = await _p.pairedPrinters();
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
      return;
    }
    if (!mounted) return;
    final picked = await showDialog<BluetoothInfo>(
      context: context,
      builder: (ctx) => SimpleDialog(title: const Text('Bluetooth printer'), children: [
        if (devices.isEmpty)
          const Padding(
            padding: EdgeInsets.fromLTRB(24, 8, 24, 16),
            child: Text('Cütləşdirilmiş cihaz yoxdur. Əvvəlcə printeri telefonun Bluetooth ayarlarında cütləşdirin '
                '(adətən PIN: 0000 və ya 1234), sonra bura qayıdın.'),
          ),
        for (final d in devices)
          SimpleDialogOption(
            onPressed: () => Navigator.pop(ctx, d),
            child: ListTile(
              contentPadding: EdgeInsets.zero,
              leading: const Icon(Icons.print_outlined),
              title: Text(d.name.isEmpty ? d.macAdress : d.name),
              subtitle: Text(d.macAdress),
            ),
          ),
      ]),
    );
    if (picked == null || !mounted) return;
    setState(() {
      _p.btAddress = picked.macAdress;
      _p.btName = picked.name;
    });
    await _p.save();
  }

  Future<void> _forgetBluetooth() async {
    setState(() {
      _p.btAddress = null;
      _p.btName = null;
    });
    await _p.save();
  }

  @override
  Widget build(BuildContext context) {
    if (!_ready) return const Padding(padding: EdgeInsets.all(32), child: Center(child: CircularProgressIndicator()));
    return ListView(shrinkWrap: true, padding: EdgeInsets.fromLTRB(20, 0, 20, 24 + MediaQuery.of(context).viewPadding.bottom), children: [
      const Text('Çek printeri', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w700)),
      const SizedBox(height: 8),
      SwitchListTile(
        contentPadding: EdgeInsets.zero,
        title: const Text('Satışdan sonra çeki avtomatik çap et'),
        subtitle: const Text('Satış tamamlananda çek dərhal printerə göndərilir'),
        value: _p.autoPrint,
        onChanged: (v) async {
          setState(() => _p.autoPrint = v);
          await _p.save();
        },
      ),
      const Divider(),
      if (ReceiptPrinter.bluetoothSupported) ...[
        ListTile(
          contentPadding: EdgeInsets.zero,
          leading: const Icon(Icons.bluetooth),
          title: Text(_p.btAddress == null ? 'Bluetooth printer seçilməyib' : (_p.btName?.isNotEmpty == true ? _p.btName! : _p.btAddress!)),
          subtitle: const Text('58/80 mm Bluetooth çek printerinə birbaşa çap, əlavə proqramsız'),
          trailing: TextButton(onPressed: _pickBluetooth, child: Text(_p.btAddress == null ? 'Seç' : 'Dəyiş')),
        ),
        if (_p.btAddress != null) ...[
          Row(children: [
            const Expanded(child: Text('Kağız eni')),
            SegmentedButton<String>(
              showSelectedIcon: false,
              segments: const [ButtonSegment(value: '58', label: Text('58 mm')), ButtonSegment(value: '80', label: Text('80 mm'))],
              selected: {_p.paper},
              onSelectionChanged: (v) async {
                setState(() => _p.paper = v.first);
                await _p.save();
              },
            ),
          ]),
          TextButton(onPressed: _forgetBluetooth, child: const Text('Bluetooth printeri sil (telefonun çap ekranı ilə çap et)')),
        ] else
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: Colors.blueGrey.shade50, borderRadius: BorderRadius.circular(12)),
            child: const Text(
              'Bluetooth printer seçilməyibsə, çek telefonun çap ekranı ilə çap olunur — bu, yalnız printerin Android '
              'çap xidməti (məs. RawBT) quraşdırılıbsa işləyir. Bluetooth çek printeri üçün yuxarıda “Seç” basın.',
            ),
          ),
      ] else if (_direct)
        ListTile(
          contentPadding: EdgeInsets.zero,
          leading: const Icon(Icons.print_outlined),
          title: Text(_p.printerName?.isNotEmpty == true ? _p.printerName! : 'Printer seçilməyib'),
          subtitle: const Text('Seçilmiş printerə çek pəncərəsiz çap olunur'),
          trailing: TextButton(onPressed: _pick, child: const Text('Seç')),
        )
      else
        Container(
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(color: Colors.blueGrey.shade50, borderRadius: BorderRadius.circular(12)),
          child: const Text(
            'Android-də çek telefonun çap xidməti ilə çap olunur: çap ekranı açılır, son seçdiyiniz printer artıq seçili '
            'olur — "Çap et" düyməsini basın. Bluetooth çek printeri üçün printerin öz çap xidmətini (məs. RawBT) '
            'quraşdırıb bir dəfə seçin; sonra həmişə o seçili qalır. Çek 80 mm rulon ölçüsündədir.',
          ),
        ),
      const SizedBox(height: 16),
      OutlinedButton.icon(
        onPressed: _busy ? null : _test,
        icon: _busy
            ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
            : const Icon(Icons.receipt_long_outlined),
        label: Text(widget.lastSale != null ? 'Son çeki çap et (${widget.lastSale!['number']})' : 'Sınaq çeki çap et'),
      ),
    ]);
  }
}
