import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// Azerbaijani phone fields: "+994" is fixed in front of the field, the user types only the 9 local
/// digits. The controller holds the local part ("50 123 45 67"); [storedPhone] turns it into the
/// form the backend keeps ("+994 50 123 45 67").

/// The local part (up to 9 digits) of a number in any common form (050..., +99450..., 50...).
String localPhoneDigits(String? phone) {
  var d = (phone ?? '').replaceAll(RegExp(r'\D'), '');
  // only a full international number loses "994" — a local 99 4xx xx xx keeps it
  if (d.startsWith('994') && d.length >= 12) {
    d = d.substring(3);
  } else if (d.startsWith('0')) {
    d = d.substring(1);
  }
  return d.length > 9 ? d.substring(0, 9) : d;
}

String _format(String d) => [
      if (d.isNotEmpty) d.substring(0, d.length.clamp(0, 2)),
      if (d.length > 2) d.substring(2, d.length.clamp(2, 5)),
      if (d.length > 5) d.substring(5, d.length.clamp(5, 7)),
      if (d.length > 7) d.substring(7, d.length.clamp(7, 9)),
    ].join(' ');

/// Controller text for an existing number: "+994501234567" → "50 123 45 67".
String phoneLocalText(String? phone) => _format(localPhoneDigits(phone));

/// Field text → "+994 50 123 45 67", or null when nothing is typed.
String? storedPhone(String localText) {
  final d = localPhoneDigits(localText);
  return d.isEmpty ? null : '+994 ${_format(d)}';
}

/// Validator: empty is allowed unless [required]; otherwise exactly 9 digits.
String? validateAzPhone(String? v, {bool required = false}) {
  final d = localPhoneDigits(v);
  if (d.isEmpty) return required ? 'Telefon nömrəsini daxil edin' : null;
  return d.length == 9 ? null : 'Nömrə 9 rəqəm olmalıdır (məs. 50 123 45 67)';
}

/// Keeps the field as "50 123 45 67" while typing or pasting (+994 / 0 in front is dropped).
class AzPhoneFormatter extends TextInputFormatter {
  @override
  TextEditingValue formatEditUpdate(TextEditingValue oldValue, TextEditingValue newValue) {
    final text = _format(localPhoneDigits(newValue.text));
    return TextEditingValue(text: text, selection: TextSelection.collapsed(offset: text.length));
  }
}

final azPhoneFormatters = <TextInputFormatter>[AzPhoneFormatter()];

InputDecoration azPhoneDecoration(String label) => InputDecoration(
      labelText: label,
      hintText: '50 123 45 67',
      prefixIcon: const Padding(
        padding: EdgeInsets.only(left: 14, right: 6),
        child: Text('+994', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: Color(0xFF475569))),
      ),
      prefixIconConstraints: const BoxConstraints(minWidth: 0, minHeight: 0),
    );
