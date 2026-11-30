import 'package:borcdefteri_mobile/screens/onboarding_screen.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  Future<void> pump(WidgetTester tester, VoidCallback onDone) async {
    await tester.binding.setSurfaceSize(const Size(400, 820));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    await tester.pumpWidget(MaterialApp(home: OnboardingScreen(onDone: onDone, autoAdvance: null)));
    await tester.pump(const Duration(seconds: 2));
  }

  testWidgets('walks through four slides and remembers it was seen', (tester) async {
    SharedPreferences.setMockInitialValues({});
    expect(await OnboardingScreen.shouldShow(), isTrue);
    var done = false;
    await pump(tester, () => done = true);

    expect(find.textContaining('Kağız dəftəri', findRichText: true), findsOneWidget);
    for (var i = 0; i < 3; i++) {
      await tester.tap(find.text('İrəli'));
      await tester.pump(const Duration(seconds: 1));
      await tester.pump(const Duration(seconds: 2));
    }
    expect(find.textContaining('cibinizdə', findRichText: true), findsOneWidget);
    expect(find.text('Keç'), findsNothing);

    await tester.tap(find.text('Başla'));
    await tester.pump();
    expect(done, isTrue);
    expect(await OnboardingScreen.shouldShow(), isFalse);
  });

  testWidgets('skip closes it at once', (tester) async {
    SharedPreferences.setMockInitialValues({});
    var done = false;
    await pump(tester, () => done = true);
    await tester.tap(find.text('Keç'));
    await tester.pump();
    expect(done, isTrue);
    expect(await OnboardingScreen.shouldShow(), isFalse);
  });
}
