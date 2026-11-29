import 'dart:convert';

import 'package:borcdefteri_mobile/api/api_client.dart';
import 'package:borcdefteri_mobile/models/models.dart';
import 'package:borcdefteri_mobile/screens/notifications_screen.dart';
import 'package:borcdefteri_mobile/state/notification_alerts.dart';
import 'package:borcdefteri_mobile/state/session.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

Map<String, dynamic> _me() => {
      'userId': 'u', 'email': 'o@x.az', 'fullName': 'Owner', 'platformRole': 'USER', 'role': 'STORE_OWNER',
      'storeName': 'Market', 'permissions': [], 'subscription': null,
    };

Map<String, dynamic> _note(String key, String title, {bool read = false}) => {
      'key': key, 'type': 'DEBT_OVERDUE', 'severity': 'DANGER', 'title': title, 'message': 'Əli — 40 AZN',
      'date': '2026-11-20', 'read': read,
    };

void main() {
  test('notifications carry the server key and read state', () {
    final n = AppNotification.fromJson(_note('c123', 'Vaxtı keçmiş borc'));
    expect(n.key, 'c123');
    expect(n.hasServerKey, isTrue);
    expect(n.read, isFalse);
    expect(n.asRead().read, isTrue);
    expect(n.asRead().key, 'c123');
    // an older server sends neither: a local key, never read
    final old = AppNotification.fromJson({'type': 'X', 'severity': 'INFO', 'title': 'T', 'message': 'M', 'date': null});
    expect(old.hasServerKey, isFalse);
    expect(old.read, isFalse);
    expect(old.key, 'X|T|M|');
  });

  testWidgets('"Oxundu" marks the notification read on the server, updates the count and closes the screen',
      (tester) async {
    final posted = <String, Object?>{};
    final client = MockClient((req) async {
      switch (req.url.path) {
        case '/api/auth/login':
          return http.Response(jsonEncode({'token': 't', 'expiresInSeconds': 60, 'me': _me()}), 200);
        case '/api/notifications':
          return http.Response(jsonEncode([_note('a', 'Birinci'), _note('b', 'İkinci'), _note('c', 'Köhnə', read: true)]), 200,
              headers: {'content-type': 'application/json; charset=utf-8'});
        case '/api/notifications/read':
          posted['keys'] = (jsonDecode(req.body) as Map)['keys'];
          return http.Response(jsonEncode({'unread': 1}), 200);
      }
      return http.Response('{}', 404);
    });
    final session = Session(api: ApiClient(baseUrl: 'http://x', httpClient: client), tokens: MemoryTokenStore());
    await session.login('o@x.az', 'Owner#Passw0rd');
    final alerts = NotificationAlerts(session);

    await tester.pumpWidget(MaterialApp(
      home: Builder(
        builder: (context) => Scaffold(
          body: TextButton(
            onPressed: () => Navigator.of(context)
                .push(MaterialPageRoute(builder: (_) => NotificationsScreen(session: session, alerts: alerts))),
            child: const Text('aç'),
          ),
        ),
      ),
    ));
    await tester.tap(find.text('aç'));
    await tester.pumpAndSettle();

    expect(find.text('2 oxunmamış bildiriş'), findsOneWidget);
    expect(find.text('Oxundu'), findsNWidgets(2));
    expect(find.text('Oxunub'), findsOneWidget);
    expect(alerts.unread, 2);

    await tester.tap(find.text('Oxundu').first);
    await tester.pumpAndSettle();

    expect(posted['keys'], ['a']);
    expect(alerts.unread, 1);
    expect(alerts.items.firstWhere((n) => n.key == 'a').read, isTrue);
    expect(find.byType(NotificationsScreen), findsNothing, reason: 'the screen closes after "Oxundu"');
  });
}
