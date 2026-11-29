import 'package:flutter/material.dart';

import '../api/api_client.dart';
import '../format.dart';
import '../theme.dart';

String errorMessage(Object error) {
  if (error is ApiException) return friendlyError(error.code, error.message);
  return 'Xəta baş verdi';
}

void showError(BuildContext context, Object error) {
  if (!context.mounted) return;
  ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(errorMessage(error))));
}

class ErrorBanner extends StatelessWidget {
  const ErrorBanner(this.message, {super.key});

  final String message;

  @override
  Widget build(BuildContext context) => Container(
        width: double.infinity,
        padding: const EdgeInsets.all(12),
        margin: const EdgeInsets.only(bottom: 12),
        decoration: BoxDecoration(
            color: const Color(0xFFFFF1F0),
            borderRadius: BorderRadius.circular(14),
            border: Border.all(color: const Color(0xFFF7D4D0))),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Icon(Icons.error_outline_rounded, size: 20, color: dangerColor),
          const SizedBox(width: 10),
          Expanded(child: Text(message, style: const TextStyle(color: dangerColor, fontWeight: FontWeight.w500))),
        ]),
      );
}

/// Menu / list icon in a soft rounded square, so lists read the same in every section.
class LeadingIcon extends StatelessWidget {
  const LeadingIcon(this.icon, {super.key, this.color = navy, this.background = const Color(0xFFEFF2F8)});

  final IconData icon;
  final Color color;
  final Color background;

  @override
  Widget build(BuildContext context) => Container(
        width: 40,
        height: 40,
        decoration: BoxDecoration(color: background, borderRadius: BorderRadius.circular(12)),
        child: Icon(icon, size: 21, color: color),
      );
}

class EmptyState extends StatelessWidget {
  const EmptyState({super.key, required this.title, this.text});

  final String title;
  final String? text;

  @override
  Widget build(BuildContext context) => Center(
        child: Padding(
          padding: const EdgeInsets.all(32),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(
                width: 64,
                height: 64,
                decoration: BoxDecoration(color: gold.withValues(alpha: 0.18), shape: BoxShape.circle),
                child: const Icon(Icons.inbox_outlined, size: 30, color: navy),
              ),
              const SizedBox(height: 14),
              Text(title, textAlign: TextAlign.center, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700, color: navy)),
              if (text != null) ...[
                const SizedBox(height: 6),
                Text(text!, textAlign: TextAlign.center, style: const TextStyle(color: inkMuted, height: 1.4)),
              ],
            ],
          ),
        ),
      );
}

/// Dark navy stat card with a gold figure, used on the dashboard and debt headers.
class StatTile extends StatelessWidget {
  const StatTile({super.key, required this.label, required this.value, this.hint});

  final String label;
  final String value;
  final String? hint;

  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(color: navy, borderRadius: BorderRadius.circular(18)),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(label, style: const TextStyle(color: Color(0xFFAEB8CF), fontSize: 12, fontWeight: FontWeight.w500)),
            const SizedBox(height: 6),
            FittedBox(
              fit: BoxFit.scaleDown,
              alignment: Alignment.centerLeft,
              child: Text(value, style: const TextStyle(color: gold, fontSize: 22, fontWeight: FontWeight.w800, letterSpacing: -0.5)),
            ),
            if (hint != null) ...[
              const SizedBox(height: 2),
              Text(hint!, style: const TextStyle(color: Color(0xFF9AA5BE), fontSize: 11)),
            ],
          ],
        ),
      );
}

class StatusChip extends StatelessWidget {
  const StatusChip(this.status, {super.key});

  final String status;

  @override
  Widget build(BuildContext context) {
    final (bg, fg) = switch (status) {
      'PAID' => (const Color(0xFFE7F6EC), successColor),
      'PARTIAL' => (const Color(0xFFFFF4E0), const Color(0xFF9A5B00)),
      _ => (const Color(0xFFEEF1F6), const Color(0xFF3B4560)),
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(999)),
      child: Text(debtStatusLabels[status] ?? status, style: TextStyle(color: fg, fontSize: 12, fontWeight: FontWeight.w700)),
    );
  }
}

/// Look of a cancelled (ləğv edilmiş) payment and of its reversal row: orange "money off", never the green of a live one.
const voidedIcon = Icons.money_off_rounded;
final voidedColor = Colors.deepOrange.shade700;
final voidedBg = Colors.deepOrange.shade50;
const voidedCard = Color(0xFFFFF7ED);

/// Bottom space a bottom sheet must leave free: the keyboard when it is open, otherwise the phone's own
/// navigation bar / gesture area, so buttons never sit under the system buttons on any phone.
double sheetBottomInset(BuildContext context) {
  final mq = MediaQuery.of(context);
  return mq.viewInsets.bottom > mq.viewPadding.bottom ? mq.viewInsets.bottom : mq.viewPadding.bottom;
}
