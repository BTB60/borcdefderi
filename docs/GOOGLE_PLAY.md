# HesabPro — Google Play-də yayımlama

Bu sənəd HesabPro Android tətbiqini Google Play-ə çıxarmaq üçün addımları və Play Console-a yazılacaq hazır mətnləri
saxlayır. Şəkillər: `docs/play-store/` (ikon, reklam banneri, 4 ekran şəkli; mənbə `graphics.html`).

## 1. Play versiyası saytdakı APK-dan nə ilə fərqlənir

| | Saytdakı APK (`mobile-latest`) | Google Play (`.aab`) |
|---|---|---|
| Yeniləmə | Tətbiq özü GitHub-dan yükləyir („Yeni versiya var“) | Play özü yeniləyir |
| `REQUEST_INSTALL_PACKAGES` | var | **yoxdur** (`android/app/src/play/AndroidManifest.xml`) |
| Yığım | hər `main` push-da avtomatik | əl ilə: Actions → **Mobile Google Play bundle** → Run workflow |
| Versiya | `0.2.<run>` | `1.0.<run>`, versionCode `10000 + run` |

Yerli yığım: `flutter build appbundle --release --dart-define=API_URL=https://api.hesabpro.cloud --dart-define=PLAY_STORE=true -P playStore=true`

İmza: AAB eyni yükləmə açarı ilə imzalanır (repo secrets `ANDROID_KEYSTORE_*`). Play Console-da **Play App Signing**
seçin; ilk yükləmədə Play bu açarı „upload key“ kimi tanıyır. Açar faylını və şifrəsini itirməyin.

## 2. Sizin edəcəyiniz addımlar

1. **Play Console hesabı** — https://play.google.com/console (birdəfəlik 25 $, şəxsiyyət təsdiqi).
   - *Fərdi hesab*: ilk yayımdan əvvəl **qapalı test** lazımdır — ən azı **12 tester**, **14 gün** ardıcıl.
   - *Təşkilat hesabı*: D-U-N-S nömrəsi tələb olunur, 12 tester şərti yoxdur.
2. **Tətbiq yarat**: ad `HesabPro`, dil Azərbaycan dili, Tətbiq, Pulsuz (abunəlik tətbiqdən kənarda ödənilir).
3. **AAB yığ**: GitHub → Actions → *Mobile Google Play bundle* → *Run workflow*. Bitəndə run səhifəsindən
   `HesabPro-play-aab` artefaktını yüklə, içindəki `.aab` faylını Play Console-a yüklə (əvvəlcə Daxili test → Qapalı test).
4. Aşağıdakı bölmələri doldur (mətnlər hazırdır).
5. Rəyçilər üçün **test hesabı** yarat (aktiv abunəlikli demo mağaza) və „App access“ bölməsinə yaz.

## 3. Mağaza mətnləri (Store listing)

**Ad (≤30):** `HesabPro: Borc, Satış, Kassa`

**Qısa təsvir (≤80):** `Borc dəftəri, satış, anbar və kassa — telefonunuzda, Azərbaycan dilində.`

**Tam təsvir:**

```
HesabPro — mağazalar üçün borc dəftəri, satış kassası, anbar və hesabat proqramı. Kağız dəftəri bağlayın: kimin nə qədər borcu var, nə satıldı, anbarda nə qaldı — hamısı telefonunuzda.

BORC DƏFTƏRİ
• Hər müştərinin borcu bir kartda: nə yazılıb, nə ödənilib, nə qalıb — tarixçə ilə
• Son ödəmə tarixi keçəndə „gecikir“ xəbərdarlığı
• Borc xatırlatması bir toxunuşla — hazır mesaj WhatsApp və SMS ilə
• Ödəniş qəbul edin (nağd, kart, köçürmə), çeki müştəriyə göndərin
• Tədarükçülərin sizə və sizin tədarükçülərə borcunuz ayrıca

SATIŞ VƏ KASSA
• Kamera ilə barkod skanı, səbət, endirim, nisyə satış
• İnternet olmasa da satış dayanmır — internet gələndə özü göndərilir
• Gün sonu hesabatı: nağd, kart, borc ayrı-ayrı

ANBAR
• Məhsullar şəkillə, qalıq hər an, az qalan mallar özü görünür
• Mal qəbulu, sayım, ölçü və rəng variantları

DAHA ÇOX
• İşçilər və icazələr — hər kəs yalnız öz bölməsini görür
• Xərclər, kassa və bank, gəlir-mənfəət hesabatları
• Bildirişlər, Telegram-a gün sonu hesabatı
• Kompüterdə də işləyir: hesabpro.cloud

Tam Azərbaycan dilində. Məlumatlarınız yalnız sizin mağazanıza aiddir.
```

**Kateqoriya:** Biznes · **E-poçt:** dəstək e-poçtu · **Sayt:** https://hesabpro.cloud
**Məxfilik siyasəti:** https://hesabpro.cloud/mexfilik

**Qrafika:** ikon `play-store/icon-512.png` (512×512), reklam banneri `play-store/feature-graphic-1024x500.png`,
telefon şəkilləri `play-store/screenshot-1..4.png` (1080×1920). İstəsəniz real tətbiqdən çəkilmiş şəkillərlə əvəz edin
(müştərilərin real adları görünməsin).

## 4. App content (Tətbiq məzmunu) cavabları

- **Privacy policy:** https://hesabpro.cloud/mexfilik
- **Ads:** No, the app does not contain ads.
- **App access:** All or some functionality is restricted → test hesabının e-poçtu və şifrəsi (aktiv abunəlik ilə).
- **Content rating (IARC):** kateqoriya *Utility, Productivity, Communication or Other*; zorakılıq, cinsi məzmun,
  qumar və s. — hamısına **Xeyr**. İstifadəçilər bir-biri ilə ünsiyyət qurmur (WhatsApp/SMS mesajı mağaza öz müştərisinə
  göndərir). Gözlənilən nəticə: 3+ / Everyone.
- **Target audience:** 18 və yuxarı. Uşaqlara yönəlməyib.
- **News app:** No. **Government app:** No. **Financial features:** heç biri (bank, kredit, ödəniş xidməti deyil —
  mağazanın öz uçot dəftəridir). **Health:** No.
- **Account deletion:** tətbiqdə Daha → Parametrlər → **Hesabı sil**; veb link: https://hesabpro.cloud/hesabi-sil

### Data safety

Data is encrypted in transit: **Yes**. Users can request deletion: **Yes** (yuxarıdakı link). Data is not sold and not
used for ads.

| Data type | Collected | Shared | Purpose | Optional |
|---|---|---|---|---|
| Personal info → Name | Yes | No | App functionality, Account management | No |
| Personal info → Email address | Yes | No | Account management, App functionality | No |
| Personal info → Phone number | Yes | No | App functionality | Yes |
| Personal info → Other info (müştərilərin adı və telefonu, mağaza ünvanı) | Yes | No | App functionality | Yes |
| Financial info → Purchase history / Other financial info (satış, borc, ödəniş qeydləri) | Yes | No | App functionality | No |
| Photos and videos → Photos (profil və məhsul şəkli) | Yes | No | App functionality | Yes |
| App activity → Other actions (əməliyyat jurnalı) | Yes | No | Security, fraud prevention | No |

„Shared“ = No: SMS, e-poçt və AI xidməti məlumatı yalnız bizim adımızdan emal edir (service providers) — Play qaydasına
görə bu „sharing“ sayılmır. Yer (location), kontaktlar, cihaz ID-ləri toplanmır.

## 5. Qeydlər

- Hesabın silinməsi istəyi: server `POST /api/profile/deletion-request` (şifrə ilə), admin siyahısı
  `GET /api/admin/account-deletions`, bitəndə `POST /api/admin/account-deletions/{id}/done`. Məlumatı admin alətləri ilə
  silin — istifadəçiyə 30 gün söz verilib. SMTP qoşuludursa, hər istək `ADMIN_EMAIL`-ə məktub kimi gəlir.
- Play-dən quraşdırılan tətbiq saytdakı APK ilə eyni paket adını daşıyır. APK-nı əvvəl quraşdıranlar Play versiyasına
  keçmək üçün APK-nı silib Play-dən quraşdırmalıdır (məlumatlar serverdədir, itmir).
