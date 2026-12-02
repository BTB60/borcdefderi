import 'dart:async';

import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../format.dart';
import '../models/models.dart';
import '../state/session.dart';
import '../theme.dart';
import 'common.dart';
import 'assistant_screen.dart';
import 'attendance_screen.dart';
import 'deliveries_screen.dart';
import 'cash_screen.dart';
import 'contact_screen.dart';
import 'employees_screen.dart';
import 'expenses_screen.dart';
import 'inventory_screen.dart';
import 'sales_screen.dart';
import 'support_screen.dart';
import 'notifications_screen.dart';
import 'parties_screen.dart';
import 'pocket_screen.dart';
import 'profile_screen.dart';
import 'reminders_screen.dart';
import 'reports_screen.dart';
import 'subscription_screen.dart';

/// Profile, subscription information, notifications and sign-out.
class MoreScreen extends StatelessWidget {
  const MoreScreen({super.key, required this.session});

  final Session session;

  @override
  Widget build(BuildContext context) {
    final me = session.me!;
    final sub = me.subscription;
    return Scaffold(
      appBar: AppBar(title: const Text('Daha')),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        Card(
          child: ListTile(
            leading: UserAvatar(session: session, name: me.fullName, version: me.hasAvatar ? me.avatarVersion : null),
            title: Text(me.fullName, style: const TextStyle(fontWeight: FontWeight.w700)),
            subtitle: Text('${me.email}\n${me.isOwner ? 'Mağaza sahibi' : me.isSupportAdmin ? 'Köməkçi admin' : me.isSuperAdmin ? 'Platforma administratoru' : jobTitleLabels[me.jobTitle] ?? 'İşçi'}'),
            isThreeLine: true,
            trailing: const Icon(Icons.settings_outlined),
            onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => ProfileScreen(session: session))),
          ),
        ),
        const SizedBox(height: 12),
        if (me.isOwner)
        Card(
          child: ListTile(
            leading: const LeadingIcon(Icons.workspace_premium_outlined),
            title: const Text('Abunəlik'),
            subtitle: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(sub == null
                  ? 'Məlumat yoxdur'
                  : sub.active
                      ? '${sub.planName ?? ''} · bitmə: ${formatDate(sub.endDate)}'
                      : 'Aktiv deyil'),
              if (sub?.expiresAt != null) CountdownText(expiresAt: sub!.expiresAt),
            ]),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => SubscriptionScreen(session: session))),
          ),
        ),
        if (me.isOwner && sub != null && sub.renewalReminder)
          Padding(
            padding: const EdgeInsets.only(top: 12),
            child: ErrorBanner('Abunəliyinizin müddəti ${sub.daysRemaining} gün sonra bitir. Abunəlik bölməsindən yeniləyin.'),
          ),
        if (me.isOwner)
          Card(
          child: ListTile(
            leading: const LeadingIcon(Icons.auto_awesome),
            title: const Text('Köməkçi (AI)'),
            subtitle: const Text('Mağazanız haqqında adi dillə soruşun'),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => AssistantScreen(session: session))),
          ),
        ),
        if (me.isOwner && (!me.lockedModules.contains('POCKET') || me.lockedFor('POCKET')))
          Card(
            child: ListTile(
              leading: const LeadingIcon(Icons.account_balance_wallet),
              title: const Text('Cib pulu'),
              subtitle: const Text('Cibə qoyduğum və xərclədiyim pul, gün sonu qalıq'),
              trailing: me.lockedFor('POCKET') ? const Icon(Icons.lock_outline, color: gold) : const Icon(Icons.chevron_right),
              onTap: () => Navigator.of(context).push(MaterialPageRoute(
                  builder: (_) => me.lockedFor('POCKET') ? SubscriptionScreen(session: session) : PocketScreen(session: session))),
            ),
          ),
        if (me.can('REPORTS') || me.lockedFor('REPORTS'))
          Card(
            child: ListTile(
              leading: const LeadingIcon(Icons.insights_outlined),
              title: const Text('Hesabat'),
              subtitle: const Text('Satış, mənfəət, ən çox satılan məhsullar'),
              trailing: me.lockedFor('REPORTS') ? const Icon(Icons.lock_outline, color: gold) : const Icon(Icons.chevron_right),
              onTap: () => Navigator.of(context).push(MaterialPageRoute(
                  builder: (_) => me.lockedFor('REPORTS') ? SubscriptionScreen(session: session) : ReportsScreen(session: session))),
            ),
          ),
        if (me.can('SALES') || me.lockedFor('SALES'))
          Card(
            child: ListTile(
              leading: const LeadingIcon(Icons.point_of_sale),
              title: const Text('Satış'),
              subtitle: const Text('Yeni satış, çek, qaytarma, ləğv'),
              trailing: me.lockedFor('SALES') ? const Icon(Icons.lock_outline, color: gold) : const Icon(Icons.chevron_right),
              onTap: () => Navigator.of(context).push(MaterialPageRoute(
                  builder: (_) => me.lockedFor('SALES') ? SubscriptionScreen(session: session) : SalesScreen(session: session))),
            ),
          ),
        if (me.can('SALES') || me.jobTitle == 'COURIER')
          Card(
            child: ListTile(
              leading: const LeadingIcon(Icons.local_shipping_outlined),
              title: Text(me.can('SALES') ? 'Çatdırılma' : 'Mənim çatdırılmalarım'),
              subtitle: const Text('Kuryerə ver, statusu izlə, müştəriyə link'),
              trailing: const Icon(Icons.chevron_right),
              onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => DeliveriesScreen(session: session))),
            ),
          ),
        if (me.can('INVENTORY') || me.can('SALES') || me.lockedFor('INVENTORY'))
          Card(
            child: ListTile(
              leading: const LeadingIcon(Icons.inventory_2_outlined),
              title: const Text('Anbar'),
              subtitle: const Text('Məhsullar, qalıq, giriş / çıxış'),
              trailing: me.lockedFor('INVENTORY') ? const Icon(Icons.lock_outline, color: gold) : const Icon(Icons.chevron_right),
              onTap: () => Navigator.of(context).push(MaterialPageRoute(
                  builder: (_) => me.lockedFor('INVENTORY') ? SubscriptionScreen(session: session) : InventoryScreen(session: session))),
            ),
          ),
        if (me.can('CASH') || me.lockedFor('CASH'))
          Card(
            child: ListTile(
              leading: const LeadingIcon(Icons.account_balance_wallet_outlined),
              title: const Text('Kassa və bank'),
              subtitle: const Text('Balans, mədaxil, məxaric, köçürmə, gün sonu'),
              trailing: me.lockedFor('CASH') ? const Icon(Icons.lock_outline, color: gold) : const Icon(Icons.chevron_right),
              onTap: () => Navigator.of(context).push(MaterialPageRoute(
                  builder: (_) => me.lockedFor('CASH') ? SubscriptionScreen(session: session) : CashScreen(session: session))),
            ),
          ),
        if (me.can('EXPENSES') || me.lockedFor('EXPENSES'))
          Card(
            child: ListTile(
              leading: const LeadingIcon(Icons.receipt_long_outlined),
              title: const Text('Xərclər'),
              subtitle: const Text('Xərc, təkrarlanan xərc, büdcə'),
              trailing: me.lockedFor('EXPENSES') ? const Icon(Icons.lock_outline, color: gold) : const Icon(Icons.chevron_right),
              onTap: () => Navigator.of(context).push(MaterialPageRoute(
                  builder: (_) => me.lockedFor('EXPENSES') ? SubscriptionScreen(session: session) : ExpensesScreen(session: session))),
            ),
          ),
        if (me.isOwner)
          Card(
            child: ListTile(
              leading: const LeadingIcon(Icons.badge_outlined),
              title: const Text('İşçilər'),
              subtitle: const Text('Əlavə et, icazələr, şifrə sıfırlama'),
              trailing: me.lockedFor('EMPLOYEES') ? const Icon(Icons.lock_outline, color: gold) : const Icon(Icons.chevron_right),
              onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => me.lockedFor('EMPLOYEES') ? SubscriptionScreen(session: session) : EmployeesScreen(session: session))),
            ),
          ),
        if (me.can('CUSTOMER_DEBTS'))
          Card(
            child: ListTile(
              leading: const LeadingIcon(Icons.notifications_active_outlined),
              title: const Text('Borc xatırlatmaları'),
              subtitle: const Text('Kimə xatırlatmaq lazımdır — bir toxunuşla WhatsApp / SMS'),
              trailing: const Icon(Icons.chevron_right),
              onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => RemindersScreen(session: session))),
            ),
          ),
        if (me.can('CUSTOMER_DEBTS'))
          Card(
            child: ListTile(
              leading: const LeadingIcon(Icons.people_alt_outlined),
              title: const Text('Müştərilər'),
              subtitle: const Text('Əlavə et, redaktə et, axtar'),
              trailing: const Icon(Icons.chevron_right),
              onTap: () => Navigator.of(context)
                  .push(MaterialPageRoute(builder: (_) => PartiesScreen(session: session, isCustomer: true))),
            ),
          ),
        if (me.can('COMPANY_RECEIVABLES') || me.can('COMPANY_PAYABLES'))
          Card(
            child: ListTile(
              leading: const LeadingIcon(Icons.business_outlined),
              title: const Text('Tədarükçülər'),
              subtitle: const Text('Əlavə et, redaktə et, axtar'),
              trailing: const Icon(Icons.chevron_right),
              onTap: () => Navigator.of(context)
                  .push(MaterialPageRoute(builder: (_) => PartiesScreen(session: session, isCustomer: false))),
            ),
          ),
        if (!me.isSuperAdmin && !me.isSupportAdmin)
          Card(
            child: ListTile(
              leading: const LeadingIcon(Icons.schedule),
              title: const Text('Davamiyyət'),
              subtitle: Text(me.isOwner ? 'Kim neçədə gəlib-gedib, gecikmələr, iş saatı' : 'Gəldim / Getdim'),
              trailing: const Icon(Icons.chevron_right),
              onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => AttendanceScreen(session: session))),
            ),
          ),
        Card(
          child: ListTile(
            leading: const LeadingIcon(Icons.notifications_none),
            title: const Text('Bildirişlər'),
            trailing: const UnreadNotificationsBadge(),
            onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => NotificationsScreen(session: session))),
          ),
        ),
        Card(
          child: ListTile(
            leading: const LeadingIcon(Icons.forum_outlined),
            title: const Text('Kömək və dəstək'),
            subtitle: const Text('Sualınızı yazın — HesabPro komandası cavab verir'),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => SupportScreen(session: session))),
          ),
        ),
        Card(
          child: ListTile(
            leading: const LeadingIcon(Icons.support_agent),
            title: const Text('Əlaqə'),
            subtitle: const Text('Dəstək: WhatsApp, zəng'),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => ContactScreen(session: session))),
          ),
        ),
        const SizedBox(height: 24),
        OutlinedButton.icon(
          onPressed: session.logout,
          icon: const Icon(Icons.logout),
          label: const Text('Çıxış'),
        ),
        const SizedBox(height: 8),
        Center(
          child: TextButton(
            onPressed: () => launchUrl(Uri.parse('https://hesabpro.cloud/mexfilik'), mode: LaunchMode.externalApplication),
            child: const Text('Məxfilik siyasəti'),
          ),
        ),
      ]),
    );
  }
}

/// Live subscription counter: green normally, red when expired or fewer than 7 days remain.
class CountdownText extends StatefulWidget {
  const CountdownText({super.key, required this.expiresAt, this.fontSize = 13, this.emptyText = '—'});

  final DateTime? expiresAt;
  final double fontSize;
  final String emptyText;

  @override
  State<CountdownText> createState() => _CountdownTextState();
}

class _CountdownTextState extends State<CountdownText> {
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _timer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = Countdown.of(widget.expiresAt, DateTime.now());
    if (c == null) {
      return Text(widget.emptyText, style: TextStyle(color: Colors.grey.shade600, fontSize: widget.fontSize));
    }
    final color = c.warning ? Colors.red.shade700 : Colors.green.shade700;
    return Row(mainAxisSize: MainAxisSize.min, children: [
      Icon(c.warning ? Icons.warning_amber_rounded : Icons.timer_outlined, size: widget.fontSize + 3, color: color),
      const SizedBox(width: 4),
      Text(c.text,
          style: TextStyle(
            color: color,
            fontSize: widget.fontSize,
            fontWeight: c.warning ? FontWeight.w700 : FontWeight.w500,
            fontFeatures: const [FontFeature.tabularFigures()],
          )),
    ]);
  }
}
