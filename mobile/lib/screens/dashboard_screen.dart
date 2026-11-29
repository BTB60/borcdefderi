import 'package:flutter/material.dart';

import '../format.dart';
import '../models/models.dart';
import '../state/session.dart';
import '../theme.dart';
import 'cash_screen.dart';
import 'ad_stories.dart';
import 'announcements.dart';
import 'common.dart';
import 'day_summary.dart';
import 'swipe_actions.dart';
import 'expenses_screen.dart';
import 'finance_cards.dart';
import 'inventory_screen.dart';
import 'notifications_screen.dart';
import 'payment_edit_sheet.dart';
import 'pocket_screen.dart';
import 'reports_screen.dart';
import 'sales_screen.dart';

class DashboardScreen extends StatefulWidget {
  const DashboardScreen({super.key, required this.session});

  final Session session;

  @override
  State<DashboardScreen> createState() => _DashboardScreenState();
}

class _DashboardScreenState extends State<DashboardScreen> {
  late Future<Map<String, dynamic>> _data;
  final _cards = GlobalKey<FinanceCardsState>();
  final _pocket = GlobalKey<PocketCardState>();

  @override
  void initState() {
    super.initState();
    _load();
  }

  void _load() {
    _data = widget.session.api.get('/api/dashboard').then((j) => j as Map<String, dynamic>);
  }

  Future<void> _refresh() async {
    _cards.currentState?.reload();
    _pocket.currentState?.reload();
    setState(_load);
    await _data;
  }


  /// Owner only: edit or cancel a recent payment, then refresh the dashboard.
  Future<void> _paymentActions(Payment p, [String? action]) async {
    final changed = await showPaymentActions(context, widget.session, p, action: action);
    if (changed == null || !mounted) return;
    ScaffoldMessenger.of(context)
        .showSnackBar(SnackBar(content: Text(changed.isVoided ? 'Ödəniş ləğv edildi' : 'Ödəniş düzəldildi')));
    await _refresh();
  }
  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        titleSpacing: 20,
        title: Row(children: [
          Container(
            width: 38,
            height: 38,
            decoration: BoxDecoration(color: navy, borderRadius: BorderRadius.circular(13)),
            alignment: Alignment.center,
            child: const Icon(Icons.account_balance_wallet_rounded, color: gold, size: 20),
          ),
          const SizedBox(width: 11),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(widget.session.me?.storeName ?? 'HesabPro', maxLines: 1, overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800, color: navy)),
              Text('İdarəetmə paneli', style: TextStyle(fontSize: 11, color: Colors.blueGrey.shade500)),
            ]),
          ),
        ]),
        actions: [
          IconButton(
            tooltip: 'Gün sonu hesabatı',
            icon: const Icon(Icons.summarize_outlined),
            onPressed: () => showDaySummary(context, widget.session),
          ),
          IconButton(
            tooltip: 'Bildirişlər',
            icon: const Icon(Icons.notifications_none_rounded),
            onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => NotificationsScreen(session: widget.session))),
          ),
          const SizedBox(width: 6),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: _refresh,
        child: FutureBuilder<Map<String, dynamic>>(
          future: _data,
          builder: (context, snap) {
            if (snap.hasError) {
              return ListView(children: [Padding(padding: const EdgeInsets.all(16), child: ErrorBanner(errorMessage(snap.error!)))]);
            }
            if (!snap.hasData) return const Center(child: CircularProgressIndicator());
            final s = DashboardSummary.fromJson(snap.data!['summary'] as Map<String, dynamic>);
            final recent = (snap.data!['recentTransactions'] as List).map((e) => Payment.fromJson(e as Map<String, dynamic>)).toList();
            return ListView(
              padding: const EdgeInsets.fromLTRB(18, 10, 18, 28),
              children: [
                _WelcomeHeader(name: widget.session.me?.fullName ?? ''),
                AdStoriesBar(session: widget.session),
                AnnouncementBanner(session: widget.session),
                _QuickActions(session: widget.session),
                // Cib pulu is the owner's own money: employees don't see it
                if (widget.session.me?.isOwner ?? false) PocketCard(key: _pocket, session: widget.session),
                FinanceCards(key: _cards, session: widget.session),
                const SizedBox(height: 22),
                const _SectionHeading(title: 'Alınan ödənişlər', subtitle: 'Maliyyə xülasəsi'),
                const SizedBox(height: 8),
                Row(children: [
                  Expanded(child: StatTile(label: 'Bu gün', value: formatMoney(s.todayTotal))),
                  const SizedBox(width: 12),
                  Expanded(child: StatTile(label: 'Bu ay', value: formatMoney(s.monthTotal))),
                ]),
                const SizedBox(height: 12),
                Row(children: [
                  Expanded(child: _MiniCard(label: 'Nağd (cəmi)', value: formatMoney(s.cashReceived))),
                  const SizedBox(width: 12),
                  Expanded(child: _MiniCard(label: 'Kart (cəmi)', value: formatMoney(s.cardReceived))),
                  const SizedBox(width: 12),
                  Expanded(child: _MiniCard(label: 'Köçürmə/digər', value: formatMoney(s.otherReceived))),
                ]),
                const SizedBox(height: 24),
                const _SectionHeading(title: 'Son əməliyyatlar', subtitle: 'Ən son daxil olan ödənişlər'),
                const SizedBox(height: 8),
                if (recent.isEmpty)
                  const EmptyState(title: 'Hələ ödəniş yoxdur')
                else
                  Column(
                    children: [
                      for (final p in recent)
                        Card(
                          clipBehavior: Clip.antiAlias,
                          child: SwipeActions(
                            actions: [
                              if (widget.session.me!.mayChange(p.recordedBy) && !p.isVoided) ...[
                                SwipeAction.edit(() => _paymentActions(p, 'edit')),
                                SwipeAction.delete(() => _paymentActions(p, 'cancel')),
                              ],
                            ],
                            child: ListTile(
                            title: Text(p.partyName),
                            subtitle: Text('${formatDateTime(p.paidAt)} · ${methodLabels[p.paymentMethod]}'),
                            trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                              Text(formatMoney(p.amount), style: TextStyle(fontWeight: FontWeight.w700, color: Colors.green.shade700)),
                              if (widget.session.me!.mayChange(p.recordedBy) && !p.isVoided)
                                IconButton(
                                  tooltip: 'Düzəlt / ləğv et',
                                  icon: const Icon(Icons.more_vert),
                                  onPressed: () => _paymentActions(p),
                                ),
                            ]),
                            onTap: widget.session.me!.mayChange(p.recordedBy) && !p.isVoided ? () => _paymentActions(p) : null,
                          ),
                          ),
                        ),
                    ],
                  ),
              ],
            );
          },
        ),
      ),
    );
  }
}

class _WelcomeHeader extends StatelessWidget {
  const _WelcomeHeader({required this.name});

  final String name;

  @override
  Widget build(BuildContext context) {
    final hour = DateTime.now().hour;
    final greeting = hour < 12 ? 'Sabahınız xeyir' : hour < 18 ? 'Gününüz xoş keçsin' : 'Axşamınız xeyir';
    final firstName = name.trim().split(RegExp(r'\s+')).first;
    return Padding(
      padding: const EdgeInsets.fromLTRB(2, 10, 2, 18),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(greeting, style: TextStyle(color: Colors.blueGrey.shade500, fontSize: 13, fontWeight: FontWeight.w600)),
        const SizedBox(height: 3),
        Text(firstName.isEmpty ? 'Xoş gəlmisiniz' : firstName,
            style: const TextStyle(color: navy, fontSize: 25, fontWeight: FontWeight.w800, letterSpacing: -0.5)),
        const SizedBox(height: 4),
        Text(formatDate(DateTime.now()), style: TextStyle(color: Colors.blueGrey.shade400, fontSize: 12)),
      ]),
    );
  }
}

class _SectionHeading extends StatelessWidget {
  const _SectionHeading({required this.title, required this.subtitle});

  final String title;
  final String subtitle;

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(title, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: navy)),
        const SizedBox(height: 2),
        Text(subtitle, style: TextStyle(fontSize: 12, color: Colors.blueGrey.shade500)),
      ]);
}

/// Shortcuts to the ERP sections (also listed under "Daha"), filtered by the user's permissions.
class _QuickActions extends StatelessWidget {
  const _QuickActions({required this.session});

  final Session session;

  @override
  Widget build(BuildContext context) {
    final me = session.me!;
    final items = <({String label, IconData icon, Widget Function() page})>[
      if (me.can('REPORTS')) (label: 'Hesabat', icon: Icons.insights_outlined, page: () => ReportsScreen(session: session)),
      if (me.can('SALES')) (label: 'Satış', icon: Icons.point_of_sale, page: () => SalesScreen(session: session)),
      if (me.can('INVENTORY') || me.can('SALES'))
        (label: 'Anbar', icon: Icons.inventory_2_outlined, page: () => InventoryScreen(session: session)),
      if (me.can('CASH')) (label: 'Kassa', icon: Icons.account_balance_wallet_outlined, page: () => CashScreen(session: session)),
      if (me.can('EXPENSES')) (label: 'Xərclər', icon: Icons.receipt_long_outlined, page: () => ExpensesScreen(session: session)),
    ];
    if (items.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(bottom: 20),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        const _SectionHeading(title: 'Sürətli keçid', subtitle: 'Ən çox istifadə etdiyiniz bölmələr'),
        const SizedBox(height: 12),
        SizedBox(
          height: 88,
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            itemCount: items.length,
            separatorBuilder: (_, __) => const SizedBox(width: 10),
            itemBuilder: (context, index) {
              final item = items[index];
              return SizedBox(
                width: 82,
                child: Material(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(18),
                  child: InkWell(
                    borderRadius: BorderRadius.circular(18),
                    onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => item.page())),
                    child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                      Container(
                        width: 42,
                        height: 42,
                        decoration: BoxDecoration(color: navy.withValues(alpha: 0.07), borderRadius: BorderRadius.circular(14)),
                        child: Icon(item.icon, color: navy, size: 21),
                      ),
                      const SizedBox(height: 6),
                      Text(item.label, maxLines: 1, overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: navy)),
                    ]),
                  ),
                ),
              );
            },
          ),
        ),
      ]),
    );
  }
}

class _MiniCard extends StatelessWidget {
  const _MiniCard({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) => Card(
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(label, style: TextStyle(color: Colors.grey.shade600, fontSize: 12)),
              const SizedBox(height: 4),
              FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerLeft, child: Text(value, style: const TextStyle(fontWeight: FontWeight.w700))),
            ],
          ),
        ),
      );
}
