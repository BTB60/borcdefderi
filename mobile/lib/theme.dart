import 'package:flutter/material.dart';

const navy = Color(0xFF101C35);
const gold = Color(0xFFD6AD60);
const canvas = Color(0xFFF5F7FB);

/// Shared tones so every screen uses the same greys, lines and status colours.
const inkMuted = Color(0xFF5B6478);
const lineColor = Color(0xFFE8ECF3);
const fieldBorder = Color(0xFFC9D0DC);
const successColor = Color(0xFF1F7A3A);
const dangerColor = Color(0xFFB42318);

ThemeData buildTheme() {
  final scheme = ColorScheme.fromSeed(seedColor: navy, primary: navy, secondary: gold, surface: Colors.white);
  final base = ThemeData(useMaterial3: true, colorScheme: scheme);
  // one calm type scale: bold navy titles, readable body, muted secondary text
  final text = base.textTheme.apply(bodyColor: navy, displayColor: navy).copyWith(
        titleLarge: base.textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800, color: navy, letterSpacing: -0.3),
        titleMedium: base.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700, color: navy),
        titleSmall: base.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700, color: navy),
        bodySmall: base.textTheme.bodySmall?.copyWith(color: inkMuted),
        labelLarge: base.textTheme.labelLarge?.copyWith(fontWeight: FontWeight.w700),
      );
  final rounded14 = RoundedRectangleBorder(borderRadius: BorderRadius.circular(14));
  const buttonText = TextStyle(fontSize: 15, fontWeight: FontWeight.w700);
  return base.copyWith(
    textTheme: text,
    scaffoldBackgroundColor: canvas,
    dividerColor: lineColor,
    dividerTheme: const DividerThemeData(color: lineColor, thickness: 1, space: 1),
    appBarTheme: const AppBarTheme(
      backgroundColor: canvas,
      foregroundColor: navy,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      scrolledUnderElevation: 0.5,
      centerTitle: false,
      titleTextStyle: TextStyle(fontSize: 21, fontWeight: FontWeight.w800, color: navy, letterSpacing: -0.3),
    ),
    cardTheme: CardThemeData(
      color: Colors.white,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      margin: const EdgeInsets.symmetric(vertical: 5),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18), side: const BorderSide(color: lineColor)),
    ),
    listTileTheme: ListTileThemeData(
      iconColor: navy,
      minVerticalPadding: 10,
      titleTextStyle: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: navy),
      subtitleTextStyle: const TextStyle(fontSize: 13, color: inkMuted, height: 1.35),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
    ),
    // Box border whose label floats INSIDE the field (not onto the top line), so fields stacked without spacing never
    // overlap each other's labels.
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: Colors.white,
      contentPadding: const EdgeInsets.fromLTRB(16, 14, 16, 14),
      hintStyle: const TextStyle(color: Color(0xFF8A93A6)),
      labelStyle: const TextStyle(color: inkMuted),
      border: const BoxInputBorder(borderSide: BorderSide(color: fieldBorder), radius: 14),
      enabledBorder: const BoxInputBorder(borderSide: BorderSide(color: fieldBorder), radius: 14),
      disabledBorder: BoxInputBorder(borderSide: BorderSide(color: Colors.grey.shade300), radius: 14),
      focusedBorder: const BoxInputBorder(borderSide: BorderSide(color: gold, width: 2), radius: 14),
      errorBorder: BoxInputBorder(borderSide: BorderSide(color: Colors.red.shade400), radius: 14),
      focusedErrorBorder: BoxInputBorder(borderSide: BorderSide(color: Colors.red.shade700, width: 2), radius: 14),
      floatingLabelStyle: const TextStyle(color: navy, fontWeight: FontWeight.w600),
    ),
    // big, easy-to-hit buttons everywhere (at least 48 px tall)
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: navy,
        foregroundColor: Colors.white,
        minimumSize: const Size(48, 50),
        padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 20),
        shape: rounded14,
        textStyle: buttonText,
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: navy,
        minimumSize: const Size(48, 50),
        padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 18),
        side: const BorderSide(color: fieldBorder),
        shape: rounded14,
        textStyle: buttonText,
      ),
    ),
    elevatedButtonTheme: ElevatedButtonThemeData(
      style: ElevatedButton.styleFrom(
        backgroundColor: Colors.white,
        foregroundColor: navy,
        elevation: 0,
        minimumSize: const Size(48, 50),
        shape: rounded14,
        side: const BorderSide(color: lineColor),
        textStyle: buttonText,
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(
        foregroundColor: const Color(0xFF2B4C9B),
        minimumSize: const Size(48, 44),
        shape: rounded14,
        textStyle: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700),
      ),
    ),
    floatingActionButtonTheme: FloatingActionButtonThemeData(
      backgroundColor: gold,
      foregroundColor: navy,
      elevation: 3,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
      extendedTextStyle: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
    ),
    chipTheme: ChipThemeData(
      backgroundColor: Colors.white,
      selectedColor: gold.withValues(alpha: 0.30),
      side: const BorderSide(color: Color(0xFFE3E7EF)),
      shape: const StadiumBorder(),
      labelStyle: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: navy),
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 6),
    ),
    segmentedButtonTheme: SegmentedButtonThemeData(
      style: SegmentedButton.styleFrom(
        selectedBackgroundColor: navy,
        selectedForegroundColor: Colors.white,
        foregroundColor: navy,
        side: const BorderSide(color: fieldBorder),
        textStyle: const TextStyle(fontWeight: FontWeight.w600),
      ),
    ),
    tabBarTheme: const TabBarThemeData(
      labelColor: navy,
      unselectedLabelColor: inkMuted,
      indicatorColor: gold,
      dividerColor: lineColor,
      labelStyle: TextStyle(fontWeight: FontWeight.w700),
      unselectedLabelStyle: TextStyle(fontWeight: FontWeight.w600),
    ),
    bottomSheetTheme: const BottomSheetThemeData(
      backgroundColor: Colors.white,
      surfaceTintColor: Colors.transparent,
      dragHandleColor: Color(0xFFD5DAE4),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(28))),
    ),
    dialogTheme: DialogThemeData(
      backgroundColor: Colors.white,
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
      titleTextStyle: const TextStyle(fontSize: 19, fontWeight: FontWeight.w800, color: navy),
      contentTextStyle: const TextStyle(fontSize: 15, color: Color(0xFF3B4560), height: 1.4),
    ),
    snackBarTheme: SnackBarThemeData(
      behavior: SnackBarBehavior.floating,
      backgroundColor: navy,
      contentTextStyle: const TextStyle(color: Colors.white, fontSize: 14, fontWeight: FontWeight.w500),
      actionTextColor: gold,
      shape: rounded14,
    ),
    popupMenuTheme: PopupMenuThemeData(color: Colors.white, surfaceTintColor: Colors.transparent, shape: rounded14),
    progressIndicatorTheme: const ProgressIndicatorThemeData(color: navy),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: Colors.white,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      height: 70,
      indicatorColor: gold.withValues(alpha: 0.30),
      iconTheme: WidgetStateProperty.resolveWith(
          (s) => IconThemeData(color: s.contains(WidgetState.selected) ? navy : inkMuted, size: 24)),
      labelTextStyle: WidgetStateProperty.resolveWith((s) => TextStyle(
          fontSize: 12,
          fontWeight: s.contains(WidgetState.selected) ? FontWeight.w700 : FontWeight.w600,
          color: s.contains(WidgetState.selected) ? navy : inkMuted)),
    ),
  );
}

/// Rounded box around a text field. Unlike [OutlineInputBorder] it is not an "outline" border, so the floating label
/// stays inside the box instead of sitting on (and sticking out of) the top edge.
class BoxInputBorder extends InputBorder {
  const BoxInputBorder({super.borderSide = const BorderSide(), this.radius = 12});

  final double radius;

  @override
  bool get isOutline => false;

  @override
  EdgeInsetsGeometry get dimensions => EdgeInsets.all(borderSide.width);

  @override
  BoxInputBorder copyWith({BorderSide? borderSide}) => BoxInputBorder(borderSide: borderSide ?? this.borderSide, radius: radius);

  RRect _rrect(Rect rect) => RRect.fromRectAndRadius(rect, Radius.circular(radius));

  @override
  Path getInnerPath(Rect rect, {TextDirection? textDirection}) =>
      Path()..addRRect(_rrect(rect).deflate(borderSide.width));

  @override
  Path getOuterPath(Rect rect, {TextDirection? textDirection}) => Path()..addRRect(_rrect(rect));

  @override
  void paintInterior(Canvas canvas, Rect rect, Paint paint, {TextDirection? textDirection}) =>
      canvas.drawRRect(_rrect(rect), paint);

  @override
  bool get preferPaintInterior => true;

  @override
  void paint(Canvas canvas, Rect rect,
      {double? gapStart, double gapExtent = 0.0, double gapPercentage = 0.0, TextDirection? textDirection}) {
    if (borderSide.style == BorderStyle.none) return;
    canvas.drawRRect(_rrect(rect).deflate(borderSide.width / 2), borderSide.toPaint());
  }

  @override
  ShapeBorder scale(double t) => BoxInputBorder(borderSide: borderSide.scale(t), radius: radius * t);

  @override
  bool operator ==(Object other) => other is BoxInputBorder && other.borderSide == borderSide && other.radius == radius;

  @override
  int get hashCode => Object.hash(borderSide, radius);
}
