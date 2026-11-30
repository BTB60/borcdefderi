import 'dart:async';

import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../theme.dart';

/// Shown once, on the first launch before sign-in: four animated slides about what HesabPro does.
class OnboardingScreen extends StatefulWidget {
  const OnboardingScreen({super.key, required this.onDone, this.autoAdvance = const Duration(seconds: 5)});

  final VoidCallback onDone;

  /// Time before the next slide opens by itself; null turns it off (tests).
  final Duration? autoAdvance;

  static const _seenKey = 'onboarding_seen_v1';

  static Future<bool> shouldShow() async {
    try {
      return !((await SharedPreferences.getInstance()).getBool(_seenKey) ?? false);
    } catch (_) {
      return false; // never block the app over a storage error
    }
  }

  static Future<void> markSeen() async {
    try {
      await (await SharedPreferences.getInstance()).setBool(_seenKey, true);
    } catch (_) {}
  }

  @override
  State<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _Slide {
  const _Slide(this.title, this.highlight, this.tail, this.body, this.art);
  final String title;
  final String highlight;
  final String tail;
  final String body;
  final Widget Function(Animation<double> t) art;
}

const _panel = Color(0xFF1A2747);
const _muted = Color(0xFFC4CBE0);

class _OnboardingScreenState extends State<OnboardingScreen> with TickerProviderStateMixin {
  final _pages = PageController();
  late final AnimationController _intro = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1600),
  );
  late final AnimationController _loop = AnimationController(vsync: this, duration: const Duration(milliseconds: 1800))
    ..repeat(reverse: true);
  Timer? _timer;
  int _index = 0; // page the dots and buttons follow (changes half-way through a swipe)
  int _shown = 0; // page whose entrance animation plays (changes once the swipe settles)

  late final List<_Slide> _slides = [
    _Slide(
      'Kağız dəftəri ',
      'bağlayın',
      '',
      'Kimin nə qədər borcu var — hamısı bir yerdə. Bir toxunuşla WhatsApp və SMS xatırlatması.',
      _debtArt,
    ),
    _Slide(
      'Barkodla ',
      'sürətli satış',
      '',
      'Kamera ilə skan edin, səbətə atın. İnternet olmasa da satış dayanmır.',
      _scanArt,
    ),
    _Slide(
      'Anbar ',
      'hər an',
      ' gözünüzün önündə',
      'Qalıq özü hesablanır, az qalan mallar özü görünür. Mal qəbulu və sayım bir neçə toxunuşla.',
      _stockArt,
    ),
    _Slide(
      'Mağazanız ',
      'cibinizdə',
      '',
      'Hesabatlar, xərclər, işçilər və bildirişlər. Kompüterdə də işləyir: hesabpro.cloud',
      _reportArt,
    ),
  ];

  bool get _last => _index == _slides.length - 1;

  @override
  void initState() {
    super.initState();
    _intro.forward();
    _schedule();
  }

  void _schedule() {
    _timer?.cancel();
    final wait = widget.autoAdvance;
    if (wait == null || _last) return;
    _timer = Timer(wait, () => _goTo(_index + 1));
  }

  void _goTo(int i) {
    if (!mounted) return;
    _pages.animateToPage(i, duration: const Duration(milliseconds: 450), curve: Curves.easeOutCubic);
  }

  void _onPage(int i) {
    setState(() => _index = i);
    _schedule();
  }

  bool _onScroll(ScrollNotification n) {
    if (n is ScrollEndNotification && _index != _shown) {
      setState(() => _shown = _index);
      _intro.forward(from: 0);
    }
    return false;
  }

  Future<void> _finish() async {
    _timer?.cancel();
    await OnboardingScreen.markSeen();
    widget.onDone();
  }

  @override
  void dispose() {
    _timer?.cancel();
    _pages.dispose();
    _intro.dispose();
    _loop.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: navy,
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(24, 12, 8, 0),
              child: Row(
                children: [
                  const Text.rich(
                    TextSpan(
                      style: TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.w800),
                      children: [
                        TextSpan(text: 'Hesab'),
                        TextSpan(
                          text: 'Pro',
                          style: TextStyle(color: gold),
                        ),
                      ],
                    ),
                  ),
                  const Spacer(),
                  if (!_last)
                    TextButton(
                      onPressed: _finish,
                      style: TextButton.styleFrom(foregroundColor: _muted),
                      child: const Text('Keç'),
                    ),
                ],
              ),
            ),
            Expanded(
              child: NotificationListener<ScrollNotification>(
                onNotification: _onScroll,
                child: PageView.builder(
                  controller: _pages,
                  itemCount: _slides.length,
                  onPageChanged: _onPage,
                  itemBuilder: (context, i) => _page(_slides[i], i == _shown),
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(24, 8, 24, 20),
              child: Row(
                children: [
                  for (var i = 0; i < _slides.length; i++)
                    GestureDetector(
                      onTap: () => _goTo(i),
                      child: AnimatedContainer(
                        duration: const Duration(milliseconds: 300),
                        margin: const EdgeInsets.only(right: 6),
                        height: 8,
                        width: i == _index ? 24 : 8,
                        decoration: BoxDecoration(
                          color: i == _index ? gold : const Color(0xFF3A4766),
                          borderRadius: BorderRadius.circular(4),
                        ),
                      ),
                    ),
                  const Spacer(),
                  FilledButton(
                    onPressed: _last ? _finish : () => _goTo(_index + 1),
                    style: FilledButton.styleFrom(
                      backgroundColor: gold,
                      foregroundColor: navy,
                      padding: const EdgeInsets.symmetric(horizontal: 28, vertical: 14),
                      shape: const StadiumBorder(),
                    ),
                    child: Text(_last ? 'Başla' : 'İrəli'),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _page(_Slide s, bool shown) {
    // the incoming page stays blank while it slides in, then builds itself up once the swipe settles
    final t = shown ? _intro.view : kAlwaysDismissedAnimation;
    return LayoutBuilder(
      builder: (context, box) {
        final artHeight = (box.maxHeight * 0.5).clamp(180.0, 300.0);
        return SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(24, 16, 24, 0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                height: artHeight,
                width: double.infinity,
                clipBehavior: Clip.antiAlias,
                decoration: BoxDecoration(color: _panel, borderRadius: BorderRadius.circular(24)),
                child: s.art(t),
              ),
              const SizedBox(height: 28),
              _fade(
                t,
                0.2,
                Text.rich(
                  TextSpan(
                    children: [
                      TextSpan(text: s.title),
                      TextSpan(
                        text: s.highlight,
                        style: const TextStyle(color: gold),
                      ),
                      TextSpan(text: s.tail),
                    ],
                  ),
                  style: const TextStyle(color: Colors.white, fontSize: 26, fontWeight: FontWeight.w800, height: 1.25),
                ),
              ),
              const SizedBox(height: 12),
              _fade(t, 0.35, Text(s.body, style: const TextStyle(color: _muted, fontSize: 16, height: 1.5))),
            ],
          ),
        );
      },
    );
  }

  // ---- animation helpers -------------------------------------------------------------------------

  static Animation<double> _part(Animation<double> t, double from, [double length = 0.4]) => CurvedAnimation(
    parent: t,
    curve: Interval(from, (from + length).clamp(0, 1), curve: Curves.easeOutBack),
  );

  static Widget _pop(Animation<double> t, double from, Widget child) {
    final a = _part(t, from);
    return AnimatedBuilder(
      animation: a,
      builder: (_, c) => Opacity(
        opacity: a.value.clamp(0, 1),
        child: Transform.scale(scale: 0.6 + 0.4 * a.value, child: c),
      ),
      child: child,
    );
  }

  static Widget _fade(Animation<double> t, double from, Widget child) {
    final a = CurvedAnimation(
      parent: t,
      curve: Interval(from, (from + 0.4).clamp(0, 1), curve: Curves.easeOut),
    );
    return AnimatedBuilder(
      animation: a,
      builder: (_, c) => Opacity(
        opacity: a.value,
        child: Transform.translate(offset: Offset(0, 16 * (1 - a.value)), child: c),
      ),
      child: child,
    );
  }

  static Widget _dropIn(Animation<double> t, double from, Widget child) {
    final a = CurvedAnimation(
      parent: t,
      curve: Interval(from, (from + 0.4).clamp(0, 1), curve: Curves.easeOutCubic),
    );
    return AnimatedBuilder(
      animation: a,
      builder: (_, c) => Opacity(
        opacity: a.value,
        child: Transform.translate(offset: Offset(0, -50 * (1 - a.value)), child: c),
      ),
      child: child,
    );
  }

  static Widget _whiteCard(Widget child) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
    decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(14)),
    child: child,
  );

  static Widget _chip(IconData icon, String text, Color bg, Color fg) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
    decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(20)),
    child: Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, size: 16, color: fg),
        const SizedBox(width: 5),
        Text(
          text,
          style: TextStyle(color: fg, fontSize: 13, fontWeight: FontWeight.w700),
        ),
      ],
    ),
  );

  // ---- slide art ---------------------------------------------------------------------------------

  Widget _debtArt(Animation<double> t) {
    final count = CurvedAnimation(
      parent: t,
      curve: const Interval(0.15, 0.8, curve: Curves.easeOut),
    );
    return Padding(
      padding: const EdgeInsets.all(18),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _pop(
            t,
            0,
            _whiteCard(
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text('Müştəri', style: TextStyle(color: inkMuted, fontSize: 12)),
                  const Text(
                    'Elvin Həsənov',
                    style: TextStyle(color: navy, fontSize: 16, fontWeight: FontWeight.w700),
                  ),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      const Text('Qalan borc', style: TextStyle(color: inkMuted, fontSize: 13)),
                      const Spacer(),
                      AnimatedBuilder(
                        animation: count,
                        builder: (_, _) => Text(
                          '${(245 * count.value).round()} ₼',
                          style: const TextStyle(color: dangerColor, fontSize: 15, fontWeight: FontWeight.w800),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
          const Spacer(),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Flexible(
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  child: _pop(t, 0.25, _chip(Icons.chat_outlined, 'Xatırlat', gold, navy)),
                ),
              ),
              const SizedBox(width: 8),
              Flexible(
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  child: _pop(t, 0.45, _chip(Icons.check, 'Ödəniş alındı', successColor, Colors.white)),
                ),
              ),
            ],
          ),
          const Spacer(),
          _fade(
            t,
            0.55,
            const Text(
              'Son tarix keçəndə „gecikir“ xəbərdarlığı',
              textAlign: TextAlign.center,
              style: TextStyle(color: _muted, fontSize: 12),
            ),
          ),
        ],
      ),
    );
  }

  Widget _scanArt(Animation<double> t) {
    const bars = <double>[3, 6, 2, 5, 3, 7, 2, 4, 6, 3, 5, 2, 6];
    return Column(
      children: [
        const Spacer(),
        _pop(
          t,
          0,
          SizedBox(
            width: 170,
            height: 120,
            child: Stack(
              children: [
                Positioned.fill(
                  child: DecoratedBox(
                    decoration: BoxDecoration(
                      border: Border.all(color: gold, width: 2),
                      borderRadius: BorderRadius.circular(14),
                    ),
                  ),
                ),
                Center(
                  child: SizedBox(
                    height: 76,
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        for (final w in bars)
                          Container(width: w, margin: const EdgeInsets.only(right: 3), color: Colors.white),
                      ],
                    ),
                  ),
                ),
                AnimatedBuilder(
                  animation: _loop,
                  builder: (_, _) => Positioned(
                    left: 14,
                    right: 14,
                    top: 16 + 86 * Curves.easeInOut.transform(_loop.value),
                    child: Container(height: 2, color: dangerColor),
                  ),
                ),
              ],
            ),
          ),
        ),
        const Spacer(),
        Padding(
          padding: const EdgeInsets.fromLTRB(18, 0, 18, 18),
          child: _pop(
            t,
            0.4,
            _whiteCard(
              const Row(
                children: [
                  Icon(Icons.shopping_cart_outlined, size: 18, color: navy),
                  SizedBox(width: 6),
                  Expanded(
                    child: Text(
                      'Səbət · 3 məhsul',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(color: navy, fontSize: 13),
                    ),
                  ),
                  Text(
                    '24.50 ₼',
                    style: TextStyle(color: navy, fontSize: 14, fontWeight: FontWeight.w800),
                  ),
                ],
              ),
            ),
          ),
        ),
      ],
    );
  }

  Widget _stockArt(Animation<double> t) {
    const items = <(String, double, bool)>[
      ('Un', 0.75, false),
      ('Şəkər', 0.5, false),
      ('Yağ', 0.14, true),
      ('Çay', 0.95, false),
    ];
    return Stack(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(24, 48, 24, 18),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              for (var i = 0; i < items.length; i++)
                Expanded(
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 7),
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.end,
                      children: [
                        Expanded(
                          child: LayoutBuilder(
                            builder: (_, box) {
                              final grow = CurvedAnimation(
                                parent: t,
                                curve: Interval(0.1 * i, 0.5 + 0.1 * i, curve: Curves.easeOutCubic),
                              );
                              return AnimatedBuilder(
                                animation: grow,
                                builder: (_, _) => Align(
                                  alignment: Alignment.bottomCenter,
                                  child: Container(
                                    height: box.maxHeight * items[i].$2 * grow.value,
                                    decoration: BoxDecoration(
                                      color: items[i].$3 ? dangerColor : gold,
                                      borderRadius: const BorderRadius.vertical(top: Radius.circular(6)),
                                    ),
                                  ),
                                ),
                              );
                            },
                          ),
                        ),
                        const SizedBox(height: 6),
                        Text(items[i].$1, style: const TextStyle(color: _muted, fontSize: 12)),
                      ],
                    ),
                  ),
                ),
            ],
          ),
        ),
        Positioned(
          top: 14,
          right: 14,
          child: _pop(t, 0.55, _chip(Icons.warning_amber_rounded, 'Yağ az qalıb', dangerColor, Colors.white)),
        ),
      ],
    );
  }

  Widget _reportArt(Animation<double> t) {
    Widget note(IconData icon, String title, String sub) => _whiteCard(
      Row(
        children: [
          Icon(icon, size: 20, color: navy),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: const TextStyle(color: navy, fontSize: 13, fontWeight: FontWeight.w700),
                ),
                Text(sub, style: const TextStyle(color: inkMuted, fontSize: 12)),
              ],
            ),
          ),
        ],
      ),
    );
    return Padding(
      padding: const EdgeInsets.all(14),
      child: Column(
        children: [
          _dropIn(t, 0, note(Icons.notifications_outlined, 'Gün sonu hesabatı', 'Satış 1 240 ₼ · Nağd 860 · Kart 380')),
          const SizedBox(height: 10),
          _dropIn(t, 0.3, note(Icons.people_outline, 'İşçilər', 'Hər kəs yalnız öz bölməsini görür')),
          const Spacer(),
          AnimatedBuilder(
            animation: _loop,
            builder: (_, c) => Transform.scale(scale: 1 + 0.08 * Curves.easeInOut.transform(_loop.value), child: c),
            child: Container(
              width: 64,
              height: 64,
              decoration: const BoxDecoration(color: gold, shape: BoxShape.circle),
              child: const Icon(Icons.bar_chart_rounded, color: navy, size: 32),
            ),
          ),
          const Spacer(),
        ],
      ),
    );
  }
}
