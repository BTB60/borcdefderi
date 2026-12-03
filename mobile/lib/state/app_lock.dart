import 'dart:convert';
import 'dart:math';

import 'package:crypto/crypto.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:local_auth/local_auth.dart';
import 'package:local_auth_android/local_auth_android.dart';
import 'package:local_auth_darwin/local_auth_darwin.dart';

/// Tətbiq kilidi: a 4-digit PIN kept on this phone (salted SHA-256 hash, never the PIN itself) and, if the owner
/// wants, face / fingerprint to open. The app locks when it starts and when it comes back after more than
/// [grace] in the background. Forgetting the PIN: "Çıxış et" on the lock screen signs out and removes the lock.
class AppLock extends ChangeNotifier with WidgetsBindingObserver {
  AppLock._({FlutterSecureStorage? storage, LocalAuthentication? auth})
      : _storage = storage ?? const FlutterSecureStorage(),
        _auth = auth ?? LocalAuthentication();

  static final instance = AppLock._();

  /// For the tests: an instance with its own storage and authenticator.
  @visibleForTesting
  factory AppLock.forTest(FlutterSecureStorage storage, LocalAuthentication auth) => AppLock._(storage: storage, auth: auth);

  static const grace = Duration(minutes: 1);
  static const maxAttempts = 5;
  static const _hashKey = 'app_lock_pin_hash';
  static const _saltKey = 'app_lock_pin_salt';
  static const _bioKey = 'app_lock_biometric';

  final FlutterSecureStorage _storage;
  final LocalAuthentication _auth;

  bool _enabled = false;
  bool _biometric = false;
  bool _locked = false;
  bool _loaded = false;
  int failed = 0;
  DateTime? _pausedAt;

  bool get enabled => _enabled;
  bool get biometric => _biometric;
  bool get locked => _enabled && _locked;
  bool get loaded => _loaded;

  /// Reads the settings; a phone with a PIN starts locked.
  Future<void> load() async {
    try {
      _enabled = (await _storage.read(key: _hashKey)) != null;
      _biometric = _enabled && (await _storage.read(key: _bioKey)) == '1';
    } catch (_) {
      _enabled = false;
      _biometric = false;
    }
    _locked = _enabled;
    _loaded = true;
    WidgetsBinding.instance.addObserver(this);
    notifyListeners();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (!_enabled) return;
    if (state == AppLifecycleState.paused || state == AppLifecycleState.hidden) {
      _pausedAt ??= DateTime.now();
    } else if (state == AppLifecycleState.resumed) {
      final away = _pausedAt == null ? Duration.zero : DateTime.now().difference(_pausedAt!);
      _pausedAt = null;
      if (away > grace && !_locked) {
        _locked = true;
        failed = 0;
        notifyListeners();
      }
    }
  }

  /// Face / fingerprint (or the phone's own screen lock) is set up on this phone.
  Future<bool> biometricAvailable() async {
    try {
      return await _auth.isDeviceSupported() && await _auth.canCheckBiometrics && (await _auth.getAvailableBiometrics()).isNotEmpty;
    } catch (_) {
      return false;
    }
  }

  static String _hash(String salt, String pin) => sha256.convert(utf8.encode('$salt:$pin')).toString();

  static bool validPin(String pin) => RegExp(r'^\d{4}$').hasMatch(pin);

  /// Turns the lock on (or changes the PIN).
  Future<void> setPin(String pin) async {
    if (!validPin(pin)) throw ArgumentError('PIN 4 rəqəm olmalıdır');
    final r = Random.secure();
    final salt = base64Url.encode(List<int>.generate(16, (_) => r.nextInt(256)));
    await _storage.write(key: _saltKey, value: salt);
    await _storage.write(key: _hashKey, value: _hash(salt, pin));
    _enabled = true;
    _locked = false;
    failed = 0;
    notifyListeners();
  }

  /// Turns the lock off (PIN and face / fingerprint).
  Future<void> disable() async {
    await _storage.delete(key: _hashKey);
    await _storage.delete(key: _saltKey);
    await _storage.delete(key: _bioKey);
    _enabled = false;
    _biometric = false;
    _locked = false;
    failed = 0;
    notifyListeners();
  }

  Future<void> setBiometric(bool on) async {
    if (!_enabled) return;
    await _storage.write(key: _bioKey, value: on ? '1' : '0');
    _biometric = on;
    notifyListeners();
  }

  Future<bool> checkPin(String pin) async {
    final salt = await _storage.read(key: _saltKey);
    final hash = await _storage.read(key: _hashKey);
    return salt != null && hash != null && _hash(salt, pin) == hash;
  }

  /// The lock screen: the right PIN opens; a wrong one counts.
  Future<bool> unlockWithPin(String pin) async {
    if (await checkPin(pin)) {
      _unlock();
      return true;
    }
    failed++;
    notifyListeners();
    return false;
  }

  /// The lock screen: face / fingerprint (the phone's own dialog).
  Future<bool> unlockWithBiometric() async {
    if (!_biometric) return false;
    try {
      final ok = await _auth.authenticate(
        localizedReason: 'HesabPro-nu açmaq üçün',
        biometricOnly: true,
        persistAcrossBackgrounding: true,
        authMessages: const [
          AndroidAuthMessages(signInTitle: 'HesabPro', signInHint: 'Üz və ya barmaq izi', cancelButton: 'PIN daxil et'),
          IOSAuthMessages(cancelButton: 'PIN daxil et'),
        ],
      );
      if (ok) _unlock();
      return ok;
    } catch (_) {
      return false;
    }
  }

  void _unlock() {
    _locked = false;
    failed = 0;
    _pausedAt = null;
    notifyListeners();
  }
}
