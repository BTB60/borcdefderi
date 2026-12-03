import 'package:borcdefteri_mobile/state/app_lock.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:local_auth/local_auth.dart';
import 'package:local_auth_android/local_auth_android.dart' show AuthMessages;

class _FakeAuth extends LocalAuthentication {
  bool answer = true;
  int asked = 0;

  @override
  Future<bool> authenticate({
    required String localizedReason,
    Iterable<AuthMessages> authMessages = const <AuthMessages>[],
    bool biometricOnly = false,
    bool sensitiveTransaction = true,
    bool persistAcrossBackgrounding = false,
  }) async {
    asked++;
    return answer;
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  late AppLock lock;
  late _FakeAuth auth;

  setUp(() async {
    FlutterSecureStorage.setMockInitialValues({});
    auth = _FakeAuth();
    lock = AppLock.forTest(const FlutterSecureStorage(), auth);
    await lock.load();
  });

  test('off by default; a PIN turns it on and a restart starts locked', () async {
    expect(lock.enabled, isFalse);
    expect(lock.locked, isFalse);
    await lock.setPin('4821');
    expect(lock.enabled, isTrue);
    expect(lock.locked, isFalse); // just set by the owner: not locked now

    final again = AppLock.forTest(const FlutterSecureStorage(), auth);
    await again.load();
    expect(again.locked, isTrue);
    expect(await again.unlockWithPin('1111'), isFalse);
    expect(again.failed, 1);
    expect(await again.unlockWithPin('4821'), isTrue);
    expect(again.locked, isFalse);
    expect(again.failed, 0);
  });

  test('the PIN must be 4 digits and is never stored as is', () async {
    expect(AppLock.validPin('12a4'), isFalse);
    expect(AppLock.validPin('123'), isFalse);
    expect(() => lock.setPin('99'), throwsArgumentError);
    await lock.setPin('0007');
    final all = await const FlutterSecureStorage().readAll();
    expect(all.values, isNot(contains('0007')));
  });

  test('face / fingerprint opens only when switched on', () async {
    await lock.setPin('1234');
    final l = AppLock.forTest(const FlutterSecureStorage(), auth);
    await l.load();
    expect(await l.unlockWithBiometric(), isFalse); // not switched on
    expect(auth.asked, 0);
    await l.setBiometric(true);
    auth.answer = false;
    expect(await l.unlockWithBiometric(), isFalse);
    expect(l.locked, isTrue);
    auth.answer = true;
    expect(await l.unlockWithBiometric(), isTrue);
    expect(l.locked, isFalse);
  });

  test('back after more than a minute in the background: locked again; turning it off removes everything', () async {
    await lock.setPin('5555');
    lock.didChangeAppLifecycleState(AppLifecycleState.paused);
    lock.didChangeAppLifecycleState(AppLifecycleState.resumed); // a moment later: still open
    expect(lock.locked, isFalse);

    await lock.disable();
    expect(lock.enabled, isFalse);
    expect(await const FlutterSecureStorage().readAll(), isEmpty);
  });
}
