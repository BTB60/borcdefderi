import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:share_plus/share_plus.dart';
import 'package:url_launcher/url_launcher.dart';

import '../format.dart';
import '../whatsapp.dart';
import '../models/models.dart';
import '../state/session.dart';
import '../theme.dart';
import 'common.dart';
import 'swipe_actions.dart';
import 'debt_edit_sheet.dart';
import 'debt_increase_sheet.dart';
import 'finance_cards.dart' show pickParty;
import 'payment_edit_sheet.dart';
import 'party_profile_screen.dart';
import 'parties_screen.dart';
import 'reminders_screen.dart';

const _sectionPermission = {
  'CUSTOMER_DEBT': 'CUSTOMER_DEBTS',
  'COMPANY_RECEIVABLE': 'COMPANY_RECEIVABLES',
  'COMPANY_PAYABLE': 'COMPANY_PAYABLES',
};

/// Short tab names of the three sections.
const _sectionTabs = {
  'CUSTOMER_DEBT': 'Müştərilər',
  'COMPANY_RECEIVABLE': 'Alacaq',
  'COMPANY_PAYABLE': 'Borcumuz',
};

/// What the big total in the header means, per section.
const _sectionTotalLabels = {
  'CUSTOMER_DEBT': 'Ümumi qalıq · müştərilər bizə borcludur',
  'COMPANY_RECEIVABLE': 'Ümumi qalıq · tədarükçülər bizə borcludur',
  'COMPANY_PAYABLE': 'Ümumi qalıq · bizim tədarükçülərə borcumuz',
};

// Colours of the debts screens (navy / gold come from the theme).
const _muted = Color(0xFF5B6478);
const _line = Color(0xFFE8ECF3);
const _red = Color(0xFFB42318);
const _redBg = Color(0xFFFFF1F0);
const _green = Color(0xFF1F7A3A);
const _greenBg = Color(0xFFE7F6EC);
const _blue = Color(0xFF2B4C9B);
const _blueBg = Color(0xFFEAF0FF);
const _headerMuted = Color(0xFFAEB8CF);

DateTime _today() {
  final n = DateTime.now();
  return DateTime(n.year, n.month, n.day);
}

/// Days a debt is past its "son ödəmə" date (0 when it is not overdue, paid, or has no due date).
int overdueDays(Debt d) {
  if (d.isPaid || d.dueDate == null || d.remainingAmount <= 0) return 0;
  final due = DateTime(d.dueDate!.year, d.dueDate!.month, d.dueDate!.day);
  final days = _today().difference(due).inDays;
  return days > 0 ? days : 0;
}

String _initials(String name) {
  final parts = name.trim().split(RegExp(r'\s+')).where((p) => p.isNotEmpty).toList();
  if (parts.isEmpty) return '?';
  final first = parts.first.characters.first;
  final second = parts.length > 1 ? parts[1].characters.first : '';
  return (first + second).toUpperCase();
}

const _avatarColors = [
  (Color(0xFFEAF0FF), Color(0xFF2B4C9B)),
  (Color(0xFFFFF4E0), Color(0xFF8A5300)),
  (Color(0xFFE7F6EC), Color(0xFF1F7A3A)),
  (Color(0xFFF3E8FF), Color(0xFF6B2FA8)),
  (Color(0xFFFFEDEB), Color(0xFFA12C22)),
];

class _Avatar extends StatelessWidget {
  const _Avatar(this.name);

  final String name;

  @override
  Widget build(BuildContext context) {
    final c = _avatarColors[name.hashCode.abs() % _avatarColors.length];
    return Container(
      width: 42,
      height: 42,
      alignment: Alignment.center,
      decoration: BoxDecoration(color: c.$1, borderRadius: BorderRadius.circular(14)),
      child: Text(_initials(name), style: TextStyle(color: c.$2, fontWeight: FontWeight.w700, fontSize: 14)),
    );
  }
}

class _Pill extends StatelessWidget {
  const _Pill(this.text, {required this.bg, required this.fg, this.onTap});

  final String text;
  final Color bg;
  final Color fg;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final pill = Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(999)),
      child: Text(text, style: TextStyle(color: fg, fontSize: 12, fontWeight: FontWeight.w600)),
    );
    return onTap == null ? pill : InkWell(borderRadius: BorderRadius.circular(999), onTap: onTap, child: pill);
  }
}

/// Thin paid / total bar.
class _ProgressBar extends StatelessWidget {
  const _ProgressBar({required this.value, required this.color, this.background = const Color(0xFFEEF1F6), this.height = 5});

  final double value;
  final Color color;
  final Color background;
  final double height;

  @override
  Widget build(BuildContext context) => ClipRRect(
        borderRadius: BorderRadius.circular(999),
        child: LinearProgressIndicator(
          value: value.clamp(0.0, 1.0),
          minHeight: height,
          backgroundColor: background,
          valueColor: AlwaysStoppedAnimation(color),
        ),
      );
}

/// Entry point of the "Borclar" tab: the three sections (by permission) as tabs in one screen.
class DebtSectionsScreen extends StatefulWidget {
  const DebtSectionsScreen({super.key, required this.session});

  final Session session;

  @override
  State<DebtSectionsScreen> createState() => _DebtSectionsScreenState();
}

class _DebtSectionsScreenState extends State<DebtSectionsScreen> {
  late final List<String> _sections =
      _sectionPermission.entries.where((e) => widget.session.me!.can(e.value)).map((e) => e.key).toList();
  late String? _type = _sections.isEmpty ? null : _sections.first;

  @override
  Widget build(BuildContext context) {
    if (_type == null) {
      return Scaffold(
        appBar: AppBar(title: const Text('Borclar')),
        body: const EmptyState(title: 'Bu modullar üçün icazəniz yoxdur', text: 'Mağaza sahibindən icazə tələb edin.'),
      );
    }
    return DebtListView(
      key: ValueKey(_type),
      session: widget.session,
      debtType: _type!,
      sections: _sections,
      onSection: (t) => setState(() => _type = t),
    );
  }
}

/// One section's list, opened directly (e.g. from another screen) with its own back button.
class DebtListScreen extends StatelessWidget {
  const DebtListScreen({super.key, required this.session, required this.debtType});

  final Session session;
  final String debtType;

  @override
  Widget build(BuildContext context) => DebtListView(session: session, debtType: debtType, sections: [debtType]);
}

class DebtListView extends StatefulWidget {
  const DebtListView({super.key, required this.session, required this.debtType, required this.sections, this.onSection});

  final Session session;
  final String debtType;
  final List<String> sections;
  final ValueChanged<String>? onSection;

  @override
  State<DebtListView> createState() => _DebtListViewState();
}

class _DebtListViewState extends State<DebtListView> {
  final _search = TextEditingController();
  Timer? _debounce;
  String _status = '';
  String _query = '';
  late Future<DebtPage> _page;
  late Future<DebtPage> _summary;
  late Future<DebtPage> _overdue;

  @override
  void initState() {
    super.initState();
    _page = _fetch();
    _loadSummary();
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _search.dispose();
    super.dispose();
  }

  Future<DebtPage> _get(Map<String, String> extra) => widget.session.api
      .get('/api/debts', query: {'type': widget.debtType, ...extra})
      .then((j) => DebtPage.fromJson(j as Map<String, dynamic>));

  Future<DebtPage> _fetch() {
    final query = <String, String>{'size': '100'};
    if (_status.isNotEmpty) query['status'] = _status;
    if (_query.trim().isNotEmpty) query['q'] = _query.trim();
    return _get(query);
  }

  /// Header figures: the whole section and its overdue part, whatever the filter below.
  void _loadSummary() {
    _summary = _get({'size': '1'});
    _overdue = _get({'size': '1', 'status': 'OVERDUE'});
  }

  void _reload() => setState(() => _page = _fetch());

  void _reloadAll() => setState(() {
        _page = _fetch();
        _loadSummary();
      });

  void _setStatus(String s) {
    _status = s;
    _reload();
  }

  Future<void> _addDebt() async {
    final created = await Navigator.of(context).push<bool>(MaterialPageRoute(
      builder: (_) => AddDebtScreen(session: widget.session, debtType: widget.debtType),
    ));
    if (created == true) _reloadAll();
  }

  Future<void> _open(Debt d) async {
    final changed = await Navigator.of(context).push<bool>(MaterialPageRoute(
      builder: (_) => DebtDetailScreen(session: widget.session, debt: d),
    ));
    if (changed == true) _reloadAll();
  }

  @override
  Widget build(BuildContext context) {
    final canWrite = widget.session.me!.can(_sectionPermission[widget.debtType]!);
    final canPop = Navigator.of(context).canPop();
    return Scaffold(
      floatingActionButton: canWrite
          ? FloatingActionButton.extended(
              backgroundColor: gold,
              foregroundColor: navy,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
              onPressed: _addDebt,
              icon: const Icon(Icons.add),
              label: const Text('Yeni borc', style: TextStyle(fontWeight: FontWeight.w700)),
            )
          : null,
      body: AnnotatedRegion<SystemUiOverlayStyle>(
        value: SystemUiOverlayStyle.light,
        child: RefreshIndicator(
          onRefresh: () async => _reloadAll(),
          child: CustomScrollView(
            physics: const AlwaysScrollableScrollPhysics(),
            slivers: [
              SliverToBoxAdapter(child: _header(context, canPop)),
              SliverToBoxAdapter(child: _searchAndFilters()),
              FutureBuilder<DebtPage>(
                future: _page,
                builder: (context, snap) {
                  if (snap.hasError) {
                    return SliverPadding(
                        padding: const EdgeInsets.all(16), sliver: SliverToBoxAdapter(child: ErrorBanner(errorMessage(snap.error!))));
                  }
                  if (!snap.hasData) {
                    return const SliverToBoxAdapter(
                        child: Padding(padding: EdgeInsets.all(32), child: Center(child: CircularProgressIndicator())));
                  }
                  final page = snap.data!;
                  final filtered = _status.isNotEmpty || _query.trim().isNotEmpty;
                  return SliverPadding(
                    padding: const EdgeInsets.fromLTRB(16, 4, 16, 96),
                    sliver: SliverList.list(children: [
                      if (filtered)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 8, left: 4),
                          child: Text('${page.total} qeyd · qalıq ${formatMoney(page.totals.remaining)}',
                              style: const TextStyle(color: _muted, fontSize: 12, fontWeight: FontWeight.w600)),
                        ),
                      if (page.items.isEmpty)
                        const EmptyState(title: 'Qeyd tapılmadı', text: 'Filtri dəyişin və ya yeni borc əlavə edin.')
                      else
                        for (final d in page.items)
                          Padding(padding: const EdgeInsets.only(bottom: 10), child: _DebtRow(debt: d, onTap: () => _open(d))),
                    ]),
                  );
                },
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _header(BuildContext context, bool canPop) {
    final top = MediaQuery.of(context).padding.top;
    return Container(
      padding: EdgeInsets.fromLTRB(20, top + 12, 20, 22),
      decoration: const BoxDecoration(color: navy, borderRadius: BorderRadius.vertical(bottom: Radius.circular(28))),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          if (canPop)
            IconButton(
              padding: EdgeInsets.zero,
              icon: const Icon(Icons.arrow_back, color: Colors.white),
              onPressed: () => Navigator.of(context).maybePop(),
            ),
          Expanded(
            child: Text(widget.sections.length > 1 ? 'Borclar' : debtSectionTitles[widget.debtType]!,
                style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w800, color: Colors.white)),
          ),
          if (widget.debtType != 'COMPANY_PAYABLE')
            IconButton(
              tooltip: 'Borc xatırlatmaları',
              style: IconButton.styleFrom(
                  backgroundColor: Colors.white.withValues(alpha: 0.08),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14))),
              icon: const Icon(Icons.notifications_none_rounded, color: gold),
              onPressed: () => Navigator.of(context)
                  .push(MaterialPageRoute(builder: (_) => RemindersScreen(session: widget.session))),
            ),
        ]),
        if (widget.sections.length > 1) ...[
          const SizedBox(height: 14),
          Container(
            padding: const EdgeInsets.all(4),
            decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.08), borderRadius: BorderRadius.circular(14)),
            child: Row(children: [
              for (final s in widget.sections)
                Expanded(
                  child: InkWell(
                    borderRadius: BorderRadius.circular(10),
                    onTap: s == widget.debtType ? null : () => widget.onSection?.call(s),
                    child: Container(
                      height: 38,
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                          color: s == widget.debtType ? gold : Colors.transparent, borderRadius: BorderRadius.circular(10)),
                      child: Text(_sectionTabs[s]!,
                          style: TextStyle(
                              fontSize: 13,
                              fontWeight: s == widget.debtType ? FontWeight.w700 : FontWeight.w600,
                              color: s == widget.debtType ? navy : const Color(0xFFC9D1E3))),
                    ),
                  ),
                ),
            ]),
          ),
        ],
        const SizedBox(height: 16),
        Text(_sectionTotalLabels[widget.debtType]!, style: const TextStyle(fontSize: 13, color: _headerMuted)),
        const SizedBox(height: 4),
        FutureBuilder<DebtPage>(
          future: _summary,
          builder: (context, snap) {
            final s = snap.data;
            return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              FittedBox(
                fit: BoxFit.scaleDown,
                alignment: Alignment.centerLeft,
                child: Text(s == null ? '…' : formatMoney(s.totals.remaining),
                    style: const TextStyle(fontSize: 34, fontWeight: FontWeight.w800, color: gold, letterSpacing: -1)),
              ),
              const SizedBox(height: 10),
              Wrap(spacing: 8, runSpacing: 8, children: [
                if (s != null) ...[
                  _Pill('Ödənilib ${formatMoney(s.totals.paid)}', bg: Colors.white.withValues(alpha: 0.10), fg: Colors.white),
                  _Pill('${s.total} qeyd', bg: Colors.white.withValues(alpha: 0.10), fg: Colors.white),
                ],
                FutureBuilder<DebtPage>(
                  future: _overdue,
                  builder: (context, o) {
                    final late = o.data;
                    if (late == null || late.total == 0) return const SizedBox.shrink();
                    return _Pill(
                      '${late.total} gecikmiş · ${formatMoney(late.totals.remaining)}',
                      bg: const Color(0x38EF5350),
                      fg: const Color(0xFFFFD7D2),
                      onTap: () => _setStatus('OVERDUE'),
                    );
                  },
                ),
              ]),
            ]);
          },
        ),
      ]),
    );
  }

  Widget _searchAndFilters() {
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        TextField(
          controller: _search,
          textInputAction: TextInputAction.search,
          decoration: InputDecoration(
            hintText: 'Ad, telefon və ya təsvir üzrə axtar',
            prefixIcon: const Icon(Icons.search, color: _muted),
            enabledBorder: BoxInputBorder(borderSide: const BorderSide(color: Color(0xFFE3E7EF)), radius: 14),
            focusedBorder: const BoxInputBorder(borderSide: BorderSide(color: gold, width: 2), radius: 14),
            suffixIcon: _query.isEmpty
                ? null
                : IconButton(
                    icon: const Icon(Icons.clear),
                    onPressed: () {
                      _search.clear();
                      _query = '';
                      _reload();
                    }),
          ),
          // the list follows the box from the first letter
          onChanged: (v) {
            _debounce?.cancel();
            _debounce = Timer(const Duration(milliseconds: 350), () {
              if (!mounted || v == _query) return;
              _query = v;
              _reload();
            });
          },
          onSubmitted: (v) {
            _debounce?.cancel();
            _query = v;
            _reload();
          },
        ),
        const SizedBox(height: 12),
        SizedBox(
          height: 36,
          child: ListView(
            scrollDirection: Axis.horizontal,
            children: [
              for (final f in const [
                ('', 'Hamısı'),
                ('OVERDUE', 'Gecikmiş'),
                ('UNPAID', 'Ödənilməmiş'),
                ('PARTIAL', 'Qismən'),
                ('OPEN', 'Açıq'),
                ('PAID', 'Ödənilib'),
              ])
                Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: _FilterChip(
                    label: f.$2,
                    selected: _status == f.$1,
                    danger: f.$1 == 'OVERDUE',
                    onTap: () => _setStatus(f.$1),
                  ),
                ),
            ],
          ),
        ),
      ]),
    );
  }
}

class _FilterChip extends StatelessWidget {
  const _FilterChip({required this.label, required this.selected, required this.onTap, this.danger = false});

  final String label;
  final bool selected;
  final bool danger;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final bg = selected ? (danger ? _red : navy) : (danger ? _redBg : Colors.white);
    final fg = selected ? Colors.white : (danger ? _red : const Color(0xFF3B4560));
    final border = selected ? bg : (danger ? const Color(0xFFF3C4C0) : const Color(0xFFE3E7EF));
    return Material(
      color: bg,
      shape: StadiumBorder(side: BorderSide(color: border)),
      child: InkWell(
        customBorder: const StadiumBorder(),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 14),
          child: Center(child: Text(label, style: TextStyle(color: fg, fontSize: 13, fontWeight: FontWeight.w600))),
        ),
      ),
    );
  }
}

/// One debt in the list: initials, name, date · description, remaining, status / overdue badge and a paid bar.
class _DebtRow extends StatelessWidget {
  const _DebtRow({required this.debt, required this.onTap});

  final Debt debt;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final d = debt;
    final late = overdueDays(d);
    final (badge, badgeBg, badgeFg) = late > 0
        ? ('$late gün gecikir', _redBg, _red)
        : switch (d.status) {
            'PAID' => ('Ödənilib', _greenBg, _green),
            'PARTIAL' => ('Qismən', const Color(0xFFFFF4E0), const Color(0xFF9A5B00)),
            _ => (debtStatusLabels[d.status] ?? d.status, const Color(0xFFEEF1F6), const Color(0xFF3B4560)),
          };
    final amountColor = d.isPaid ? _green : late > 0 ? _red : navy;
    final barColor = d.isPaid ? const Color(0xFF2E9E55) : late > 0 ? const Color(0xFFE5534B) : gold;
    final paidShare = d.amount <= 0 ? (d.isPaid ? 1.0 : 0.0) : d.paidAmount / d.amount;
    return Material(
      color: Colors.white,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18), side: const BorderSide(color: _line)),
      child: InkWell(
        borderRadius: BorderRadius.circular(18),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
          child: Column(children: [
            Row(children: [
              _Avatar(d.partyName),
              const SizedBox(width: 12),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(d.partyName,
                      maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15)),
                  const SizedBox(height: 2),
                  Text('${formatDate(d.debtDate)}${d.description == null ? '' : ' · ${d.description}'}',
                      maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: _muted)),
                ]),
              ),
              const SizedBox(width: 8),
              Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
                Text(formatMoney(d.remainingAmount), style: TextStyle(fontWeight: FontWeight.w800, fontSize: 15, color: amountColor)),
                const SizedBox(height: 4),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                  decoration: BoxDecoration(color: badgeBg, borderRadius: BorderRadius.circular(999)),
                  child: Text(badge, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: badgeFg)),
                ),
              ]),
            ]),
            const SizedBox(height: 10),
            _ProgressBar(value: paidShare, color: barColor),
          ]),
        ),
      ),
    );
  }
}

class DebtDetailScreen extends StatefulWidget {
  const DebtDetailScreen({super.key, required this.session, required this.debt});

  final Session session;
  final Debt debt;

  @override
  State<DebtDetailScreen> createState() => _DebtDetailScreenState();
}

class _DebtDetailScreenState extends State<DebtDetailScreen> {
  late Debt _debt = widget.debt;
  bool _changed = false;
  late Future<List<Map<String, dynamic>>> _history = _loadHistory();

  Future<List<Map<String, dynamic>>> _loadHistory() async {
    final j = await widget.session.api.get('/api/debts/${_debt.id}/history') as List;
    return j.cast<Map<String, dynamic>>();
  }

  bool get _canNotify => _debt.debtType != 'COMPANY_PAYABLE';

  /// Ledger entry of a payment that is still in effect: no REVERSAL of the same payment follows it.
  static bool _isLivePayment(List<Map<String, dynamic>> entries, int i) {
    final e = entries[i];
    if (e['paymentId'] == null || !(e['type'] as String).startsWith('PAYMENT')) return false;
    return !entries.skip(i + 1).any((x) => x['type'] == 'REVERSAL' && x['paymentId'] == e['paymentId']);
  }

  /// Removes an already cancelled entry (and its cancellation) from the history; the balance does not change.
  Future<void> _hideEntry(Map<String, dynamic> e) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Tarixçədən silinsin?'),
        content: const Text('Bu ləğv edilmiş əməliyyat və onun ləğvi tarixçədən silinəcək. Qalıq dəyişmir.'),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('Xeyr')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: Colors.red.shade700),
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('Sil'),
          ),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    try {
      await widget.session.api.post('/api/debts/${_debt.id}/history/${e['id']}/hide', <String, dynamic>{});
      if (!mounted) return;
      setState(() => _history = _loadHistory());
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Tarixçədən silindi')));
    } catch (err) {
      if (mounted) showError(context, err);
    }
  }

  /// Owner: cancel a "Borc artırıldı" entry recorded by mistake; the debt goes back to what it was before it.
  Future<void> _cancelIncrease(Map<String, dynamic> e) async {
    final amount = (e['amount'] as num).toDouble();
    final created = e['type'] == 'DEBT_CREATED';
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(created ? 'Borc silinsin?' : 'Borc artımını ləğv et?'),
        content: Text(created
            ? 'Bu borc ləğv olunacaq və cəmlərdən çıxacaq. Tarixçədə “ləğv edilib” kimi qalır. '
                'Borca ödəniş edilibsə, əvvəlcə ödənişləri silin.'
            : '${formatMoney(amount)} artım ləğv ediləcək, borc bu məbləğ qədər azalacaq. '
                'Əməliyyat tarixçədə “ləğv edilib” kimi qalır.'),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('Bağla')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: Colors.red.shade700),
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('Ləğv et'),
          ),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    try {
      final res = await widget.session.api.post('/api/debts/${_debt.id}/history/${e['id']}/cancel', <String, dynamic>{});
      if (!mounted) return;
      if (created) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Borc silindi')));
        Navigator.of(context).pop(true);
        return;
      }
      setState(() {
        _debt = Debt.fromJson(res as Map<String, dynamic>);
        _changed = true;
        _history = _loadHistory();
      });
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Borc artımı ləğv edildi')));
    } catch (err) {
      if (mounted) showError(context, err);
    }
  }

  /// Owner: tap on a payment in the history → receipt, edit or cancel.
  Future<void> _paymentTapped(String paymentId, double amount, [String? action]) async {
    final choice = action != null ? 'change' : await showModalBottomSheet<String>(
      context: context,
      showDragHandle: true,
      builder: (ctx) => SafeArea(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          if (_canNotify)
            ListTile(
              leading: const Icon(Icons.receipt_long_outlined),
              title: const Text('Çeki göndər'),
              onTap: () => Navigator.of(ctx).pop('receipt'),
            ),
          ListTile(
            leading: const Icon(Icons.edit_outlined),
            title: const Text('Düzəlt və ya ləğv et'),
            onTap: () => Navigator.of(ctx).pop('change'),
          ),
        ]),
      ),
    );
    if (choice == null || !mounted) return;
    if (choice == 'receipt') {
      _offerReceipt(paymentId, amount);
      return;
    }
    try {
      final list = await widget.session.api.get('/api/payments',
          query: {'debtId': _debt.id, 'limit': '500', 'includeVoided': 'true'}) as List;
      final payment = list
          .map((e) => Payment.fromJson(e as Map<String, dynamic>))
          .firstWhere((p) => p.id == paymentId);
      if (!mounted) return;
      final changed = await showPaymentActions(context, widget.session, payment,
          maxAmount: _debt.remainingAmount + payment.amount, action: action);
      if (changed == null || !mounted) return;
      final fresh = await widget.session.api.get('/api/debts/${_debt.id}') as Map<String, dynamic>;
      if (!mounted) return;
      setState(() {
        _debt = Debt.fromJson(fresh);
        _changed = true;
        _history = _loadHistory();
      });
      ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(changed.isVoided ? 'Ödəniş ləğv edildi' : 'Ödəniş düzəldildi')));
    } catch (e) {
      if (mounted) showError(context, e);
    }
  }

  Future<void> _openExternal(Uri uri, String failure) async {
    if (!await launchUrl(uri, mode: LaunchMode.externalApplication) && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(failure)));
    }
  }

  Future<void> _openWhatsApp(Uri uri) => _openExternal(uri, 'WhatsApp açıla bilmədi');

  /// Unpaid customer / receivable debt: a ready reminder message; otherwise just the chat.
  void _whatsApp() {
    final remind = _canNotify && !_debt.isPaid;
    final uri = remind
        ? waUri(_debt.partyPhone,
            debtReminderText(widget.session.me?.storeName ?? '', _debt.partyName, _debt.remainingAmount, _debt.dueDate))
        : Uri.https('wa.me', '/${waNumber(_debt.partyPhone)}');
    if (uri != null) _openWhatsApp(uri);
  }

  void _call() {
    final phone = _debt.partyPhone?.replaceAll(RegExp(r'[^\d+]'), '');
    if (phone == null || phone.isEmpty) return;
    _openExternal(Uri(scheme: 'tel', path: phone), 'Zəng etmək mümkün olmadı');
  }

  Future<void> _increase() async {
    final updated = await openDebtIncrease(context, session: widget.session, debt: _debt);
    if (updated == null || !mounted) return;
    setState(() {
      _debt = updated;
      _changed = true;
      _history = _loadHistory();
    });
    ScaffoldMessenger.of(context)
        .showSnackBar(SnackBar(content: Text('Borc artırıldı. Yeni qalıq: ${formatMoney(updated.remainingAmount)}')));
  }

  Future<void> _openProfile() async {
    await Navigator.of(context).push(MaterialPageRoute(
        builder: (_) => PartyProfileScreen(
            session: widget.session, isCustomer: _debt.debtType == 'CUSTOMER_DEBT', partyId: _debt.partyId)));
    // the profile may have changed this debt (payment / increase): reload it
    try {
      final fresh = await widget.session.api.get('/api/debts/${_debt.id}') as Map<String, dynamic>;
      if (!mounted) return;
      setState(() {
        _debt = Debt.fromJson(fresh);
        _changed = true;
        _history = _loadHistory();
      });
    } catch (_) {}
  }

  Future<void> _edit() async {
    final updated = await showModalBottomSheet<Debt>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      useSafeArea: true,
      builder: (ctx) => Padding(
        padding: EdgeInsets.only(bottom: sheetBottomInset(ctx)),
        child: EditDebtSheet(session: widget.session, debt: _debt),
      ),
    );
    if (updated == null || !mounted) return;
    setState(() {
      _debt = updated;
      _changed = true;
      _history = _loadHistory();
    });
    ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Borc yeniləndi')));
  }

  Future<void> _pay() async {
    final before = _debt.remainingAmount;
    final payment = await showModalBottomSheet<Map<String, dynamic>>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => PaymentSheet(session: widget.session, debt: _debt),
    );
    if (payment != null) {
      final fresh = await widget.session.api.get('/api/debts/${_debt.id}') as Map<String, dynamic>;
      if (!mounted) return;
      setState(() {
        _debt = Debt.fromJson(fresh);
        _changed = true;
        _history = _loadHistory();
      });
      final paid = (payment['amount'] as num?)?.toDouble() ?? double.tryParse('${payment['amount']}') ?? 0;
      final paymentId = payment['id'] as String?;
      if (paymentId != null && _canNotify) {
        _offerReceipt(paymentId, paid,
            paidAt: DateTime.now(), before: before, method: payment['paymentMethod'] as String?);
      } else {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Ödəniş qeydə alındı: ${formatMoney(paid)}')));
      }
    }
  }

  /// Receipt of a payment: send the link via WhatsApp, or the PDF file itself. Right after a payment ([before] given)
  /// it is also the confirmation: what was paid and the balance before and after.
  Future<void> _offerReceipt(String paymentId, double paid, {DateTime? paidAt, double? before, String? method}) async {
    final justPaid = before != null;
    await showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      isScrollControlled: true,
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            if (justPaid) ...[
              Center(
                child: Container(
                  width: 64,
                  height: 64,
                  decoration: const BoxDecoration(color: _greenBg, shape: BoxShape.circle),
                  child: const Icon(Icons.check_rounded, color: _green, size: 36),
                ),
              ),
              const SizedBox(height: 10),
              const Text('Ödəniş qeydə alındı',
                  textAlign: TextAlign.center, style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: navy)),
              const SizedBox(height: 4),
              Text(formatMoney(paid),
                  textAlign: TextAlign.center,
                  style: const TextStyle(fontSize: 34, fontWeight: FontWeight.w800, color: navy, letterSpacing: -1)),
              Text(
                  [if (method != null) methodLabels[method] ?? method, _debt.partyName, if (paidAt != null) formatDateTime(paidAt)]
                      .join(' · '),
                  textAlign: TextAlign.center,
                  style: const TextStyle(color: _muted, fontSize: 13)),
              const SizedBox(height: 14),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
                decoration: BoxDecoration(color: canvas, borderRadius: BorderRadius.circular(16)),
                child: Column(children: [
                  _kv('Əvvəlki qalıq', formatMoney(before)),
                  const Divider(height: 1, color: _line),
                  _kv('Yeni qalıq', formatMoney(_debt.remainingAmount), strong: true),
                ]),
              ),
              const SizedBox(height: 16),
              const Text('Çeki müştəriyə göndərin', style: TextStyle(fontWeight: FontWeight.w700, color: navy)),
              const SizedBox(height: 8),
            ] else ...[
              Text('Ödəniş çeki — ${formatMoney(paid)}',
                  style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700, color: navy)),
              const SizedBox(height: 4),
              Text([_debt.partyName, if (paidAt != null) formatDateTime(paidAt)].join(' · '),
                  style: TextStyle(color: Colors.grey.shade700)),
              const SizedBox(height: 16),
            ],
            _receiptActions(ctx, paymentId, paid, paidAt),
            if (justPaid)
              TextButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text('Bağla')),
          ]),
        ),
      ),
    );
  }

  Widget _kv(String k, String v, {bool strong = false}) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 10),
        child: Row(children: [
          Text(k, style: const TextStyle(color: _muted)),
          const Spacer(),
          Text(v, style: TextStyle(fontWeight: FontWeight.w800, fontSize: strong ? 16 : 14, color: navy)),
        ]),
      );

  Widget _receiptActions(BuildContext ctx, String paymentId, double paid, [DateTime? paidAt]) {
    final hasWhatsApp = waNumber(_debt.partyPhone) != null;
    final shape = RoundedRectangleBorder(borderRadius: BorderRadius.circular(16));
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (hasWhatsApp)
        FilledButton.icon(
          style: FilledButton.styleFrom(
              backgroundColor: const Color(0xFF1E8E4E), minimumSize: const Size.fromHeight(52), shape: shape),
          icon: const Icon(Icons.chat),
          label: const Text('Çek linkini WhatsApp-a göndər'),
          onPressed: () async {
            Navigator.of(ctx).pop();
            await _sendReceiptLink(paymentId, paid, paidAt: paidAt);
          },
        ),
      const SizedBox(height: 8),
      OutlinedButton.icon(
        style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(52), shape: shape),
        icon: const Icon(Icons.picture_as_pdf_outlined),
        label: const Text('PDF faylı paylaş (WhatsApp və s.)'),
        onPressed: () async {
          Navigator.of(ctx).pop();
          await _shareReceiptPdf(paymentId, paid);
        },
      ),
      if (!hasWhatsApp)
        Padding(
          padding: const EdgeInsets.only(top: 8),
          child: Text('Müştərinin telefon nömrəsi yoxdur — PDF-i paylaşıb WhatsApp-da kontaktı özünüz seçin.',
              style: TextStyle(color: Colors.grey.shade600, fontSize: 12)),
        ),
    ]);
  }

  Future<void> _sendReceiptLink(String paymentId, double paid, {DateTime? paidAt}) async {
    try {
      final link = (await widget.session.api.get('/api/payments/$paymentId/share-link') as Map<String, dynamic>)['url'] as String;
      final uri = waUri(_debt.partyPhone, receiptMessageText(widget.session.me?.storeName ?? '', _debt.partyName, paid, link, paidAt: paidAt));
      if (uri != null) await _openWhatsApp(uri);
    } catch (e) {
      if (mounted) showError(context, e);
    }
  }

  /// Shares the PDF itself through the system share sheet; the user picks WhatsApp and the chat.
  Future<void> _shareReceiptPdf(String paymentId, double paid) async {
    try {
      final bytes = await widget.session.api.getBytes('/api/payments/$paymentId/receipt');
      final name = 'cek-${paymentId.substring(0, 8)}.pdf';
      await SharePlus.instance.share(ShareParams(
        files: [XFile.fromData(Uint8List.fromList(bytes), mimeType: 'application/pdf', name: name)],
        fileNameOverrides: [name],
        text: 'Ödəniş çeki — ${_debt.partyName}, ${formatMoney(paid)}',
      ));
    } catch (e) {
      if (mounted) showError(context, e);
    }
  }

  static const _labels = {
    'DEBT_CREATED': 'Borc yaradıldı',
    'DEBT_ADJUSTED': 'Məbləğ dəyişdirildi',
    'DEBT_INCREASED': 'Borc artırıldı',
    'PAYMENT_CASH': 'Nağd ödəniş',
    'PAYMENT_CARD': 'Kart ödənişi',
    'PAYMENT_TRANSFER': 'Köçürmə ilə ödəniş',
    'PAYMENT_OTHER': 'Digər ödəniş',
    'REVERSAL': 'Ödəniş ləğvi',
  };

  @override
  Widget build(BuildContext context) {
    final canWrite = widget.session.me!.can(_sectionPermission[_debt.debtType]!);
    final canPay = !_debt.isPaid && canWrite;
    final late = overdueDays(_debt);
    final hasPhone = (_debt.partyPhone ?? '').trim().isNotEmpty;
    final hasWhatsApp = waNumber(_debt.partyPhone) != null;
    final isCustomer = _debt.debtType == 'CUSTOMER_DEBT';
    final paidShare = _debt.amount <= 0 ? (_debt.isPaid ? 1.0 : 0.0) : _debt.paidAmount / _debt.amount;
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) Navigator.of(context).pop(_changed);
      },
      child: Scaffold(
        appBar: AppBar(
          backgroundColor: navy,
          foregroundColor: Colors.white,
          systemOverlayStyle: SystemUiOverlayStyle.light,
          leading: BackButton(onPressed: () => Navigator.of(context).pop(_changed)),
          titleSpacing: 0,
          title: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(_debt.partyName, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700, color: Colors.white)),
            Text(
              [if (hasPhone) _debt.partyPhone!, debtSectionTitles[_debt.debtType]!].join(' · '),
              style: const TextStyle(fontSize: 12, color: _headerMuted),
            ),
          ]),
        ),
        bottomNavigationBar: canPay
            ? SafeArea(
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
                  child: FilledButton.icon(
                    style: FilledButton.styleFrom(
                      backgroundColor: gold,
                      foregroundColor: navy,
                      minimumSize: const Size.fromHeight(56),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
                      textStyle: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
                    ),
                    onPressed: _pay,
                    icon: const Icon(Icons.payments_outlined),
                    label: Text(_debt.debtType == 'COMPANY_PAYABLE' ? 'Ödəniş et' : 'Ödəniş qəbul et'),
                  ),
                ),
              )
            : null,
        body: ListView(
          padding: const EdgeInsets.only(bottom: 24),
          children: [
            Container(
              padding: const EdgeInsets.fromLTRB(20, 4, 20, 24),
              decoration: const BoxDecoration(color: navy, borderRadius: BorderRadius.vertical(bottom: Radius.circular(28))),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                const Text('Qalıq borc', style: TextStyle(fontSize: 13, color: _headerMuted)),
                FittedBox(
                  fit: BoxFit.scaleDown,
                  alignment: Alignment.centerLeft,
                  child: Text(formatMoney(_debt.remainingAmount),
                      style: const TextStyle(fontSize: 40, fontWeight: FontWeight.w800, color: gold, letterSpacing: -1)),
                ),
                const SizedBox(height: 12),
                _ProgressBar(value: paidShare, color: gold, background: Colors.white.withValues(alpha: 0.12), height: 8),
                const SizedBox(height: 8),
                Row(children: [
                  Flexible(
                    child: FittedBox(
                      fit: BoxFit.scaleDown,
                      alignment: Alignment.centerLeft,
                      child: Text.rich(TextSpan(text: 'Ödənilib ', children: [
                        TextSpan(text: formatMoney(_debt.paidAmount), style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700)),
                      ]), style: const TextStyle(fontSize: 12, color: Color(0xFFC9D1E3))),
                    ),
                  ),
                  const SizedBox(width: 12),
                  const Spacer(),
                  Flexible(
                    child: FittedBox(
                      fit: BoxFit.scaleDown,
                      alignment: Alignment.centerRight,
                      child: Text.rich(TextSpan(text: 'Cəmi ', children: [
                        TextSpan(text: formatMoney(_debt.amount), style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700)),
                      ]), style: const TextStyle(fontSize: 12, color: Color(0xFFC9D1E3))),
                    ),
                  ),
                ]),
                const SizedBox(height: 12),
                Wrap(spacing: 8, runSpacing: 8, children: [
                  _Pill(
                    switch (_debt.status) { 'PAID' => 'Ödənilib', 'PARTIAL' => 'Qismən ödənilib', _ => 'Açıq' },
                    bg: _debt.isPaid ? const Color(0x332E9E55) : const Color(0x2ED6AD60),
                    fg: _debt.isPaid ? const Color(0xFFB7EBC6) : const Color(0xFFF1D59F),
                  ),
                  if (late > 0)
                    _Pill('Son ödəmə ${formatDate(_debt.dueDate)} · $late gün gecikir',
                        bg: const Color(0x38EF5350), fg: const Color(0xFFFFD7D2)),
                ]),
              ]),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
              child: Row(children: [
                for (final a in [
                  if (hasPhone) (Icons.call_outlined, 'Zəng', _blueBg, _blue, _call),
                  if (hasWhatsApp) (Icons.chat_outlined, 'WhatsApp', _greenBg, _green, _whatsApp),
                  if (canWrite) (Icons.add, 'Borc artır', _redBg, _red, _increase),
                  if (canWrite) (Icons.edit_outlined, 'Redaktə', const Color(0xFFF3F4F7), const Color(0xFF3B4560), _edit),
                ].indexed) ...[
                  if (a.$1 > 0) const SizedBox(width: 8),
                  Expanded(child: _QuickAction(icon: a.$2.$1, label: a.$2.$2, bg: a.$2.$3, fg: a.$2.$4, onTap: a.$2.$5)),
                ],
              ]),
            ),
            Container(
              margin: const EdgeInsets.fromLTRB(16, 12, 16, 0),
              padding: const EdgeInsets.symmetric(horizontal: 16),
              decoration: BoxDecoration(
                  color: Colors.white, borderRadius: BorderRadius.circular(18), border: Border.all(color: _line)),
              child: Column(children: [
                _line2('Borc tarixi', formatDate(_debt.debtDate)),
                _line2('Son ödəmə', formatDate(_debt.dueDate), color: late > 0 ? _red : null),
                if (_debt.description != null) _line2('Təsvir', _debt.description!),
                InkWell(
                  onTap: _openProfile,
                  child: Padding(
                    padding: const EdgeInsets.symmetric(vertical: 12),
                    child: Row(children: [
                      const Icon(Icons.person_outline, size: 20, color: _blue),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(isCustomer ? 'Müştərinin bütün borcları' : 'Şirkətin bütün borcları',
                            style: const TextStyle(color: _blue, fontWeight: FontWeight.w700)),
                      ),
                      const Icon(Icons.chevron_right, color: _blue),
                    ]),
                  ),
                ),
              ]),
            ),
            const Padding(
              padding: EdgeInsets.fromLTRB(20, 20, 20, 8),
              child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
                Text('Tarixçə', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: navy)),
                SizedBox(width: 12),
                Expanded(
                  child: Text('Sola sürüşdür: redaktə / sil',
                      textAlign: TextAlign.right,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(fontSize: 12, color: _muted)),
                ),
              ]),
            ),
            FutureBuilder<List<Map<String, dynamic>>>(
              future: _history,
              builder: (context, snap) {
                if (snap.hasError) {
                  return Padding(padding: const EdgeInsets.symmetric(horizontal: 16), child: ErrorBanner(errorMessage(snap.error!)));
                }
                if (!snap.hasData) return const Center(child: Padding(padding: EdgeInsets.all(24), child: CircularProgressIndicator()));
                final entries = snap.data!;
                // newest on top; indexes stay those of the server's oldest-first list
                final order = [for (var i = entries.length - 1; i >= 0; i--) i];
                return Container(
                  margin: const EdgeInsets.symmetric(horizontal: 16),
                  padding: const EdgeInsets.symmetric(vertical: 4),
                  clipBehavior: Clip.antiAlias,
                  decoration: BoxDecoration(
                      color: Colors.white, borderRadius: BorderRadius.circular(18), border: Border.all(color: _line)),
                  child: Column(children: [
                    for (final (n, i) in order.indexed)
                      _historyTile(entries, i, entries[i], widget.session.me!.mayChange(entries[i]['actorId']),
                          last: n == order.length - 1),
                  ]),
                );
              },
            ),
          ],
        ),
      ),
    );
  }

  /// One history row. The owner gets a visible ⋮ for a live payment (edit / cancel) or an uncancelled "Borc artırıldı".
  Widget _historyTile(List<Map<String, dynamic>> entries, int i, Map<String, dynamic> e, bool owner, {bool last = false}) {
    final type = e['type'] as String;
    final isPayment = type.startsWith('PAYMENT');
    final livePayment = e['paymentId'] != null && type != 'REVERSAL' && _isLivePayment(entries, i);
    final VoidCallback? ownerAction = !owner
        ? null
        : (type == 'DEBT_INCREASED' || type == 'DEBT_CREATED') && e['cancelled'] != true
            ? () => _cancelIncrease(e)
            : livePayment
                ? () => _paymentTapped(e['paymentId'] as String, (e['amount'] as num).toDouble())
                : null;
    final voidedRow = type == 'REVERSAL' || (isPayment && e['paymentId'] != null && !_isLivePayment(entries, i));
    final cancelledDebt = e['cancelled'] == true && !isPayment;
    final increase = owner && (type == 'DEBT_INCREASED' || type == 'DEBT_CREATED') && e['cancelled'] != true;
    final payment = owner && livePayment;
    final color = voidedRow || cancelledDebt ? voidedColor : isPayment ? _green : _red;
    final strike = (isPayment && voidedRow) || cancelledDebt;
    final amount = (e['amount'] as num).toDouble();
    final sign = isPayment ? '−' : type == 'DEBT_INCREASED' ? '+' : type == 'REVERSAL' ? '+' : '';
    final tags = <String>[
      if (e['entryDate'] != null) 'Tarix: ${formatDate(DateTime.parse(e['entryDate'] as String))}',
      if (e['receiptNumber'] != null) 'Çek: ${e['receiptNumber']}',
      if (e['note'] != null) '${e['note']}',
    ];
    final VoidCallback? onTap = owner && type == 'DEBT_INCREASED' && e['cancelled'] != true
        ? () => _cancelIncrease(e)
        : e['paymentId'] == null || type == 'REVERSAL'
            ? null
            : owner && _isLivePayment(entries, i)
                ? () => _paymentTapped(e['paymentId'] as String, amount)
                : !_canNotify
                    ? null
                    : () => _offerReceipt(e['paymentId'] as String, amount, paidAt: DateTime.parse(e['createdAt'] as String));
    return SwipeActions(
      actions: [
        if (increase) SwipeAction.delete(() => _cancelIncrease(e)),
        if (widget.session.me!.mayChange(e['actorId']) && (e['cancelled'] == true || e['reversesEntryId'] != null))
          SwipeAction.delete(() => _hideEntry(e)),
        if (!increase && payment) ...[
          SwipeAction.edit(() => _paymentTapped(e['paymentId'] as String, amount, 'edit')),
          SwipeAction.delete(() => _paymentTapped(e['paymentId'] as String, amount, 'cancel')),
        ],
      ],
      child: Material(
        color: Colors.white,
        child: InkWell(
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(12, 10, 4, 10),
            child: IntrinsicHeight(
              child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Column(children: [
                  Container(
                    width: 32,
                    height: 32,
                    decoration: BoxDecoration(color: color.withValues(alpha: 0.10), borderRadius: BorderRadius.circular(11)),
                    child: Icon(
                      voidedRow ? voidedIcon : isPayment ? Icons.south_west : Icons.north_east,
                      size: 18,
                      color: color,
                    ),
                  ),
                  if (!last) Expanded(child: Container(width: 2, margin: const EdgeInsets.only(top: 4), color: const Color(0xFFEEF1F6))),
                ]),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Expanded(
                        child: Text(
                          [
                            e['reversesEntryId'] != null ? 'Borc artımı ləğv edildi' : _labels[type] ?? type,
                            if (e['cancelled'] == true) '(ləğv edilib)',
                          ].join(' '),
                          style: TextStyle(
                              fontWeight: FontWeight.w700,
                              fontSize: 14,
                              color: voidedRow || cancelledDebt ? voidedColor : navy,
                              decoration: strike ? TextDecoration.lineThrough : null),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Text('$sign${formatMoney(amount)}',
                          style: TextStyle(
                              fontWeight: FontWeight.w800,
                              fontSize: 14,
                              color: color,
                              decoration: strike ? TextDecoration.lineThrough : null)),
                    ]),
                    const SizedBox(height: 3),
                    Row(children: [
                      Expanded(
                        child: Text('${formatDateTime(DateTime.parse(e['createdAt'] as String))} · ${e['actorName']}',
                            style: const TextStyle(fontSize: 12, color: _muted)),
                      ),
                      Text('qalıq ${formatMoney((e['balanceAfter'] as num).toDouble())}',
                          style: const TextStyle(fontSize: 12, color: _muted)),
                    ]),
                    if (tags.isNotEmpty || (livePayment && _canNotify)) ...[
                      const SizedBox(height: 6),
                      Wrap(spacing: 6, runSpacing: 6, children: [
                        for (final t in tags) _tag(t, const Color(0xFFF3F4F7), const Color(0xFF3B4560)),
                        if (livePayment && _canNotify)
                          InkWell(
                            borderRadius: BorderRadius.circular(8),
                            onTap: () => _offerReceipt(e['paymentId'] as String, amount,
                                paidAt: DateTime.parse(e['createdAt'] as String)),
                            child: _tag('Çek göndər', _blueBg, _blue),
                          ),
                      ]),
                    ],
                  ]),
                ),
                if (ownerAction != null)
                  IconButton(
                    tooltip: 'Düzəlt / ləğv et',
                    visualDensity: VisualDensity.compact,
                    icon: const Icon(Icons.more_vert, size: 20),
                    onPressed: ownerAction,
                  )
                else
                  const SizedBox(width: 8),
              ]),
            ),
          ),
        ),
      ),
    );
  }

  Widget _tag(String text, Color bg, Color fg) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
        decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(8)),
        child: Text(text, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: fg)),
      );

  Widget _line2(String k, String v, {Color? color}) => Container(
        padding: const EdgeInsets.symmetric(vertical: 11),
        decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: Color(0xFFEEF1F6)))),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(k, style: const TextStyle(color: _muted)),
          const SizedBox(width: 16),
          Expanded(
            child: Text(v, textAlign: TextAlign.right, style: TextStyle(fontWeight: FontWeight.w700, color: color ?? navy)),
          ),
        ]),
      );
}

class _QuickAction extends StatelessWidget {
  const _QuickAction({required this.icon, required this.label, required this.bg, required this.fg, required this.onTap});

  final IconData icon;
  final String label;
  final Color bg;
  final Color fg;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Material(
        color: Colors.white,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16), side: const BorderSide(color: _line)),
        child: InkWell(
          borderRadius: BorderRadius.circular(16),
          onTap: onTap,
          child: SizedBox(
            height: 76,
            child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
              Container(
                width: 32,
                height: 32,
                decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(10)),
                child: Icon(icon, size: 18, color: fg),
              ),
              const SizedBox(height: 6),
              Text(label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: navy)),
            ]),
          ),
        ),
      );
}

/// Big centred money field inside a gold frame (payment and new debt).
class _AmountBox extends StatelessWidget {
  const _AmountBox({required this.label, required this.controller, this.footer});

  final String label;
  final TextEditingController controller;
  final Widget? footer;

  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.fromLTRB(16, 14, 16, 14),
        decoration: BoxDecoration(
            color: Colors.white, borderRadius: BorderRadius.circular(20), border: Border.all(color: gold, width: 2)),
        child: Column(children: [
          Text(label, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: _muted)),
          Row(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.baseline,
              textBaseline: TextBaseline.alphabetic, children: [
            IntrinsicWidth(
              child: TextField(
                controller: controller,
                textAlign: TextAlign.center,
                keyboardType: const TextInputType.numberWithOptions(decimal: true),
                style: const TextStyle(fontSize: 40, fontWeight: FontWeight.w800, color: navy, letterSpacing: -1),
                decoration: const InputDecoration(
                  filled: false,
                  border: InputBorder.none,
                  enabledBorder: InputBorder.none,
                  focusedBorder: InputBorder.none,
                  hintText: '0.00',
                  contentPadding: EdgeInsets.zero,
                  isDense: true,
                ),
              ),
            ),
            const SizedBox(width: 6),
            const Text('₼', style: TextStyle(fontSize: 28, fontWeight: FontWeight.w700, color: _muted)),
          ]),
          if (footer != null) ...[const SizedBox(height: 10), footer!],
        ]),
      );
}

double? _parseAmount(String text) => double.tryParse(text.trim().replaceAll(' ', '').replaceAll(',', '.'));

/// Records a cash, card, transfer or other payment. The server rejects amounts above the remaining balance.
class PaymentSheet extends StatefulWidget {
  const PaymentSheet({super.key, required this.session, required this.debt});

  final Session session;
  final Debt debt;

  @override
  State<PaymentSheet> createState() => _PaymentSheetState();
}

class _PaymentSheetState extends State<PaymentSheet> {
  final _amount = TextEditingController();
  final _description = TextEditingController();
  String _method = 'CASH';
  bool _busy = false;
  String? _error;

  double get _remaining => widget.debt.remainingAmount;

  @override
  void initState() {
    super.initState();
    _amount.text = _remaining.toStringAsFixed(2);
    _amount.addListener(() => setState(() {}));
  }

  @override
  void dispose() {
    _amount.dispose();
    _description.dispose();
    super.dispose();
  }

  void _setAmount(double v) => _amount.text = v.toStringAsFixed(2);

  Future<void> _submit() async {
    final value = _parseAmount(_amount.text);
    if (value == null || value <= 0) {
      setState(() => _error = 'Məbləği düzgün daxil edin');
      return;
    }
    if (value > _remaining + 0.001) {
      setState(() => _error = 'Məbləğ qalıq borcdan (${formatMoney(_remaining)}) çox ola bilməz');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final res = await widget.session.api.post('/api/debts/${widget.debt.id}/payments', {
        'amount': value.toStringAsFixed(2),
        'paymentMethod': _method,
        if (_description.text.trim().isNotEmpty) 'description': _description.text.trim(),
      }) as Map<String, dynamic>;
      if (mounted) Navigator.of(context).pop(res);
    } catch (e) {
      if (mounted) setState(() => _error = errorMessage(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final value = _parseAmount(_amount.text);
    final after = value == null ? null : _remaining - value;
    final tooMuch = after != null && after < -0.001;
    final payable = widget.debt.debtType == 'COMPANY_PAYABLE';
    return SingleChildScrollView(
      padding: EdgeInsets.fromLTRB(20, 0, 20, sheetBottomInset(context) + 20),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(payable ? 'Ödəniş et' : 'Ödəniş qəbul et',
            style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: navy)),
        const SizedBox(height: 2),
        Text('${widget.debt.partyName} · qalıq ${formatMoney(_remaining)}', style: const TextStyle(color: _muted, fontSize: 13)),
        const SizedBox(height: 16),
        if (_error != null) ErrorBanner(_error!),
        _AmountBox(
          label: 'Məbləğ',
          controller: _amount,
          footer: Row(children: [
            for (final (i, q) in [
              ('Tam qalıq', _remaining),
              ('Yarısı', (_remaining / 2 * 100).roundToDouble() / 100),
              if (_remaining > 50) ('50', 50.0),
              if (_remaining > 100) ('100', 100.0),
            ].indexed) ...[
              if (i > 0) const SizedBox(width: 8),
              Expanded(
                child: OutlinedButton(
                  style: OutlinedButton.styleFrom(
                    padding: EdgeInsets.zero,
                    minimumSize: const Size.fromHeight(36),
                    backgroundColor: (value ?? -1) == q.$2 ? navy : Colors.white,
                    foregroundColor: (value ?? -1) == q.$2 ? Colors.white : navy,
                    side: BorderSide(color: (value ?? -1) == q.$2 ? navy : const Color(0xFFE3E7EF)),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                    textStyle: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
                  ),
                  onPressed: () => _setAmount(q.$2),
                  child: Text(q.$1),
                ),
              ),
            ],
          ]),
        ),
        const SizedBox(height: 16),
        const Text('Ödəniş üsulu', style: TextStyle(fontWeight: FontWeight.w700, color: navy, fontSize: 13)),
        const SizedBox(height: 8),
        Row(children: [
          for (final (i, m) in const [
            ('CASH', 'Nağd', Icons.payments_outlined),
            ('CARD', 'Kart', Icons.credit_card),
            ('TRANSFER', 'Köçürmə', Icons.swap_horiz),
            ('OTHER', 'Digər', Icons.more_horiz),
          ].indexed) ...[
            if (i > 0) const SizedBox(width: 8),
            Expanded(
              child: Material(
                color: _method == m.$1 ? navy : Colors.white,
                shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(16),
                    side: BorderSide(color: _method == m.$1 ? navy : const Color(0xFFE3E7EF), width: _method == m.$1 ? 2 : 1)),
                child: InkWell(
                  borderRadius: BorderRadius.circular(16),
                  onTap: () => setState(() => _method = m.$1),
                  child: SizedBox(
                    height: 66,
                    child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                      Icon(m.$3, size: 22, color: _method == m.$1 ? gold : const Color(0xFF3B4560)),
                      const SizedBox(height: 4),
                      Text(m.$2,
                          style: TextStyle(
                              fontSize: 12, fontWeight: FontWeight.w700, color: _method == m.$1 ? Colors.white : navy)),
                    ]),
                  ),
                ),
              ),
            ),
          ],
        ]),
        const SizedBox(height: 14),
        TextField(controller: _description, decoration: const InputDecoration(labelText: 'Təsvir (istəyə bağlı)')),
        const SizedBox(height: 14),
        if (after != null)
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
            decoration: BoxDecoration(color: tooMuch ? _redBg : canvas, borderRadius: BorderRadius.circular(14)),
            child: tooMuch
                ? Text('Məbləğ qalıq borcdan (${formatMoney(_remaining)}) çoxdur',
                    style: const TextStyle(color: _red, fontWeight: FontWeight.w600))
                : Row(children: [
                    const Expanded(child: Text('Ödənişdən sonra qalıq', style: TextStyle(color: _muted))),
                    Text(after.abs() < 0.005 ? 'Borc bağlanır ✓' : formatMoney(after),
                        style: TextStyle(fontWeight: FontWeight.w800, color: after.abs() < 0.005 ? _green : navy)),
                  ]),
          ),
        const SizedBox(height: 16),
        FilledButton(
          style: FilledButton.styleFrom(
            minimumSize: const Size.fromHeight(56),
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
            textStyle: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
          ),
          onPressed: _busy ? null : _submit,
          child: _busy
              ? const SizedBox(height: 18, width: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
              : Text(value == null || value <= 0 ? 'Ödənişi qeydə al' : 'Ödənişi qeydə al · ${formatMoney(value)}'),
        ),
      ]),
    );
  }
}

class AddDebtScreen extends StatefulWidget {
  const AddDebtScreen({super.key, required this.session, required this.debtType, this.initialPartyId});

  final Session session;
  final String debtType;

  /// Opened from a customer / company profile: that party is already selected.
  final String? initialPartyId;

  @override
  State<AddDebtScreen> createState() => _AddDebtScreenState();
}

class _AddDebtScreenState extends State<AddDebtScreen> {
  final _amount = TextEditingController();
  final _description = TextEditingController();
  late Future<List<Party>> _parties;
  late String? _partyId = widget.initialPartyId;
  DateTime _debtDate = _today();
  DateTime? _dueDate;
  bool _busy = false;
  String? _error;

  bool get _isCustomer => widget.debtType == 'CUSTOMER_DEBT';

  @override
  void initState() {
    super.initState();
    _parties = _loadParties();
    _amount.addListener(() => setState(() {}));
  }

  Future<List<Party>> _loadParties() => widget.session.api
      .get(_isCustomer ? '/api/customers' : '/api/companies')
      .then((j) => (j as List).map((e) => Party.fromJson(e as Map<String, dynamic>)).toList());

  void _reloadParties() => setState(() => _parties = _loadParties());

  @override
  void dispose() {
    _amount.dispose();
    _description.dispose();
    super.dispose();
  }

  Future<void> _pickDate(bool due) async {
    final picked = await showDatePicker(
      context: context,
      initialDate: due ? (_dueDate ?? _debtDate) : _debtDate,
      firstDate: DateTime(2020),
      lastDate: DateTime(2100),
      locale: const Locale('az'),
    );
    if (picked != null) setState(() => due ? _dueDate = picked : _debtDate = picked);
  }

  String _iso(DateTime d) => '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

  Future<void> _addParty(List<Party> current) async {
    final created = await openPartyForm(context, session: widget.session, isCustomer: _isCustomer);
    if (created == null || !mounted) return;
    setState(() {
      _parties = Future.value([created, ...current.where((p) => p.id != created.id)]);
      _partyId = created.id;
    });
  }

  Future<void> _choose(List<Party> parties) async {
    final id = await pickParty(context, session: widget.session, isCustomer: _isCustomer);
    if (id == null || !mounted) return;
    setState(() {
      _partyId = id;
      _error = null;
    });
    if (!parties.any((p) => p.id == id)) _reloadParties();
  }

  Future<void> _save() async {
    final amount = _parseAmount(_amount.text);
    if (_partyId == null || amount == null || amount <= 0) {
      setState(() => _error = _partyId == null ? '${_isCustomer ? 'Müştərini' : 'Şirkəti'} seçin' : 'Düzgün məbləğ daxil edin');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      // Adds to the party's account: an existing balance grows instead of a separate new debt appearing.
      await widget.session.api.post('/api/${_isCustomer ? 'customers' : 'companies'}/$_partyId/charge', {
        'debtType': widget.debtType,
        'amount': amount.toStringAsFixed(2),
        'date': _iso(_debtDate),
        if (_dueDate != null) 'dueDate': _iso(_dueDate!),
        if (_description.text.trim().isNotEmpty) 'note': _description.text.trim(),
      });
      if (mounted) Navigator.of(context).pop(true);
    } catch (e) {
      if (mounted) setState(() => _error = errorMessage(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Widget _dateChip(String label, bool selected, VoidCallback onTap, {IconData? icon}) => Material(
        color: selected ? navy : Colors.white,
        shape: StadiumBorder(side: BorderSide(color: selected ? navy : const Color(0xFFE3E7EF))),
        child: InkWell(
          customBorder: const StadiumBorder(),
          onTap: _busy ? null : onTap,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
            child: Row(mainAxisSize: MainAxisSize.min, children: [
              if (icon != null) ...[Icon(icon, size: 16, color: selected ? gold : _muted), const SizedBox(width: 6)],
              Flexible(
                child: Text(label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: selected ? Colors.white : const Color(0xFF3B4560))),
              ),
            ]),
          ),
        ),
      );

  @override
  Widget build(BuildContext context) {
    final isToday = _debtDate == _today();
    return Scaffold(
      appBar: AppBar(
        backgroundColor: navy,
        foregroundColor: Colors.white,
        systemOverlayStyle: SystemUiOverlayStyle.light,
        leading: const CloseButton(),
        titleSpacing: 0,
        title: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Text('Yeni borc', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: Colors.white)),
          Text(debtSectionTitles[widget.debtType]!, style: const TextStyle(fontSize: 12, color: _headerMuted)),
        ]),
      ),
      bottomNavigationBar: SafeArea(
        child: Padding(
          padding: EdgeInsets.fromLTRB(16, 8, 16, 16 + MediaQuery.of(context).viewInsets.bottom),
          child: FilledButton(
            style: FilledButton.styleFrom(
              minimumSize: const Size.fromHeight(56),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
              textStyle: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
            ),
            onPressed: _busy ? null : _save,
            child: _busy
                ? const SizedBox(height: 18, width: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                : const Text('Borcu yadda saxla'),
          ),
        ),
      ),
      body: FutureBuilder<List<Party>>(
        future: _parties,
        builder: (context, snap) {
          final parties = snap.data ?? const <Party>[];
          final chosen = parties.where((p) => p.id == _partyId).firstOrNull;
          final amount = _parseAmount(_amount.text);
          return ListView(padding: const EdgeInsets.fromLTRB(16, 18, 16, 16), children: [
            if (_error != null) ErrorBanner(_error!),
            Text(_isCustomer ? 'Müştəri' : 'Şirkət', style: const TextStyle(fontWeight: FontWeight.w700, color: navy, fontSize: 13)),
            const SizedBox(height: 6),
            // tap → a search sheet that filters from the first letter (name, phone, code)
            Material(
              color: Colors.white,
              shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(16), side: const BorderSide(color: Color(0xFFC9D0DC))),
              child: InkWell(
                borderRadius: BorderRadius.circular(16),
                onTap: _busy ? null : () => _choose(parties),
                child: Padding(
                  padding: const EdgeInsets.all(12),
                  child: Row(children: [
                    if (chosen != null)
                      _Avatar(chosen.name)
                    else
                      Container(
                        width: 42,
                        height: 42,
                        decoration: BoxDecoration(color: canvas, borderRadius: BorderRadius.circular(14)),
                        child: const Icon(Icons.person_search_outlined, color: _muted),
                      ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(chosen?.name ?? (_partyId == null ? '${_isCustomer ? 'Müştəri' : 'Şirkət'} seçin' : '…'),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(fontWeight: FontWeight.w700, fontSize: 15, color: chosen == null ? _muted : navy)),
                        if (chosen != null && _isCustomer)
                          Text.rich(
                            TextSpan(text: 'Mövcud borc: ', children: [
                              TextSpan(
                                  text: formatMoney(chosen.openBalance),
                                  style: TextStyle(fontWeight: FontWeight.w700, color: chosen.openBalance > 0 ? _red : _green)),
                            ]),
                            style: const TextStyle(fontSize: 12, color: _muted),
                          )
                        else if (chosen?.phone != null)
                          Text(chosen!.phone!, style: const TextStyle(fontSize: 12, color: _muted)),
                      ]),
                    ),
                    const Icon(Icons.search, color: _muted),
                  ]),
                ),
              ),
            ),
            Align(
              alignment: Alignment.centerLeft,
              child: TextButton.icon(
                onPressed: _busy ? null : () => _addParty(parties),
                icon: const Icon(Icons.add, size: 18),
                label: Text('Yeni ${_isCustomer ? 'müştəri' : 'şirkət'} əlavə et', style: const TextStyle(fontWeight: FontWeight.w700)),
              ),
            ),
            const SizedBox(height: 4),
            _AmountBox(label: 'Borc məbləği', controller: _amount),
            const SizedBox(height: 16),
            Wrap(spacing: 8, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
              const Padding(
                padding: EdgeInsets.only(right: 4),
                child: Text('Tarix', style: TextStyle(fontWeight: FontWeight.w700, color: navy, fontSize: 13)),
              ),
              _dateChip('Bu gün, ${formatDate(_today())}', isToday, () => setState(() => _debtDate = _today()),
                  icon: Icons.calendar_today_outlined),
              _dateChip(isToday ? 'Başqa tarix' : formatDate(_debtDate), !isToday, () => _pickDate(false)),
            ]),
            const SizedBox(height: 10),
            Wrap(spacing: 8, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
              const Padding(
                padding: EdgeInsets.only(right: 4),
                child: Text('Son ödəmə', style: TextStyle(fontWeight: FontWeight.w700, color: navy, fontSize: 13)),
              ),
              _dateChip(_dueDate == null ? 'Təyin et (istəyə bağlı)' : formatDate(_dueDate), _dueDate != null, () => _pickDate(true),
                  icon: Icons.event_outlined),
              if (_dueDate != null)
                IconButton(
                  tooltip: 'Son ödəmə tarixini sil',
                  visualDensity: VisualDensity.compact,
                  icon: const Icon(Icons.close, size: 18),
                  onPressed: () => setState(() => _dueDate = null),
                ),
            ]),
            const SizedBox(height: 16),
            TextField(
              controller: _description,
              maxLength: 255,
              decoration: const InputDecoration(labelText: 'Qeyd', hintText: 'Məs: 2 kisə un'),
            ),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
              decoration: BoxDecoration(
                  color: const Color(0xFFFFF8EA),
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: const Color(0xFFF0DDB5))),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(
                    _isCustomer
                        ? 'Məbləğ müştərinin ümumi borcunun üstünə gəlir'
                        : 'Şirkətin artıq borcu varsa, məbləğ onun üstünə gəlir',
                    style: const TextStyle(fontSize: 12, color: Color(0xFF6B4E12))),
                if (_isCustomer && chosen != null && amount != null && amount > 0) ...[
                  const SizedBox(height: 4),
                  Text('${formatMoney(chosen.openBalance)} → ${formatMoney(chosen.openBalance + amount)}',
                      style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: navy)),
                ],
              ]),
            ),
          ]);
        },
      ),
    );
  }
}
