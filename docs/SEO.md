# HesabPro: Google-da görünmək (SEO)

## Kodda nə edilib

- Sayt əvvəl bütünlüklə `noindex` idi, yəni Google onu göstərmirdi. İndi açıq səhifələr indekslənir. Giriş tələb edən panel (`/dashboard`, `/kassa`, `/anbar` və s.) və şəxsi linklər `noindex` başlığı ilə və `robots.txt`-də bağlıdır.
- Açar söz səhifələri: `/kassa-proqrami`, `/satis-proqrami`, `/anbar-proqrami`, `/barkod-proqrami`, `/market-proqrami`, `/pos-sistemi`, `/borc-defteri`, `/bonus-kart-proqrami`, `/programma-dlya-magazina` (rusca). Mətnləri `web/src/lib/landings.ts`-dədir.
- `https://hesabpro.cloud/sitemap.xml`, `https://hesabpro.cloud/robots.txt`, OpenGraph şəkli, canonical ünvanlar və JSON-LD (Organization, SoftwareApplication, FAQPage, BreadcrumbList).

## Sizin etməli olduğunuz addımlar (koddan kənar)

### 1. Google Search Console: saytı təsdiqləmək

1. https://search.google.com/search-console açın və Google hesabınızla daxil olun.
2. **Mülk əlavə et**, sonra **Domen** seçin və `hesabpro.cloud` yazın.
3. Google bir TXT qeydi verəcək, məsələn `google-site-verification=...`. Onu kopyalayın.
4. Domeni aldığınız yerin DNS panelini açın (Hostinger və ya domen qeydiyyatçısı). **DNS / DNS Zone** bölməsinə keçin.
5. Yeni qeyd əlavə edin: Növ `TXT`, Ad `@`, Dəyər kopyaladığınız mətn. Yadda saxlayın.
6. Search Console-a qayıdıb **Təsdiqlə** düyməsini basın. DNS bəzən 10 dəqiqədən bir neçə saata qədər yayılır; alınmasa bir az sonra yenidən yoxlayın.

### 2. Sitemap göndərmək

1. Search Console-da soldan **Saytın xəritələri (Sitemaps)** bölməsini açın.
2. `sitemap.xml` yazıb **Göndər** basın. Status bir neçə gündən sonra "Uğurlu" olmalıdır.

### 3. Əsas səhifələri tez indeksləmək

1. Yuxarıdakı axtarış sahəsinə **URL yoxlanışı** üçün `https://hesabpro.cloud/kassa-proqrami` yazın.
2. **İndeksləmə tələb et** düyməsini basın.
3. Eyni şeyi ana səhifə və digər açar söz səhifələri üçün edin. Gündəlik limit var, bir neçə gündə bitirin.

### 4. Google Business Profile (Google Xəritələr)

1. https://business.google.com açın və **İndi idarə edin** basın.
2. Biznes adı `HesabPro`, kateqoriya **Software company** (Proqram təminatı şirkəti) yazın.
3. Ünvan: ofisiniz varsa göstərin. Yoxdursa, "müştərilərə xidmət göstərirəm" seçib xidmət ərazisi olaraq Azərbaycanı və ya şəhərləri yazın.
4. Telefon, sayt (`https://hesabpro.cloud`) və iş saatlarını yazın.
5. Google təsdiq üsulu təklif edəcək (video, SMS və ya poçt). Təlimatına əməl edin.
6. Təsdiqdən sonra loqo, ekran şəkilləri və qısa təsvir əlavə edin. Real müştərilərdən rəy istəyin. Saxta rəy yazmayın: Google onları silir və profili cəzalandıra bilər.

### 5. Digər saytlardan linklər (backlink)

Google sayta başqa etibarlı saytlardan gələn linklərə baxır. Təbii yollar:

- Azərbaycan biznes kataloqları və sahibkarlar üçün forumlar. Real profil açıb sayt linkini yazın.
- Facebook, Instagram, YouTube, LinkedIn və Telegram kanalınızın profilində `https://hesabpro.cloud` linki olsun.
- Təqdimat videosunu YouTube-a yükləyin, təsvirində `/kassa-proqrami` kimi səhifələrə link verin.
- Avadanlıq satanlarla (barkod skaneri, çek printeri) tərəfdaşlıq edin ki, saytlarında HesabPro-ya link versinlər.
- Müştəri mağazalarından razılıq alıb onlar haqqında real hekayə yazın.
- Link satın almayın və spam kataloqlardan istifadə etməyin. Google bunu cəzalandırır.

### 6. Nəticəni izləmək

- Search Console-da **Performans** bölməsi hansı sözlərlə axtarıldığınızı, neçə dəfə göstərildiyinizi və neçə klik aldığınızı göstərir.
- **Səhifələr** bölməsində indekslənməyən səhifələrin səbəbi yazılır.

## Səmimi qeyd

Heç kim Google-da "birinci yer"ə zəmanət verə bilməz. Sıralama Google-un qərarıdır. Yeni səhifələrin indekslənməsi bir neçə gün, sıralamada yer tutması isə adətən həftələr və aylar çəkir. Nəticə rəqiblərin saytlarından, gələn linklərdən və müştərilərin sayta nə qədər marağından asılıdır. Kod tərəfi hazırdır; yuxarıdakı addımlar və vaxt qalan işi görür.
