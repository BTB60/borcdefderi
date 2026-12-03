# HesabPro mobil tətbiqi (Flutter)

Bu sənəd mobil tətbiqin hazırkı funksiyalarını və iOS build addımlarını təsvir edir.
Kod: `mobile/` (Flutter, Dart ^3.13). Versiya: `mobile/pubspec.yaml` → `version`.

## Server

- Production API: `https://api.hesabpro.cloud` (Hostinger VPS, bax `docs/VPS.md`). Köhnə APK-lar hələ `https://borcdefderi.onrender.com`-a müraciət edir.
- Build zamanı ötürülür: `--dart-define=API_URL=https://api.hesabpro.cloud`
  (verilməsə `http://10.0.2.2:8080` — yalnız Android emulyator üçün).
- Web: `https://hesabpro.cloud` (şifrə bərpa linkləri buraya gedir: `/sifre-berpa`).

## Ekranlar və funksiyalar

Aşağı panel (icazəyə görə): **Panel** (sahib və ya REPORTS), **Borclar**, **Ödənişlər**, **Daha**.

| Bölmə | Fayl | Nə edir |
|---|---|---|
| Giriş / qeydiyyat / şifrə | `auth_screens.dart`, `password_screens.dart` | Giriş, qeydiyyat, "Şifrəni unutdum" (e-poçt linki), məcburi şifrə dəyişmə |
| Panel | `dashboard_screen.dart`, `finance_cards.dart` | Sürətli düymələr (Satış, Anbar, Kassa, Xərclər); kartlar: **Toplam borc** (bütün açıq borclar), Ödədiyim, Aktiv/Bitmiş borclar, Müştəri borcu, Şirkətlər bizə borcludur, Bu gün yazılan, Gecikmiş, Aktiv müştərilər, Alınan ödənişlər, Şirkətlərə borcum, Şirkət borcu yaz. Hər kart öz siyahısını açır (axtarış, tarix, müştəri/şirkət filtri) |
| Borclar | `debts_screen.dart`, `debt_edit_sheet.dart`, `debt_increase_sheet.dart`, `account_sheet.dart`, `payment_edit_sheet.dart` | Bir ekranda 3 bölmə tab kimi (Müştərilər / Alacaq / Borcumuz): ümumi qalıq, ödənilən, gecikmiş borclar (`status=OVERDUE`), axtarış və filtrlər; borc kartında qalıq + ödənilmə zolağı, Zəng, WhatsApp, Borc artır, Redaktə; ödənişdən sonra təsdiq + çek; yeni borcda mövcud borc, canlı “köhnə → yeni” və istəyə bağlı son ödəmə tarixi; borc yaz, artır, redaktə, ödə; WhatsApp xatırlatma; tarixçədə ödənişə toxunanda sahib onu **düzəldə** və ya **ləğv edə** bilər; “Borc artırıldı” sətrinə toxunanda sahib artımı **ləğv edə** bilər (borc əvvəlki məbləğə qayıdır) |
| Ödənişlər | `payments_screen.dart`, `payment_edit_sheet.dart` | Ödəniş siyahısı, çek (PDF) paylaşma; ləğv edilmiş ödənişlər üstündən xətt çəkilmiş görünür və cəmə daxil olmur; yalnız mağaza sahibi ödənişə toxunub **düzəldə** (məbləğ, üsul, tarix, təsvir, qeyd) və ya səbəb yazıb **ləğv edə** bilər — borc qalığı və kassa serverdə avtomatik düzəlir |
| Müştərilər / Şirkətlər | `parties_screen.dart`, `party_profile_screen.dart` | Kart: tarixçə, qeydlər, çıxarış, kabinet linki, WhatsApp şablonları |
| Satış | `sales_screen.dart`, `barcode_scanner.dart` | Səbət, endirim, nağd/kart/nisyə, kamera ilə ardıcıl barkod skanı, çek, ləğv |
| Anbar | `inventory_screen.dart` | Məhsullar **şəkillə**; yazdıqca axtarış; skan → məhsul kartı (böyük şəkil, qiymət, qalıq); giriş/çıxış/düzəliş; yeni məhsul (barkod skanı + kamera/qalereyadan şəkil); şəkil dəyişmə; yuxarıda **Sayım** düyməsi |
| Anbar sayımı | `stock_count_screen.dart` | Sayımların siyahısı (+/− nəticə); **Yeni sayım** (bütün məhsullar və ya kateqoriya); məhsula toxun və ya **skan et** → sayılan miqdar (ardıcıl skan); sistem / sayılan / fərq (miqdar və ₼); filtr: sayılmayanlar, fərqi olanlar; **Tamamla** → fərqlər qalığa yazılır, sayım bağlanır; **sayım hesabatı** PDF/Excel paylaşma |
| Variantlar (ölçü / rəng) | `variants_sheet.dart` | Anbarda məhsul kartı → **Ölçü / rəng**: ölçüləri və rəngləri vergüllə yazmaq; hər birləşmə ayrıca məhsuldur (öz kodu, barkodu, qiyməti, qalığı) |
| Çatdırılma | `deliveries_screen.dart` | Satış icazəsi olan: yeni çatdırılma, kuryerə ver (vəzifəsi **Kuryer** olan işçi və ya kənar kuryer), ləğv. Kuryer yalnız özünə verilənləri görür: **Yola çıxdım**, **Çatdırdım** (qapıda alınan məbləğ), zəng, xəritə. Müştəriyə WhatsApp ilə izləmə linki (`/izle/<token>`) |
| Davamiyyət | `attendance_screen.dart` | Hamı üçün **Gəldim / Getdim**; sahib bu ay hər işçinin gəldiyi günləri, gecikmələri, iş saatını görür və iş başlama saatını təyin edir |
| Kassa və bank | `cash_screen.dart` | Balans, mədaxil, məxaric, köçürmə, gün sonu |
| Xərclər | `expenses_screen.dart` | Xərc, təkrarlanan xərc, büdcə |
| İşçilər | `employees_screen.dart` | Sahib üçün: işçi əlavə et, icazələr, şifrə sıfırlama |
| Abunəlik | `subscription_screen.dart` | Paketlər, M10/kart ödənişi, "Ödəniş etdim" |
| Abunəlik bitib | `subscription_expired_screen.dart` | Abunəlik aktiv deyilsə əsas ekran əvəzinə açılır (server 402 `SUBSCRIPTION_REQUIRED` qaytaranda da); hər dəqiqə və tətbiq önə gələndə statusu yoxlayır, ödəniş təsdiqlənəndə özü açılır |
| Əlaqə | `contact_screen.dart` | Dəstək: WhatsApp, zəng, əlavə nömrə (platforma admininin `/api/public/contact` ayarlarından) |
| Borc xatırlatmaları | `reminders_screen.dart` | Bir toxunuşla WhatsApp / SMS; SMS xidməti qoşulubsa **Hamısını SMS ilə göndər** və parametrlərdə **Avtomatik SMS** |
| Profil, bildirişlər | `profile_screen.dart`, `notifications_screen.dart`, `state/notification_alerts.dart` | Profil şəkli, şəxsi/mağaza məlumatı, şifrə. **Bildirişlər**: Paneldəki zəngdə və "Daha" → Bildirişlər-də oxunmamışların sayı; siyahıda oxunmamışlar yuxarıda, mavi fonda; hər birində **Oxundu**, yuxarıda **Hamısını oxundu et** — oxundu serverdə istifadəçiyə görə saxlanır (`POST /api/notifications/read`, `/read-all`; vebdə də eyni görünür), sayğac dərhal azalır və ekran bağlanır. Yeni bildiriş: tətbiq açıqdırsa yuxarıdan banner çıxır (Oxundu / Bax) və HesabPro səsi çalır (kanal `hesabpro_inapp_v1`); arxa planda və ya bağlıdırsa ekranın üstündə heads-up bildiriş + səs (kanal `hesabpro_alerts_v2`, `android/app/src/main/res/raw/hesabpro_alert.wav`). Tətbiq açıq olanda 2 dəqiqədən bir, Android-də bağlı olsa da ~15 dəqiqədən bir yoxlayır (`workmanager`). Bildirişə toxunanda Bildirişlər açılır. iOS: banner + sistem səsi (öz səsi üçün `hesabpro_alert` faylını Xcode-da Runner-ə əlavə etmək lazımdır; arxa plan yoxlaması yalnız Android-də) |

İcazələr (`Me.can`): `CUSTOMER_DEBTS`, `COMPANY_RECEIVABLES`, `COMPANY_PAYABLES`, `REPORTS`, `SALES`, `INVENTORY`, `CASH`, `EXPENSES`. Mağaza sahibi hamısını görür.

Əməliyyatı dəyişmək / silmək (`Me.mayChange`): sahibkar hər şeyi, işçi yalnız özünün yazdığı ödənişi, borc artımını, satışı və xərci (server `NOT_YOUR_OPERATION` qaytarır). Siyahılarda sətri sola sürüşdürəndə "Redaktə" və "Sil" düymələri çıxır (`swipe_actions.dart`).

Məhsul formunda barkodun yanında "Avtomatik barkod" düyməsi mağazadaxili EAN-13 yaradır (20 prefiksi, düzgün yoxlama rəqəmi).

## Android build (Windows)

```bash
cd mobile
flutter build apk --release --dart-define=API_URL=https://api.hesabpro.cloud
# nəticə: build/app/outputs/flutter-apk/app-release.apk
```

Google Play üçün (`.aab`, öz yeniləyicisi və `REQUEST_INSTALL_PACKAGES` olmadan): bax `docs/GOOGLE_PLAY.md`.

OneDrive qovluğunda Gradle bəzən `not a regular file` xətası verir — onda `mobile/build` qovluğunu silib yenidən yığın.

### İmza açarı (APK yeniləməsi üçün vacib)

GitHub Actions APK-nı repo secrets-dəki sabit açarla imzalayır: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`.
Hər versiya eyni açarla imzalandığı üçün yeni APK köhnənin üstünə quraşdırılır və istifadəçi hesabdan çıxmır.
Secrets yoxdursa, build müvəqqəti debug açarla gedir və xəbərdarlıq yazılır; belə APK köhnəsinin üstünə quraşdırılmır.
Açar faylı repoda deyil (`*.jks`, `key.properties` gitignore-dadır), sahibkarın kompüterində saxlanır; itirilməməlidir.

Platforma admini telefonda: İcmal, Mağazalar (mağaza kartı: abunəliyi aktiv et / uzat / dayandır, mağazanı dayandır, məlumatları sıfırla), Sorğular, Bitənlər (`admin_stores.dart`, `admin_screens.dart`).

## iOS build (macOS)

Tələblər: macOS + Xcode, CocoaPods, Flutter; quraşdırma/TestFlight üçün Apple Developer hesabı ($99/il).
Pulsuz Apple ID ilə USB-dən quraşdırmaq olar, amma tətbiq 7 gündən sonra işləmir.

- Bundle ID: `az.borcdefteri.borcdefteriMobile` (Xcode → Runner → Signing & Capabilities-də öz Team-inizi seçin; lazım olsa unikal ID verin).
- Minimum iOS: 15.0.
- `ios/Runner/Info.plist`: kamera (barkod, məhsul/profil şəkli) və qalereya icazə mətnləri var.

```bash
cd mobile
flutter pub get
cd ios && pod install && cd ..
# Telefona USB ilə (Developer Mode açıq, Xcode-da Team seçilmiş):
flutter run --release --dart-define=API_URL=https://api.hesabpro.cloud
# TestFlight / App Store üçün:
flutter build ipa --release --dart-define=API_URL=https://api.hesabpro.cloud
# sonra build/ios/archive/Runner.xcarchive-i Xcode Organizer-dən (və ya Transporter ilə) yükləyin
```

## Push bildirişlər (Firebase)

Firebase açarları olmadan tətbiq əvvəlki kimi işləyir: telefon bildirişləri təxminən 15 dəqiqədən bir yoxlayır.
Açarlar əlavə olunanda server yeni bildirişdə telefonu **dərhal** oyadır (onlayn sifariş, ödəniş təsdiqi/rəddi,
abunə xatırlatması, borc xatırlatması, dəstək cavabı, elan, kassa fərqi). Bildirişi tətbiq özü göstərir —
HesabPro səsi, "Oxundu", eyni bildiriş iki dəfə gəlmir. Sahib hamısını, işçi yalnız onlayn sifariş və elanları alır.

Bir dəfəlik quraşdırma:

1. https://console.firebase.google.com → **Add project** (məs. `hesabpro`).
2. Layihədə **Add app → Android**, package name: `az.borcdefteri.borcdefteri_mobile`.
   `google-services.json` faylını yükləyin — repoya qoymayın, yalnız içindən 4 dəyər lazımdır:
   - `FIREBASE_API_KEY` = `client[0].api_key[0].current_key`
   - `FIREBASE_APP_ID` = `client[0].client_info.mobilesdk_app_id`
   - `FIREBASE_SENDER_ID` = `project_info.project_number`
   - `FIREBASE_PROJECT_ID` = `project_info.project_id`
3. **Project settings → Service accounts → Generate new private key** — JSON faylı yüklənir.
   Render-də backend servisinə env əlavə edin: `FIREBASE_SERVICE_ACCOUNT` = həmin JSON-un tam mətni
   (və ya base64). Bu açar gizlidir — heç yerə paylaşmayın.
4. APK-nı açarlarla yığın:

```
flutter build apk --release --dart-define=API_URL=https://api.hesabpro.cloud \
  --dart-define=FIREBASE_API_KEY=... --dart-define=FIREBASE_APP_ID=... \
  --dart-define=FIREBASE_SENDER_ID=... --dart-define=FIREBASE_PROJECT_ID=...
```

iOS üçün əlavə olaraq Firebase-də iOS tətbiqi və Apple Push (APNs) açarı lazımdır; iOS-da fon bildirişi Android
qədər etibarlı deyil (sistem fon oyadılmasını məhdudlaşdırır).
