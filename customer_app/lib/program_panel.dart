import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:intl/intl.dart';

import 'card_widget.dart';
import 'main.dart';
import 'models.dart';

const _days = ['B.e', 'Ç.a', 'Ç', 'C.a', 'C', 'Ş', 'B'];

String _pct(double v) => '${v == v.roundToDouble() ? v.toStringAsFixed(0) : v.toStringAsFixed(1)}%';

/// "Bonus proqramı": everything the store's program gives this card, always shown. The basics (percent, what bonus
/// pays) come first; the level ladder, the week, the stamp card, the birthday gift, burning and the invite follow
/// when the store has switched them on. One surface, parts split by hairlines, no boxes inside boxes.
class ProgramPanel extends StatelessWidget {
  const ProgramPanel({super.key, required this.card});

  final LoyaltyCard card;

  @override
  Widget build(BuildContext context) {
    final p = card.program;
    final parts = <Widget>[
      _Basics(card: card),
      if (p != null && p.tiers.isNotEmpty) _Levels(program: p),
      if (p != null && (p.weekdays ?? '').split('').any((d) => d != '1')) _Week(program: p),
      if (p != null && p.stampGoal > 0) _Stamps(program: p),
      if (p != null && (p.birthdayAmount > 0 || p.expiryMonths > 0)) _GiftsAndBurning(program: p),
      if (card.inviteLink != null) _Invite(card: card),
    ];
    return Padding(
      padding: const EdgeInsets.only(top: 18),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        const Text('Bonus proqramı', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 16, color: navy)),
        const SizedBox(height: 8),
        Container(
          width: double.infinity,
          decoration: BoxDecoration(
            color: Colors.white.withValues(alpha: 0.78),
            borderRadius: BorderRadius.circular(20),
            border: Border.all(color: Colors.white),
            boxShadow: [BoxShadow(color: navy.withValues(alpha: 0.06), blurRadius: 18, offset: const Offset(0, 6))],
          ),
          child: Column(children: [
            for (var i = 0; i < parts.length; i++) ...[
              if (i > 0) Divider(height: 1, thickness: 1, color: navy.withValues(alpha: 0.07)),
              Padding(padding: const EdgeInsets.fromLTRB(16, 14, 16, 14), child: parts[i]),
            ],
          ]),
        ),
      ]),
    );
  }
}

/// One idea: what a purchase earns and what the bonus is worth at the till.
class _Basics extends StatelessWidget {
  const _Basics({required this.card});

  final LoyaltyCard card;

  @override
  Widget build(BuildContext context) {
    final p = card.program;
    final percent = p?.tierPercent ?? card.percent;
    final maxPay = p?.maxPayPercent ?? 100;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text('Hər alışdan ${_pct(percent)} bonus', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: navy)),
      const SizedBox(height: 4),
      Text(
        maxPay < 100
            ? '1 bonus 1 ₼ dəyərindədir. Çekin $maxPay%-nə qədərini bonusla ödəyə bilərsiniz.'
            : '1 bonus 1 ₼ dəyərindədir. Çekin hamısını bonusla ödəyə bilərsiniz.',
        style: TextStyle(color: Colors.grey.shade700, fontSize: 13, height: 1.35),
      ),
    ]);
  }
}

/// The level ladder: where the customer is, how far the next level is, and every level's percent.
class _Levels extends StatelessWidget {
  const _Levels({required this.program});

  final CardProgram program;

  @override
  Widget build(BuildContext context) {
    final p = program;
    final spent = p.spent ?? 0;
    final current = p.tiers.where((t) => spent >= t.min).lastOrNull;
    final next = p.tiers.where((t) => spent < t.min).firstOrNull;
    final from = current?.min ?? 0;
    final progress = next == null ? 1.0 : ((spent - from) / (next.min - from)).clamp(0.0, 1.0);
    final still = MediaQuery.of(context).disableAnimations;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Row(children: [
        const Icon(Icons.workspace_premium_rounded, color: gold, size: 22),
        const SizedBox(width: 8),
        Expanded(
          child: Text(current == null ? 'Səviyyə hələ yoxdur' : 'Səviyyəniz: ${current.name}',
              style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15, color: navy)),
        ),
      ]),
      const SizedBox(height: 10),
      TweenAnimationBuilder<double>(
        tween: Tween(begin: 0, end: progress),
        duration: still ? Duration.zero : const Duration(milliseconds: 900),
        curve: Curves.easeOutCubic,
        builder: (_, v, _) => ClipRRect(
          borderRadius: BorderRadius.circular(6),
          child: LinearProgressIndicator(value: v, minHeight: 8, backgroundColor: navy.withValues(alpha: 0.08), color: gold),
        ),
      ),
      const SizedBox(height: 8),
      Text(
        next == null
            ? 'Ən yüksək səviyyədəsiniz. Ümumi alışınız ${money(spent)}.'
            : '${next.name} səviyyəsinə ${money(next.min - spent)} alış qalıb. Orada hər alışdan ${_pct(next.percent)} bonus.',
        style: TextStyle(color: Colors.grey.shade700, fontSize: 13, height: 1.35),
      ),
      const SizedBox(height: 10),
      Wrap(spacing: 6, runSpacing: 6, children: [
        for (final t in p.tiers)
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
            decoration: BoxDecoration(
              color: t == current ? navy : Colors.transparent,
              borderRadius: BorderRadius.circular(999),
              border: Border.all(color: t == current ? navy : navy.withValues(alpha: 0.15)),
            ),
            child: Text('${t.name} ${_pct(t.percent)}',
                style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: t == current ? Colors.white : navy)),
          ),
      ]),
    ]);
  }
}

/// The week: which days give more bonus, today marked.
class _Week extends StatelessWidget {
  const _Week({required this.program});

  final CardProgram program;

  @override
  Widget build(BuildContext context) {
    final today = DateTime.now();
    final m = program.multiplierOn(today);
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text(m > 1 ? 'Bu gün bonus x$m' : 'Bonus günləri',
          style: TextStyle(fontWeight: FontWeight.w700, fontSize: 15, color: m > 1 ? Colors.deepOrange.shade700 : navy)),
      const SizedBox(height: 10),
      Row(children: [
        for (var d = 0; d < 7; d++)
          Expanded(child: _day(d, int.tryParse(program.weekdays![d]) ?? 1, d == today.weekday - 1)),
      ]),
    ]);
  }

  Widget _day(int d, int x, bool isToday) {
    final boosted = x > 1;
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 2),
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 8),
        decoration: BoxDecoration(
          color: boosted ? gold.withValues(alpha: 0.18) : Colors.transparent,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: isToday ? navy : Colors.transparent, width: 1.5),
        ),
        child: Column(children: [
          Text(_days[d], style: TextStyle(fontSize: 11, color: Colors.grey.shade700)),
          const SizedBox(height: 2),
          Text('x$x', style: TextStyle(fontSize: 14, fontWeight: boosted ? FontWeight.w800 : FontWeight.w500, color: boosted ? navy : Colors.grey.shade500)),
        ]),
      ),
    );
  }
}

/// The stamp card: one mark per bought item, the last one is the gift.
class _Stamps extends StatelessWidget {
  const _Stamps({required this.program});

  final CardProgram program;

  @override
  Widget build(BuildContext context) {
    final p = program;
    final left = p.stampGoal - p.stamps;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text('Möhür kartı${p.stampProductName != null ? ': ${p.stampProductName}' : ''}',
          style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15, color: navy)),
      const SizedBox(height: 10),
      Wrap(spacing: 6, runSpacing: 6, children: [
        for (var i = 0; i < p.stampGoal; i++)
          Container(
            width: 26,
            height: 26,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: i < p.stamps ? navy : Colors.transparent,
              border: Border.all(color: i == p.stampGoal - 1 ? gold : navy.withValues(alpha: i < p.stamps ? 1 : 0.2), width: 1.5),
            ),
            child: i == p.stampGoal - 1
                ? Icon(Icons.redeem_rounded, size: 16, color: i < p.stamps ? Colors.white : gold)
                : (i < p.stamps ? const Icon(Icons.check_rounded, size: 16, color: Colors.white) : null),
          ),
      ]),
      const SizedBox(height: 8),
      Text(
          left <= 1
              ? 'Növbəti alışda kart dolur: bir ${p.stampProductName ?? 'məhsul'} dəyərində bonus hədiyyə.'
              : 'Daha $left alışda kart dolur: bir ${p.stampProductName ?? 'məhsul'} dəyərində bonus hədiyyə.',
          style: TextStyle(color: Colors.grey.shade700, fontSize: 13)),
    ]);
  }
}

/// The birthday gift and when an unused bonus burns.
class _GiftsAndBurning extends StatelessWidget {
  const _GiftsAndBurning({required this.program});

  final CardProgram program;

  @override
  Widget build(BuildContext context) {
    final p = program;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      if (p.birthdayAmount > 0)
        _row(Icons.cake_rounded, gold, 'Ad gününüzdə ${money(p.birthdayAmount)} hədiyyə',
            p.birthdaySet ? 'Hədiyyə həmin gün kartınıza düşəcək.' : 'Doğum tarixinizi kassada deyin ki, hədiyyə gəlsin.'),
      if (p.birthdayAmount > 0 && (p.expiresOn != null || p.expiryMonths > 0)) const SizedBox(height: 12),
      if (p.expiresOn != null)
        _row(Icons.hourglass_bottom_rounded, Colors.deepOrange.shade700,
            'Bonus ${DateFormat('dd.MM.yyyy').format(p.expiresOn!)} tarixində yanacaq', 'Ondan əvvəl alış etsəniz, balans qalır.')
      else if (p.expiryMonths > 0)
        _row(Icons.hourglass_empty_rounded, navy, 'Bonus ${p.expiryMonths} ay qalır', 'Bu müddətdə alış etməsəniz, balans sıfırlanır.'),
    ]);
  }

  Widget _row(IconData icon, Color color, String title, String text) => Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Icon(icon, color: color, size: 22),
        const SizedBox(width: 10),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(title, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15, color: navy)),
            const SizedBox(height: 2),
            Text(text, style: TextStyle(color: Colors.grey.shade700, fontSize: 13)),
          ]),
        ),
      ]);
}

/// "Dostunu dəvət et": copy the store's sign-up link with this card as the inviter.
class _Invite extends StatelessWidget {
  const _Invite({required this.card});

  final LoyaltyCard card;

  @override
  Widget build(BuildContext context) {
    final reward = card.program?.referralAmount ?? 0;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      const Text('Dostunu dəvət et', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 15, color: navy)),
      const SizedBox(height: 2),
      Text(
        reward > 0
            ? 'Dostunuz bu linklə kart alıb ilk alışını edəndə ikiniz də ${money(reward)} bonus alırsınız.'
            : 'Dostunuz bu linklə ${card.storeName} kartını pulsuz alır.',
        style: TextStyle(color: Colors.grey.shade700, fontSize: 13, height: 1.35),
      ),
      const SizedBox(height: 10),
      SizedBox(
        width: double.infinity,
        child: FilledButton.icon(
          style: FilledButton.styleFrom(backgroundColor: navy, padding: const EdgeInsets.symmetric(vertical: 12)),
          onPressed: () async {
            await Clipboard.setData(ClipboardData(text: '${card.storeName} bonus kartını pulsuz al: ${card.inviteLink}'));
            if (context.mounted) {
              ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Link kopyalandı. Dostunuza göndərin.')));
            }
          },
          icon: const Icon(Icons.link_rounded),
          label: const Text('Linki kopyala'),
        ),
      ),
    ]);
  }
}
