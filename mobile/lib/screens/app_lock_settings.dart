import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../state/app_lock.dart';
import '../theme.dart';

/// Parametrlər → "Tətbiq kilidi": PIN on / off, face / fingerprint, change the PIN. Kept on this phone only.
class AppLockSettings extends StatefulWidget {
  const AppLockSettings({super.key, this.lock});

  final AppLock? lock;

  @override
  State<AppLockSettings> createState() => _AppLockSettingsState();
}

class _AppLockSettingsState extends State<AppLockSettings> {
  late final AppLock _lock = widget.lock ?? AppLock.instance;
  bool? _bioAvailable;

  @override
  void initState() {
    super.initState();
    _lock.biometricAvailable().then((v) {
      if (mounted) setState(() => _bioAvailable = v);
    });
  }

  void _snack(String text) => ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text)));

  /// Asks for a new PIN twice; null when cancelled.
  Future<String?> _askNewPin() async {
    final first = await _pinDialog('Yeni PIN (4 rəqəm)');
    if (first == null) return null;
    final second = await _pinDialog('PIN-i təkrar yazın');
    if (second == null) return null;
    if (first != second) {
      _snack('PIN-lər eyni deyil');
      return null;
    }
    return first;
  }

  Future<String?> _pinDialog(String title) {
    final ctrl = TextEditingController();
    return showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(title),
        content: TextField(
          controller: ctrl,
          autofocus: true,
          obscureText: true,
          keyboardType: TextInputType.number,
          maxLength: 4,
          inputFormatters: [FilteringTextInputFormatter.digitsOnly],
          textAlign: TextAlign.center,
          style: const TextStyle(fontSize: 28, letterSpacing: 12),
          decoration: const InputDecoration(counterText: ''),
          onSubmitted: (v) => AppLock.validPin(v) ? Navigator.pop(ctx, v) : null,
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Ləğv et')),
          FilledButton(
            onPressed: () => AppLock.validPin(ctrl.text) ? Navigator.pop(ctx, ctrl.text) : null,
            child: const Text('Davam'),
          ),
        ],
      ),
    );
  }

  Future<void> _toggle(bool on) async {
    if (on) {
      final pin = await _askNewPin();
      if (pin == null) return;
      await _lock.setPin(pin);
      _snack('Tətbiq kilidi açıldı');
    } else {
      final pin = await _pinDialog('Kilidi söndürmək üçün PIN');
      if (pin == null) return;
      if (!await _lock.checkPin(pin)) {
        _snack('PIN yanlışdır');
        return;
      }
      await _lock.disable();
      _snack('Tətbiq kilidi söndürüldü');
    }
    if (mounted) setState(() {});
  }

  Future<void> _change() async {
    final old = await _pinDialog('Hazırkı PIN');
    if (old == null) return;
    if (!await _lock.checkPin(old)) {
      _snack('PIN yanlışdır');
      return;
    }
    final pin = await _askNewPin();
    if (pin == null) return;
    await _lock.setPin(pin);
    _snack('PIN dəyişdirildi');
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: _lock,
      builder: (context, _) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text('Tətbiq açılanda və 1 dəqiqədən çox arxa fonda qalanda PIN və ya üz / barmaq izi soruşulur. Yalnız bu telefonda işləyir.',
            style: TextStyle(color: Colors.grey.shade600, fontSize: 13)),
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          value: _lock.enabled,
          activeThumbColor: gold,
          title: const Text('PIN ilə kilid'),
          onChanged: _toggle,
        ),
        if (_lock.enabled)
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            value: _lock.biometric,
            activeThumbColor: gold,
            title: const Text('Üz / barmaq izi ilə aç'),
            subtitle: _bioAvailable == false
                ? const Text('Telefonda üz və ya barmaq izi qurulmayıb (telefonun parametrlərində əlavə edin)')
                : null,
            onChanged: _bioAvailable == true ? (v) => _lock.setBiometric(v) : null,
          ),
        if (_lock.enabled)
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: const Icon(Icons.pin_outlined, color: navy),
            title: const Text('PIN-i dəyiş'),
            trailing: const Icon(Icons.chevron_right),
            onTap: _change,
          ),
      ]),
    );
  }
}
