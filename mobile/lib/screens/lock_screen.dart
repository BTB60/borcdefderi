import 'package:flutter/material.dart';

import '../state/app_lock.dart';
import '../state/session.dart';
import '../theme.dart';

/// Tətbiq kilidi ekranı: face / fingerprint opens it at once (if switched on), otherwise the 4-digit PIN.
/// After [AppLock.maxAttempts] wrong PINs only "Çıxış et" is left (sign out — the lock goes with it).
class LockScreen extends StatefulWidget {
  const LockScreen({super.key, required this.lock, required this.session});

  final AppLock lock;
  final Session session;

  @override
  State<LockScreen> createState() => _LockScreenState();
}

class _LockScreenState extends State<LockScreen> {
  String _pin = '';
  String? _error;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    // the phone's own face / fingerprint dialog right away
    if (widget.lock.biometric) WidgetsBinding.instance.addPostFrameCallback((_) => _bio());
  }

  Future<void> _bio() async {
    if (_busy) return;
    setState(() => _busy = true);
    await widget.lock.unlockWithBiometric();
    if (mounted) setState(() => _busy = false);
  }

  Future<void> _digit(String d) async {
    if (_busy || _pin.length >= 4 || _blocked) return;
    setState(() {
      _pin += d;
      _error = null;
    });
    if (_pin.length == 4) {
      setState(() => _busy = true);
      final ok = await widget.lock.unlockWithPin(_pin);
      if (!mounted) return;
      setState(() {
        _busy = false;
        _pin = '';
        if (!ok) {
          final left = AppLock.maxAttempts - widget.lock.failed;
          _error = left > 0 ? 'PIN yanlışdır · $left cəhd qalıb' : 'Çox yanlış cəhd. Çıxış edib yenidən daxil olun.';
        }
      });
    }
  }

  bool get _blocked => widget.lock.failed >= AppLock.maxAttempts;

  Future<void> _signOut() async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Çıxış edilsin?'),
        content: const Text('PIN-i unutmusunuzsa, çıxış edib e-poçt və şifrə ilə yenidən daxil olun. Tətbiq kilidi söndürüləcək.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Geri')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Çıxış et')),
        ],
      ),
    );
    if (ok != true) return;
    await widget.lock.disable();
    await widget.session.logout();
  }

  Widget _key(String label, {VoidCallback? onTap, Widget? child}) => SizedBox(
        width: 76,
        height: 76,
        child: Material(
          color: Colors.white.withValues(alpha: 0.08),
          shape: const CircleBorder(),
          child: InkWell(
            customBorder: const CircleBorder(),
            onTap: onTap,
            child: Center(child: child ?? Text(label, style: const TextStyle(fontSize: 28, fontWeight: FontWeight.w600, color: Colors.white))),
          ),
        ),
      );

  @override
  Widget build(BuildContext context) {
    final rows = [
      ['1', '2', '3'],
      ['4', '5', '6'],
      ['7', '8', '9'],
    ];
    return Scaffold(
      backgroundColor: navy,
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              const Icon(Icons.lock_outline, color: gold, size: 44),
              const SizedBox(height: 12),
              const Text('HesabPro kilidlidir', style: TextStyle(color: Colors.white, fontSize: 22, fontWeight: FontWeight.w800)),
              const SizedBox(height: 6),
              Text(widget.session.me?.storeName ?? '', style: const TextStyle(color: Colors.white70)),
              const SizedBox(height: 24),
              Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                for (var i = 0; i < 4; i++)
                  Container(
                    margin: const EdgeInsets.symmetric(horizontal: 9),
                    width: 16,
                    height: 16,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: i < _pin.length ? gold : Colors.transparent,
                      border: Border.all(color: gold, width: 2),
                    ),
                  ),
              ]),
              SizedBox(
                height: 36,
                child: Center(child: Text(_error ?? '', style: const TextStyle(color: Color(0xFFFF8A80)))),
              ),
              for (final r in rows)
                Padding(
                  padding: const EdgeInsets.only(bottom: 14),
                  child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                    for (final d in r) Padding(padding: const EdgeInsets.symmetric(horizontal: 10), child: _key(d, onTap: () => _digit(d))),
                  ]),
                ),
              Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 10),
                  child: widget.lock.biometric
                      ? _key('', onTap: _bio, child: const Icon(Icons.fingerprint, color: gold, size: 34))
                      : const SizedBox(width: 76, height: 76),
                ),
                Padding(padding: const EdgeInsets.symmetric(horizontal: 10), child: _key('0', onTap: () => _digit('0'))),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 10),
                  child: _key('', onTap: () => setState(() => _pin = _pin.isEmpty ? '' : _pin.substring(0, _pin.length - 1)),
                      child: const Icon(Icons.backspace_outlined, color: Colors.white70)),
                ),
              ]),
              const SizedBox(height: 12),
              TextButton(onPressed: _signOut, child: const Text('PIN-i unutmusunuz? Çıxış edin', style: TextStyle(color: Colors.white70))),
            ]),
          ),
        ),
      ),
    );
  }
}
