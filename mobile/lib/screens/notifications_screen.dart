import 'package:flutter/material.dart';

import '../models/models.dart';
import '../state/notification_alerts.dart';
import '../state/session.dart';
import 'common.dart';

/// "Bildirişlər": unread first and highlighted, "Oxundu" on each and "Hamısını oxundu et" in the top bar.
/// Marking read updates the bell at once, is saved on the server, and closes this screen.
class NotificationsScreen extends StatefulWidget {
  const NotificationsScreen({super.key, required this.session, this.alerts});

  final Session session;

  /// Defaults to the running [NotificationAlerts.instance].
  final NotificationAlerts? alerts;

  @override
  State<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen> {
  late final NotificationAlerts _alerts = widget.alerts ?? NotificationAlerts.instance ?? NotificationAlerts(widget.session);
  Object? _error;

  @override
  void initState() {
    super.initState();
    _reload();
  }

  Future<void> _reload() async {
    try {
      await _alerts.refresh();
      if (mounted) setState(() => _error = null);
    } catch (e) {
      if (mounted) setState(() => _error = e);
    }
  }

  Future<void> _mark(Future<void> Function() call) async {
    final messenger = ScaffoldMessenger.of(context);
    // The list shows it read at once; the screen closes like a panel would.
    Navigator.of(context).maybePop();
    try {
      await call();
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text('Oxundu kimi qeyd olunmadı: ${errorMessage(e)}')));
    }
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: _alerts,
      builder: (context, _) {
        final items = _alerts.items;
        final unread = _alerts.unread;
        return Scaffold(
          appBar: AppBar(
            title: const Text('Bildirişlər'),
            actions: [
              if (unread > 0)
                TextButton.icon(
                  onPressed: () => _mark(_alerts.markAllRead),
                  icon: const Icon(Icons.done_all, size: 20),
                  label: const Text('Hamısını oxundu et'),
                ),
            ],
          ),
          body: RefreshIndicator(
            onRefresh: _reload,
            child: _body(items, unread),
          ),
        );
      },
    );
  }

  Widget _body(List<AppNotification> items, int unread) {
    if (!_alerts.loaded) {
      if (_error != null) {
        return ListView(padding: const EdgeInsets.all(16), children: [ErrorBanner(errorMessage(_error!))]);
      }
      return const Center(child: CircularProgressIndicator());
    }
    if (items.isEmpty) {
      return ListView(children: const [SizedBox(height: 80), EmptyState(title: 'Yeni bildiriş yoxdur')]);
    }
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Padding(
          padding: const EdgeInsets.only(left: 4, bottom: 8),
          child: Text(unread > 0 ? '$unread oxunmamış bildiriş' : 'Hamısı oxunub',
              style: TextStyle(color: Colors.grey.shade700, fontWeight: FontWeight.w600)),
        ),
        for (final n in items) _NotificationCard(n: n, onRead: () => _mark(() => _alerts.markRead([n.key]))),
      ],
    );
  }
}

class _NotificationCard extends StatelessWidget {
  const _NotificationCard({required this.n, required this.onRead});

  final AppNotification n;
  final VoidCallback onRead;

  @override
  Widget build(BuildContext context) {
    final color = switch (n.severity) {
      'DANGER' => Colors.red,
      'WARNING' => Colors.orange,
      _ => const Color(0xFF0288D1),
    };
    final unread = !n.read;
    return Opacity(
      opacity: unread ? 1 : 0.6,
      child: Card(
        color: unread ? const Color(0xFFE8F4FB) : null,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: BorderSide(color: unread ? const Color(0xFF0288D1) : Colors.grey.shade200, width: unread ? 1.2 : 1),
        ),
        child: ListTile(
          leading: Icon(
            n.severity == 'INFO' ? (unread ? Icons.notifications_active : Icons.notifications_none) : Icons.warning_amber,
            color: color,
          ),
          title: Text(n.title, style: TextStyle(fontWeight: unread ? FontWeight.w800 : FontWeight.w500)),
          subtitle: Text(n.message),
          trailing: !n.hasServerKey
              ? null
              : unread
                  ? OutlinedButton.icon(
                      onPressed: onRead,
                      style: OutlinedButton.styleFrom(visualDensity: VisualDensity.compact),
                      icon: const Icon(Icons.check, size: 18),
                      label: const Text('Oxundu'),
                    )
                  : Row(mainAxisSize: MainAxisSize.min, children: [
                      Icon(Icons.done_all, size: 18, color: Colors.grey.shade500),
                      const SizedBox(width: 4),
                      Text('Oxunub', style: TextStyle(color: Colors.grey.shade600, fontSize: 12)),
                    ]),
        ),
      ),
    );
  }
}

/// The bell in the Panel's top bar, with the unread count; opens "Bildirişlər".
class NotificationBellButton extends StatelessWidget {
  const NotificationBellButton({super.key, required this.session});

  final Session session;

  @override
  Widget build(BuildContext context) {
    final alerts = NotificationAlerts.instance;
    Widget button(int unread) => IconButton(
          tooltip: unread > 0 ? 'Bildirişlər ($unread oxunmamış)' : 'Bildirişlər',
          icon: Badge.count(
            count: unread,
            isLabelVisible: unread > 0,
            child: Icon(unread > 0 ? Icons.notifications_active : Icons.notifications_none),
          ),
          onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => NotificationsScreen(session: session))),
        );
    if (alerts == null) return button(0);
    return ListenableBuilder(listenable: alerts, builder: (context, _) => button(alerts.unread));
  }
}

/// The unread count as a small badge (for list tiles such as "Daha" → Bildirişlər); nothing when all are read.
class UnreadNotificationsBadge extends StatelessWidget {
  const UnreadNotificationsBadge({super.key});

  @override
  Widget build(BuildContext context) {
    final alerts = NotificationAlerts.instance;
    if (alerts == null) return const Icon(Icons.chevron_right);
    return ListenableBuilder(
      listenable: alerts,
      builder: (context, _) => Row(mainAxisSize: MainAxisSize.min, children: [
        if (alerts.unread > 0) Badge.count(count: alerts.unread),
        const Icon(Icons.chevron_right),
      ]),
    );
  }
}
