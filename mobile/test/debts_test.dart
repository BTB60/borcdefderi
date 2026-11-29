import 'dart:convert';

import 'package:borcdefteri_mobile/api/api_client.dart';
import 'package:borcdefteri_mobile/models/models.dart';
import 'package:borcdefteri_mobile/screens/debts_screen.dart';
import 'package:borcdefteri_mobile/state/session.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

Map<String, dynamic> _me() => {
      'userId': 'u', 'email': 'o@x.az', 'fullName': 'Owner', 'platformRole': 'USER', 'role': 'STORE_OWNER',
      'storeName': 'Market', 'permissions': [], 'subscription': null,
    };

String _iso(DateTime d) => '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

Map<String, dynamic> _debt(String id, String name,
        {String type = 'CUSTOMER_DEBT', double amount = 100, double paid = 0, String status = 'OPEN', DateTime? due}) =>
    {
      'id': id, 'debtType': type, 'partyId': 'p$id', 'partyName': name, 'partyPhone': '050 123 45 67',
      'amount': amount, 'paidAmount': paid, 'remainingAmount': amount - paid, 'status': status,
      'debtDate': '2026-11-01', 'dueDate': due == null ? null : _iso(due), 'description': 'Un', 'note': null, 'version': 0,
    };

Map<String, dynamic> _page(List<Map<String, dynamic>> items, {double remaining = 0, double paid = 0, int? total}) => {
      'items': items, 'total': total ?? items.length, 'page': 0, 'size': 100,
      'totals': {'amount': remaining + paid, 'paid': paid, 'remaining': remaining},
    };

void main() {
  final today = DateTime.now();

  test('overdueDays counts days past the due date of an unpaid debt only', () {
    Debt d(String status, DateTime? due) => Debt.fromJson(_debt('1', 'A', status: status, due: due, paid: status == 'PAID' ? 100 : 0));
    expect(overdueDays(d('OPEN', today.subtract(const Duration(days: 5)))), 5);
    expect(overdueDays(d('OPEN', today)), 0);
    expect(overdueDays(d('OPEN', today.add(const Duration(days: 3)))), 0);
    expect(overdueDays(d('OPEN', null)), 0);
    expect(overdueDays(d('PAID', today.subtract(const Duration(days: 5)))), 0);
  });

  testWidgets('Borclar shows the sections as tabs, totals, the overdue chip and the late badge', (tester) async {
    final types = <String>[];
    final client = MockClient((req) async {
      if (req.url.path == '/api/auth/login') {
        return http.Response(jsonEncode({'token': 't', 'expiresInSeconds': 60, 'me': _me()}), 200);
      }
      if (req.url.path == '/api/debts') {
        final type = req.url.queryParameters['type']!;
        final status = req.url.queryParameters['status'];
        types.add('$type/${status ?? ''}');
        final body = status == 'OVERDUE'
            ? _page([], remaining: 245, total: 2)
            : type == 'CUSTOMER_DEBT'
                ? _page([
                    _debt('1', 'Elvin Məmmədov', amount: 400, paid: 155, status: 'PARTIAL', due: today.subtract(const Duration(days: 9))),
                    _debt('2', 'Rauf Həsənov', amount: 92.4),
                  ], remaining: 4820.5, paid: 12340)
                : _page([_debt('3', 'Tədarükçü MMC', type: type)], remaining: 100);
        return http.Response(jsonEncode(body), 200, headers: {'content-type': 'application/json; charset=utf-8'});
      }
      return http.Response('{}', 404);
    });
    final session = Session(api: ApiClient(baseUrl: 'http://x', httpClient: client), tokens: MemoryTokenStore());
    await session.login('o@x.az', 'Owner#Passw0rd');

    await tester.binding.setSurfaceSize(const Size(360, 1400));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    await tester.pumpWidget(MaterialApp(home: DebtSectionsScreen(session: session)));
    await tester.pumpAndSettle();

    expect(find.text('Müştərilər'), findsOneWidget);
    expect(find.text('Alacaq'), findsOneWidget);
    expect(find.text('Borcumuz'), findsOneWidget);
    expect(find.textContaining('820'), findsOneWidget);
    expect(find.textContaining('2 gecikmiş'), findsOneWidget);
    expect(find.text('9 gün gecikir'), findsOneWidget);
    expect(find.text('Elvin Məmmədov'), findsOneWidget);
    expect(types, containsAll(['CUSTOMER_DEBT/', 'CUSTOMER_DEBT/OVERDUE']));

    await tester.tap(find.text('Alacaq'));
    await tester.pumpAndSettle();
    expect(find.text('Tədarükçü MMC'), findsOneWidget);
    expect(types, contains('COMPANY_RECEIVABLE/'));
  });

  testWidgets('debt card offers call, WhatsApp, increase and edit, and one pay button', (tester) async {
    final client = MockClient((req) async {
      if (req.url.path == '/api/auth/login') {
        return http.Response(jsonEncode({'token': 't', 'expiresInSeconds': 60, 'me': _me()}), 200);
      }
      if (req.url.path.endsWith('/history')) return http.Response('[]', 200);
      return http.Response('{}', 404);
    });
    final session = Session(api: ApiClient(baseUrl: 'http://x', httpClient: client), tokens: MemoryTokenStore());
    await session.login('o@x.az', 'Owner#Passw0rd');

    await tester.binding.setSurfaceSize(const Size(360, 1400));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    final debt = Debt.fromJson(_debt('1', 'Elvin Məmmədov', amount: 400, paid: 155, status: 'PARTIAL'));
    await tester.pumpWidget(MaterialApp(home: DebtDetailScreen(session: session, debt: debt)));
    await tester.pumpAndSettle();

    for (final label in ['Zəng', 'WhatsApp', 'Borc artır', 'Redaktə', 'Ödəniş qəbul et', 'Müştərinin bütün borcları']) {
      expect(find.text(label), findsOneWidget, reason: label);
    }
  });

  testWidgets('payment sheet shows the balance after the payment and quick amounts', (tester) async {
    final client = MockClient((req) async {
      if (req.url.path == '/api/auth/login') {
        return http.Response(jsonEncode({'token': 't', 'expiresInSeconds': 60, 'me': _me()}), 200);
      }
      return http.Response('{}', 404);
    });
    final session = Session(api: ApiClient(baseUrl: 'http://x', httpClient: client), tokens: MemoryTokenStore());
    await session.login('o@x.az', 'Owner#Passw0rd');

    await tester.binding.setSurfaceSize(const Size(360, 1400));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    final debt = Debt.fromJson(_debt('1', 'Elvin Məmmədov', amount: 400, paid: 155, status: 'PARTIAL'));
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: PaymentSheet(session: session, debt: debt))));
    await tester.pumpAndSettle();

    // starts with the whole balance: the debt would close
    expect(find.text('Borc bağlanır ✓'), findsOneWidget);
    await tester.tap(find.text('100'));
    await tester.pumpAndSettle();
    expect(find.textContaining('145'), findsOneWidget);
    for (final m in ['Nağd', 'Kart', 'Köçürmə', 'Digər']) {
      expect(find.text(m), findsOneWidget);
    }
  });

  testWidgets('new debt form shows the date chips and the optional due date', (tester) async {
    final client = MockClient((req) async {
      if (req.url.path == '/api/auth/login') {
        return http.Response(jsonEncode({'token': 't', 'expiresInSeconds': 60, 'me': _me()}), 200);
      }
      if (req.url.path == '/api/customers') return http.Response('[]', 200);
      return http.Response('{}', 404);
    });
    final session = Session(api: ApiClient(baseUrl: 'http://x', httpClient: client), tokens: MemoryTokenStore());
    await session.login('o@x.az', 'Owner#Passw0rd');

    await tester.binding.setSurfaceSize(const Size(360, 1400));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    await tester.pumpWidget(MaterialApp(home: AddDebtScreen(session: session, debtType: 'CUSTOMER_DEBT')));
    await tester.pumpAndSettle();

    expect(find.text('Müştəri seçin'), findsOneWidget);
    expect(find.textContaining('Bu gün'), findsOneWidget);
    expect(find.text('Təyin et (istəyə bağlı)'), findsOneWidget);
    expect(find.text('Borcu yadda saxla'), findsOneWidget);
  });
}
