import 'package:flutter/material.dart';

const navy = Color(0xFF14233B);
const gold = Color(0xFFE2B660);
const canvas = Color(0xFFF4F6F9);
const inkMuted = Color(0xFF718096);
const line = Color(0xFFE6EAF0);

ThemeData buildTheme() {
  final scheme = ColorScheme.fromSeed(
    seedColor: navy,
    primary: navy,
    secondary: gold,
    surface: Colors.white,
    error: const Color(0xFFB54745),
  );
  return ThemeData(
    useMaterial3: true,
    colorScheme: scheme,
    scaffoldBackgroundColor: canvas,
    appBarTheme: const AppBarTheme(
      backgroundColor: Colors.white,
      foregroundColor: navy,
      elevation: 0,
      scrolledUnderElevation: 0,
      centerTitle: false,
      titleTextStyle: TextStyle(color: navy, fontSize: 20, fontWeight: FontWeight.w700),
      iconTheme: IconThemeData(color: navy),
    ),
    cardTheme: CardThemeData(
      color: Colors.white,
      elevation: 0,
      margin: const EdgeInsets.symmetric(vertical: 5),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18), side: const BorderSide(color: line)),
    ),
    listTileTheme: const ListTileThemeData(
      iconColor: inkMuted,
      contentPadding: EdgeInsets.symmetric(horizontal: 16, vertical: 4),
      minVerticalPadding: 8,
      titleTextStyle: TextStyle(color: navy, fontSize: 15, fontWeight: FontWeight.w600),
      subtitleTextStyle: TextStyle(color: inkMuted, fontSize: 13, height: 1.4),
    ),
    dividerTheme: const DividerThemeData(color: line, thickness: 1, space: 1),
    snackBarTheme: SnackBarThemeData(
      behavior: SnackBarBehavior.floating,
      backgroundColor: navy,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
    ),
    bottomSheetTheme: const BottomSheetThemeData(
      backgroundColor: Colors.white,
      surfaceTintColor: Colors.transparent,
      showDragHandle: true,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
    ),
    dialogTheme: DialogThemeData(
      backgroundColor: Colors.white,
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
    ),
    progressIndicatorTheme: const ProgressIndicatorThemeData(color: navy),
    // Box border whose label floats INSIDE the field (not onto the top line), so fields stacked without spacing never
    // overlap each other's labels.
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: Colors.white,
      contentPadding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
      border: BoxInputBorder(borderSide: BorderSide(color: Colors.grey.shade400)),
      enabledBorder: BoxInputBorder(borderSide: BorderSide(color: Colors.grey.shade400)),
      disabledBorder: BoxInputBorder(borderSide: BorderSide(color: Colors.grey.shade300)),
      focusedBorder: const BoxInputBorder(borderSide: BorderSide(color: gold, width: 2)),
      errorBorder: BoxInputBorder(borderSide: BorderSide(color: Colors.red.shade400)),
      focusedErrorBorder: BoxInputBorder(borderSide: BorderSide(color: Colors.red.shade700, width: 2)),
      floatingLabelStyle: const TextStyle(color: navy, fontWeight: FontWeight.w600),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: navy,
        foregroundColor: Colors.white,
        padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 20),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      ),
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: Colors.white,
      indicatorColor: gold.withValues(alpha: 0.22),
      height: 72,
      elevation: 0,
      labelBehavior: NavigationDestinationLabelBehavior.alwaysShow,
      labelTextStyle: WidgetStateProperty.resolveWith((states) => TextStyle(
            fontSize: 11,
            fontWeight: states.contains(WidgetState.selected) ? FontWeight.w700 : FontWeight.w500,
            color: states.contains(WidgetState.selected) ? navy : inkMuted,
          )),
      iconTheme: WidgetStateProperty.resolveWith((states) => IconThemeData(
            size: 22,
            color: states.contains(WidgetState.selected) ? navy : inkMuted,
          )),
    ),
    floatingActionButtonTheme: FloatingActionButtonThemeData(
      backgroundColor: navy,
      foregroundColor: Colors.white,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
    ),
    chipTheme: ChipThemeData(
      backgroundColor: Colors.white,
      selectedColor: gold.withValues(alpha: 0.24),
      side: const BorderSide(color: line),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
      labelStyle: const TextStyle(color: navy, fontWeight: FontWeight.w600),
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
