import 'package:borcdefteri_mobile/phone.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('existing numbers in any form show only the local part', () {
    expect(phoneLocalText('+994501234567'), '50 123 45 67');
    expect(phoneLocalText('050 123 45 67'), '50 123 45 67');
    expect(phoneLocalText('+994 55 123 45 67'), '55 123 45 67');
    expect(phoneLocalText('501234567'), '50 123 45 67');
    expect(phoneLocalText(null), '');
  });

  test('a local 99 4xx number keeps its 994', () {
    expect(phoneLocalText('994123456'), '99 412 34 56');
    expect(storedPhone('99 412 34 56'), '+994 99 412 34 56');
  });

  test('stored form and validation', () {
    expect(storedPhone(''), isNull);
    expect(storedPhone('50 123 45 67'), '+994 50 123 45 67');
    expect(validateAzPhone(''), isNull);
    expect(validateAzPhone('', required: true), isNotNull);
    expect(validateAzPhone('50 123'), isNotNull);
    expect(validateAzPhone('50 123 45 67'), isNull);
  });
}
