import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';

import 'api/api_client.dart';
import 'config.dart';
import 'screens/admin_screens.dart';
import 'screens/auth_screens.dart';
import 'screens/home_shell.dart';
import 'screens/lock_screen.dart';
import 'screens/onboarding_screen.dart';
import 'screens/password_screens.dart';
import 'screens/subscription_expired_screen.dart';
import 'state/app_lock.dart';
import 'state/notification_alerts.dart';
import 'state/push.dart';
import 'state/session.dart';
import 'theme.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final api = ApiClient(baseUrl: apiBaseUrl)..warmUp();
  final session = Session(api: api, tokens: SecureTokenStore());
  await AppLock.instance.load(); // Tətbiq kilidi: a phone with a PIN starts locked
  var wasSignedIn = false;
  session.addListener(() {
    // signing out removes the lock, so the next person on this phone is not stuck with someone else's PIN
    if (wasSignedIn && !session.isSignedIn && !session.restoring) AppLock.instance.disable();
    wasSignedIn = session.isSignedIn;
  });
  NotificationAlerts(session).start();
  Push.start(session); // instant alerts when the Firebase keys are built in; otherwise nothing changes
  final onboarding = await OnboardingScreen.shouldShow();
  runApp(BorcdefteriApp(session: session, showOnboarding: onboarding));
}

class BorcdefteriApp extends StatefulWidget {
  const BorcdefteriApp({super.key, required this.session, this.showOnboarding = false});

  final Session session;

  /// First launch: the animated intro comes before the sign-in screen (never for someone already signed in).
  final bool showOnboarding;

  @override
  State<BorcdefteriApp> createState() => _BorcdefteriAppState();
}

class _BorcdefteriAppState extends State<BorcdefteriApp> {
  late bool _onboarding = widget.showOnboarding;

  @override
  void initState() {
    super.initState();
    widget.session.restore();
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'HesabPro',
      navigatorKey: NotificationAlerts.navigatorKey, // the notification banner and "open Bildirişlər" use it
      debugShowCheckedModeBanner: false,
      theme: buildTheme(),
      locale: const Locale('az'),
      // Material texts (date pickers, dialogs) in Azerbaijani; without these delegates every date picker fails.
      localizationsDelegates: GlobalMaterialLocalizations.delegates,
      supportedLocales: const [Locale('az'), Locale('en')],
      // Tətbiq kilidi over every screen while it is locked (its own navigator, so its dialogs work)
      builder: (context, child) => ListenableBuilder(
        listenable: Listenable.merge([AppLock.instance, widget.session]),
        builder: (context, _) {
          final showLock = AppLock.instance.locked && widget.session.isSignedIn && !widget.session.restoring;
          return Stack(children: [
            ?child,
            if (showLock)
              Positioned.fill(
                // its own hero scope: sharing the app's HeroController breaks the app's navigator once this one goes
                child: HeroControllerScope.none(
                  child: Navigator(
                    onGenerateRoute: (_) => MaterialPageRoute(
                      builder: (_) => LockScreen(lock: AppLock.instance, session: widget.session),
                    ),
                  ),
                ),
              ),
          ]);
        },
      ),
      home: ListenableBuilder(
        listenable: widget.session,
        builder: (context, _) {
          final session = widget.session;
          if (session.restoring) {
            return const Scaffold(body: Center(child: CircularProgressIndicator()));
          }
          if (!session.isSignedIn && session.restoreError != null) {
            return Scaffold(
              body: SafeArea(
                child: Center(
                  child: Padding(
                    padding: const EdgeInsets.all(24),
                    child: Column(mainAxisSize: MainAxisSize.min, children: [
                      const Icon(Icons.cloud_off, size: 48),
                      const SizedBox(height: 12),
                      Text(session.restoreError!, textAlign: TextAlign.center),
                      const SizedBox(height: 16),
                      FilledButton(onPressed: session.restore, child: const Text('Yenidən cəhd et')),
                      TextButton(onPressed: session.logout, child: const Text('Çıxış')),
                    ]),
                  ),
                ),
              ),
            );
          }
          if (!session.isSignedIn && _onboarding) {
            return OnboardingScreen(onDone: () => setState(() => _onboarding = false));
          }
          if (!session.isSignedIn) {
            return AuthScreen(session: session);
          }
          if (session.me!.mustChangePassword) {
            return ForcePasswordChangeScreen(session: session);
          }
          if (session.me!.isPlatformAdmin) {
            return AdminHome(session: session);
          }
          if (session.subscriptionBlocked) {
            return SubscriptionExpiredScreen(session: session);
          }
          return HomeShell(session: session);
        },
      ),
    );
  }
}
