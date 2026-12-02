import 'dart:io' show Platform;

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';

import 'notification_alerts.dart';
import 'session.dart';

/// Firebase keys, given at build time (no google-services.json in the repository):
///   flutter build apk --dart-define=FIREBASE_API_KEY=... --dart-define=FIREBASE_APP_ID=...
///     --dart-define=FIREBASE_SENDER_ID=... --dart-define=FIREBASE_PROJECT_ID=...
/// Without them push is off and the phone checks every ~15 minutes, as before.
const _apiKey = String.fromEnvironment('FIREBASE_API_KEY');
const _appId = String.fromEnvironment('FIREBASE_APP_ID');
const _senderId = String.fromEnvironment('FIREBASE_SENDER_ID');
const _projectId = String.fromEnvironment('FIREBASE_PROJECT_ID');

bool get pushConfigured => _apiKey.isNotEmpty && _appId.isNotEmpty && _senderId.isNotEmpty && _projectId.isNotEmpty;

const _options = FirebaseOptions(apiKey: _apiKey, appId: _appId, messagingSenderId: _senderId, projectId: _projectId);

Future<bool> _initFirebase() async {
  if (!pushConfigured) return false;
  try {
    if (Firebase.apps.isEmpty) await Firebase.initializeApp(options: _options);
    return true;
  } catch (_) {
    return false;
  }
}

/// A push while the app is in the background or closed: the server only says "something new" — the phone fetches
/// the notifications and shows the new ones the usual way (HesabPro sound, nothing twice).
@pragma('vm:entry-point')
Future<void> pushBackgroundHandler(RemoteMessage message) async {
  if (!await _initFirebase()) return;
  await backgroundAlertCheck();
}

/// Push bildirişlər: registers this phone with the server after sign-in and wakes the alerts on every push.
class Push {
  Push._();

  static String? _registeredFor;

  static Future<void> start(Session session) async {
    if (!await _initFirebase()) return;
    try {
      FirebaseMessaging.onBackgroundMessage(pushBackgroundHandler);
      // app open: check now (the in-app banner shows it)
      FirebaseMessaging.onMessage.listen((_) => NotificationAlerts.instance?.check());
      // the classic FCM token: it is what the server's HTTP v1 messages:send takes (the newer register()/onRegistered
      // hands out an installation id meant for a different send API)
      // ignore: deprecated_member_use
      FirebaseMessaging.instance.onTokenRefresh.listen((t) => _register(session, t, force: true));
      session.addListener(() => _onSession(session));
      _onSession(session);
    } catch (e) {
      debugPrint('push off: $e');
    }
  }

  static Future<void> _onSession(Session session) async {
    final me = session.me;
    if (me == null || me.isPlatformAdmin) {
      _registeredFor = null;
      return;
    }
    try {
      await FirebaseMessaging.instance.requestPermission(alert: true, badge: true, sound: true);
      // ignore: deprecated_member_use
      final token = await FirebaseMessaging.instance.getToken();
      if (token != null) await _register(session, token);
    } catch (e) {
      debugPrint('push token: $e');
    }
  }

  static Future<void> _register(Session session, String token, {bool force = false}) async {
    final me = session.me;
    if (me == null || me.isPlatformAdmin) return;
    final key = '${me.email}|$token';
    if (!force && _registeredFor == key) return;
    try {
      await session.api.post('/api/devices', {'token': token, 'platform': Platform.isIOS ? 'ios' : 'android'});
      _registeredFor = key;
    } catch (_) {
      // offline: the next sign-in / app start registers again
    }
  }
}
