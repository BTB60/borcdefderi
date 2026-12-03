import 'dart:async';
import 'dart:convert';
import 'dart:io' show Platform;

import 'package:flutter/material.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:workmanager/workmanager.dart';

import '../api/api_client.dart';
import '../config.dart';
import '../models/models.dart';
import '../screens/notifications_screen.dart';
import 'session.dart';

/// The store's notifications (debt due/overdue, subscription news, orders…): the list and unread count behind
/// the bell, "Oxundu" (read state kept on the server per user), and alerts with HesabPro's own sound for those
/// not alerted before on this device:
///  * app open: a banner slides in at the top of the screen (with "Oxundu" / "Bax") and the sound plays;
///  * app in the background or closed (Android): a heads-up phone notification with the sound. While the app
///    runs it checks every 2 minutes; WorkManager checks about every 15 minutes even when the app is closed.
/// Tapping a phone notification opens "Bildirişlər".
class NotificationAlerts extends ChangeNotifier with WidgetsBindingObserver {
  NotificationAlerts(this.session);

  /// The running instance (set by [start]); screens read the list and unread count from it.
  static NotificationAlerts? instance;

  /// MaterialApp's navigator: the in-app banner and "open Bildirişlər" need it.
  static final navigatorKey = GlobalKey<NavigatorState>();

  final Session session;

  static const _interval = Duration(minutes: 2);
  static const _backgroundTask = 'hesabpro-alerts';

  final _plugin = FlutterLocalNotificationsPlugin();
  Timer? _timer;
  bool _ready = false;
  bool _checking = false;
  bool _background = false;
  bool _openOnSignIn = false;
  bool _foreground = true;
  String? _user;
  OverlayEntry? _banner;
  Timer? _bannerTimer;

  List<AppNotification> _items = const [];
  bool _loaded = false;

  List<AppNotification> get items => _items;
  bool get loaded => _loaded;
  int get unread => _items.where((n) => !n.read).length;

  Future<void> start() async {
    instance = this;
    _ready = await AlertChecker.init(_plugin, onTap: (_) => openList());
    if (_ready) {
      try {
        final launch = await _plugin.getNotificationAppLaunchDetails();
        _openOnSignIn = launch?.didNotificationLaunchApp ?? false;
      } catch (_) {}
    }
    if (_ready && Platform.isAndroid) {
      try {
        await Workmanager().initialize(alertsBackgroundDispatcher);
        _background = true;
      } catch (_) {
        _background = false; // alerts still work while the app runs
      }
    }
    WidgetsBinding.instance.addObserver(this);
    session.addListener(_onSession);
    _onSession();
  }

  bool get _isStoreUser => session.me != null && !session.me!.isPlatformAdmin;

  void _onSession() {
    final user = _isStoreUser ? session.me!.email : null;
    if (user == _user) return;
    _user = user;
    _timer?.cancel();
    _timer = null;
    _items = const [];
    _loaded = false;
    _hideBanner();
    notifyListeners();
    if (user == null) {
      if (_background) Workmanager().cancelByUniqueName(_backgroundTask).catchError((Object _) {});
      return;
    }
    _requestPermission();
    check();
    _timer = Timer.periodic(_interval, (_) => check());
    if (_background) {
      Workmanager()
          .registerPeriodicTask(
            _backgroundTask,
            _backgroundTask,
            frequency: const Duration(minutes: 15), // Android's minimum
            constraints: Constraints(networkType: NetworkType.connected),
            existingWorkPolicy: ExistingPeriodicWorkPolicy.keep,
          )
          .catchError((Object _) {});
    }
    if (_openOnSignIn) {
      _openOnSignIn = false;
      WidgetsBinding.instance.addPostFrameCallback((_) => openList());
    }
  }

  Future<void> _requestPermission() async {
    if (!_ready) return;
    try {
      await _plugin.resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>()?.requestNotificationsPermission();
      await _plugin
          .resolvePlatformSpecificImplementation<IOSFlutterLocalNotificationsPlugin>()
          ?.requestPermissions(alert: true, badge: true, sound: true);
    } catch (_) {}
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    _foreground = state == AppLifecycleState.resumed;
    if (state == AppLifecycleState.resumed && _user != null) {
      check();
      _timer ??= Timer.periodic(_interval, (_) => check());
    } else if (state == AppLifecycleState.paused) {
      _timer?.cancel();
      _timer = null;
      _hideBanner();
    }
  }

  /// Fetches the list (refreshing the bell) and alerts about unread notifications not alerted before here.
  Future<void> check() async {
    final user = _user;
    if (user == null || _checking) return;
    _checking = true;
    try {
      final list = await fetchNotifications(session.api);
      if (_user != user) return;
      _items = list;
      _loaded = true;
      notifyListeners();
      if (!_ready) return;
      final fresh = await AlertChecker.takeFresh(user, list);
      if (fresh.isEmpty || _user != user) return;
      if (_foreground && navigatorKey.currentState?.overlay != null) {
        _showBanner(fresh);
        await AlertChecker.show(_plugin, fresh, quiet: true); // the sound, and a line in the tray
      } else {
        await AlertChecker.show(_plugin, fresh);
      }
    } catch (_) {
      // offline or server asleep: try again on the next tick
    } finally {
      _checking = false;
    }
  }

  /// Reloads the list without alerting (pull to refresh).
  Future<void> refresh() async {
    final user = _user ?? (_isStoreUser ? session.me!.email : null); // also before start() (tests)
    if (user == null) return;
    final list = await fetchNotifications(session.api);
    if (_user != null && _user != user) return;
    _items = list;
    _loaded = true;
    notifyListeners();
  }

  /// "Oxundu": shown read at once, then saved on the server. On failure the list reloads and the error is rethrown.
  Future<void> markRead(List<String> keys) => _mark(keys, () => session.api.post('/api/notifications/read', {'keys': keys}));

  /// "Hamısını oxundu et".
  Future<void> markAllRead() =>
      _mark(_items.map((n) => n.key).toList(), () => session.api.post('/api/notifications/read-all'));

  Future<void> _mark(List<String> keys, Future<dynamic> Function() call) async {
    _items = [for (final n in _items) keys.contains(n.key) ? n.asRead() : n];
    notifyListeners();
    if (unread == 0 && _ready) _plugin.cancel(id: AlertChecker.notificationId).catchError((Object _) {});
    try {
      await call();
    } catch (_) {
      await refresh().catchError((Object _) {});
      rethrow;
    }
  }

  /// Opens "Bildirişlər" (from a phone notification or the banner).
  void openList() {
    _hideBanner();
    final nav = navigatorKey.currentState;
    if (nav == null || !_isStoreUser) {
      _openOnSignIn = true; // still signing in: open once the home screen is there
      return;
    }
    nav.push(MaterialPageRoute(builder: (_) => NotificationsScreen(session: session)));
  }

  void _showBanner(List<AppNotification> fresh) {
    final overlay = navigatorKey.currentState?.overlay;
    if (overlay == null) return;
    _hideBanner();
    final one = fresh.length == 1 ? fresh.first : null;
    _banner = OverlayEntry(
      builder: (_) => AlertBanner(
        title: one?.title ?? '${fresh.length} yeni bildiriş',
        message: one?.message ?? fresh.map((n) => n.title).toSet().join(' · '),
        severity: one?.severity ?? (fresh.any((n) => n.severity == 'DANGER') ? 'DANGER' : 'INFO'),
        onRead: () {
          _hideBanner();
          markRead(fresh.map((n) => n.key).toList()).catchError((Object _) {});
        },
        onOpen: openList,
        onClose: _hideBanner,
      ),
    );
    overlay.insert(_banner!);
    _bannerTimer = Timer(const Duration(seconds: 8), _hideBanner);
  }

  void _hideBanner() {
    _bannerTimer?.cancel();
    _bannerTimer = null;
    _banner?.remove();
    _banner = null;
  }
}

Future<List<AppNotification>> fetchNotifications(ApiClient api) async =>
    ((await api.get('/api/notifications')) as List).map((e) => AppNotification.fromJson(e as Map<String, dynamic>)).toList();

/// Runs in a separate background isolate (Android WorkManager), with no UI and no Session.
@pragma('vm:entry-point')
void alertsBackgroundDispatcher() {
  Workmanager().executeTask((task, inputData) async {
    // The app checked moments ago (it is open): nothing to add.
    if (await AlertChecker.checkedRecently()) return true;
    await backgroundAlertCheck();
    return true;
  });
}

/// Fetches the store's notifications and shows the new ones on the phone, without UI or Session. Used by the
/// WorkManager check (every ~15 minutes) and by a push from the server (at once).
Future<void> backgroundAlertCheck() async {
  try {
    final token = await SecureTokenStore().read();
    if (token == null) return; // signed out
    final api = ApiClient(baseUrl: apiBaseUrl)..setToken(token);
    final me = Me.fromJson(await api.get('/api/auth/me') as Map<String, dynamic>);
    if (me.isPlatformAdmin) return;
    final plugin = FlutterLocalNotificationsPlugin();
    if (!await AlertChecker.init(plugin)) return;
    final fresh = await AlertChecker.takeFresh(me.email, await fetchNotifications(api));
    if (fresh.isNotEmpty) await AlertChecker.show(plugin, fresh);
  } catch (_) {
    // offline, server asleep or token expired: try again next time
  }
}

/// The phone side, shared by the running app and the background task.
class AlertChecker {
  // Android never changes a channel's sound or importance after it is created, so new ones get new ids.
  static const _channelId = 'hesabpro_alerts_v2'; // heads-up: pops up over other apps, with the sound
  static const _quietChannelId = 'hesabpro_inapp_v1'; // app open: the banner shows it, this only plays the sound
  static const _oldChannelIds = ['hesabpro_alerts'];
  static const _sound = RawResourceAndroidNotificationSound('hesabpro_alert'); // android/app/src/main/res/raw
  static const _channelName = 'HesabPro bildirişləri';
  static const _quietChannelName = 'HesabPro bildirişləri (tətbiq açıq)';
  static const _channelDescription = 'Borc son tarixləri, abunəlik xəbərləri və sifarişlər';
  static const _seenKey = 'bdf_seen_notifications';
  static const _lastCheckKey = 'bdf_alerts_last_check';
  static const _storage = FlutterSecureStorage();
  static const notificationId = 1;

  static Future<bool> init(FlutterLocalNotificationsPlugin plugin, {DidReceiveNotificationResponseCallback? onTap}) async {
    try {
      await plugin.initialize(
        settings: const InitializationSettings(
          android: AndroidInitializationSettings('ic_stat_notify'),
          iOS: DarwinInitializationSettings(
            requestAlertPermission: false,
            requestBadgePermission: false,
            requestSoundPermission: false,
          ),
        ),
        onDidReceiveNotificationResponse: onTap,
      );
      final android = plugin.resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>();
      for (final old in _oldChannelIds) {
        await android?.deleteNotificationChannel(channelId: old).catchError((Object _) {});
      }
      await android?.createNotificationChannel(const AndroidNotificationChannel(
        _channelId,
        _channelName,
        description: _channelDescription,
        importance: Importance.high,
        playSound: true,
        sound: _sound,
        enableVibration: true,
      ));
      await android?.createNotificationChannel(const AndroidNotificationChannel(
        _quietChannelId,
        _quietChannelName,
        description: 'Tətbiq açıq olanda: ekranda banner çıxır, bu kanal yalnız səsi çalır',
        importance: Importance.defaultImportance,
        playSound: true,
        sound: _sound,
        enableVibration: true,
      ));
      return true;
    } catch (_) {
      return false; // e.g. unsupported platform: the app works without alerts
    }
  }

  static Future<bool> checkedRecently() async {
    final last = int.tryParse(await _storage.read(key: _lastCheckKey) ?? '');
    return last != null && DateTime.now().millisecondsSinceEpoch - last < const Duration(seconds: 150).inMilliseconds;
  }

  /// Unread notifications not alerted before on this device for [user]; remembers the current list (only what
  /// the server still reports, so it never grows without bound). The first check on a device alerts nothing old.
  static Future<List<AppNotification>> takeFresh(String user, List<AppNotification> list) async {
    try {
      await _storage.write(key: _lastCheckKey, value: '${DateTime.now().millisecondsSinceEpoch}');
    } catch (_) {}
    final storageKey = '$_seenKey:$user';
    final raw = await _storage.read(key: storageKey);
    await _storage.write(key: storageKey, value: jsonEncode(list.map((n) => n.key).toList()));
    if (raw == null) return const [];
    final seen = <String>{...?(jsonDecode(raw) as List?)?.cast<String>()};
    return list.where((n) => !n.read && !seen.contains(n.key)).toList();
  }

  /// A phone notification with the HesabPro sound. [quiet]: no pop-up (the app shows its own banner).
  static Future<void> show(FlutterLocalNotificationsPlugin plugin, List<AppNotification> fresh, {bool quiet = false}) {
    final title = fresh.length == 1 ? fresh.first.title : '${fresh.length} yeni bildiriş';
    final body = fresh.length == 1 ? fresh.first.message : fresh.map((n) => n.title).toSet().join(' · ');
    return plugin.show(
      id: notificationId,
      title: title,
      body: body,
      notificationDetails: NotificationDetails(
        android: AndroidNotificationDetails(
          quiet ? _quietChannelId : _channelId,
          quiet ? _quietChannelName : _channelName,
          channelDescription: _channelDescription,
          importance: quiet ? Importance.defaultImportance : Importance.high,
          priority: quiet ? Priority.defaultPriority : Priority.high,
          playSound: true,
          sound: _sound,
          enableVibration: true,
          ticker: title,
          category: AndroidNotificationCategory.reminder,
          visibility: NotificationVisibility.public,
          number: fresh.length,
          color: const Color(0xFF0288D1),
          styleInformation: BigTextStyleInformation(body),
        ),
        iOS: DarwinNotificationDetails(
          presentAlert: !quiet,
          presentBanner: !quiet,
          presentList: true,
          presentSound: true,
        ),
      ),
    );
  }
}

/// The banner that slides in at the top while the app is open.
class AlertBanner extends StatefulWidget {
  const AlertBanner({
    super.key,
    required this.title,
    required this.message,
    required this.severity,
    required this.onRead,
    required this.onOpen,
    required this.onClose,
  });

  final String title;
  final String message;
  final String severity;
  final VoidCallback onRead;
  final VoidCallback onOpen;
  final VoidCallback onClose;

  @override
  State<AlertBanner> createState() => _AlertBannerState();
}

class _AlertBannerState extends State<AlertBanner> with SingleTickerProviderStateMixin {
  late final _anim = AnimationController(vsync: this, duration: const Duration(milliseconds: 280))..forward();

  @override
  void dispose() {
    _anim.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final color = switch (widget.severity) {
      'DANGER' => Colors.red.shade600,
      'WARNING' => Colors.orange.shade700,
      _ => const Color(0xFF0288D1),
    };
    return Positioned(
      top: 0,
      left: 0,
      right: 0,
      child: SafeArea(
        child: SlideTransition(
          position: Tween(begin: const Offset(0, -1.2), end: Offset.zero)
              .animate(CurvedAnimation(parent: _anim, curve: Curves.easeOutCubic)),
          child: Dismissible(
            key: const ValueKey('alert-banner'),
            direction: DismissDirection.up,
            onDismissed: (_) => widget.onClose(),
            child: Padding(
              padding: const EdgeInsets.fromLTRB(12, 8, 12, 0),
              child: Material(
                elevation: 8,
                borderRadius: BorderRadius.circular(16),
                color: Colors.white,
                child: InkWell(
                  borderRadius: BorderRadius.circular(16),
                  onTap: widget.onOpen,
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(14, 12, 6, 4),
                    child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      CircleAvatar(
                        radius: 18,
                        backgroundColor: color,
                        child: Icon(widget.severity == 'INFO' ? Icons.notifications_active : Icons.warning_amber,
                            color: Colors.white, size: 20),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text(widget.title,
                              maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700)),
                          const SizedBox(height: 2),
                          Text(widget.message,
                              maxLines: 2, overflow: TextOverflow.ellipsis, style: TextStyle(color: Colors.grey.shade700)),
                          Row(mainAxisAlignment: MainAxisAlignment.end, children: [
                            TextButton.icon(onPressed: widget.onRead, icon: const Icon(Icons.check, size: 18), label: const Text('Oxundu')),
                            TextButton(onPressed: widget.onOpen, child: const Text('Bax')),
                          ]),
                        ]),
                      ),
                      IconButton(
                        tooltip: 'Bağla',
                        visualDensity: VisualDensity.compact,
                        icon: const Icon(Icons.close, size: 20),
                        onPressed: widget.onClose,
                      ),
                    ]),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
