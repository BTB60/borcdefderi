/**
 * The public keyword pages (/kassa-proqrami, /anbar-proqrami, …): one per thing shop owners search for.
 * Everything here describes what HesabPro really does today: no invented numbers, reviews or customers.
 */

export type LandingSection = { h2: string; text: string; points?: string[] };

export type Landing = {
  slug: string;
  /** the short name used in links and breadcrumbs */
  name: string;
  title: string;
  description: string;
  keywords: string[];
  h1: string;
  lead: string;
  sections: LandingSection[];
  faq: [string, string][];
  /** other spellings people type for the same thing (without ə/ş/ı, "online"), shown once under the lead */
  aka?: string[];
  /** language of the page's text; the site is Azerbaijani, one page is Russian */
  lang?: "az" | "ru";
};

export const LANDINGS: Landing[] = [
  {
    slug: "kassa-proqrami",
    name: "Kassa proqramı",
    title: "Kassa proqramı — mağaza və market üçün online kassa proqramı",
    description:
      "HesabPro online kassa proqramı: barkod skaneri, çek printeri, nağd, kart, qarışıq və nisyə ödəniş, qaytarma və gün sonu hesabatı. Windows, brauzer və Android-də işləyir.",
    keywords: ["kassa proqramı", "online kassa proqramı", "onlayn kassa", "kassa programi", "online kassa programi", "kassa proqramı yüklə", "программа для кассы"],
    aka: ["online kassa proqramı", "onlayn kassa", "kassa programi", "online kassa programi"],
    h1: "Kassa proqramı: online kassa, sürətli satış, çek və gün sonu bir ekranda",
    lead:
      "HesabPro kassa proqramı mağaza, market və butiklər üçündür. Kassir malı barkodla oxudur, ödəniş növünü seçir, çek çap olunur və satış dərhal anbar qalığına, kassaya və hesabatlara düşür.",
    sections: [
      {
        h2: "Kassada nə edə bilərsiniz",
        text: "Kassa ekranı klaviatura ilə işləmək üçün qurulub: barkod skaneri malı səbətə əlavə edir, F9 ödənişi açır, Boşluq satışı bitirir.",
        points: [
          "Nağd, kart, qarışıq (nağd + kart) və nisyə ödəniş",
          "80 mm çek printeri və pul qutusu (Windows kassa proqramında)",
          "Hər məhsula topdan (Top 1) və pərakəndə (Top 2) qiymət",
          "Bonus kartı skan edib bonus yığmaq və xərcləmək",
          "Malın tam və ya qismən qaytarılması",
        ],
      },
      {
        h2: "Online kassa proqramı: Windows, brauzer və telefon",
        text: "Windows üçün HesabPro Kassa proqramı tam ekranda açılır, çek printeri və pul qutusu ilə işləyir. Eyni hesabla brauzerdən (kompüter, planşet) və Android tətbiqindən də satış etmək olar. Telefon tətbiqində internet kəsiləndə satış dayanmır, internet gələndə özü göndərilir.",
      },
      {
        h2: "Kassir icazələri və təhlükəsizlik",
        text: "Hər kassir öz PIN-i ilə daxil olur və yalnız icazə verilən bölmələri görür. Mağaza limitindən böyük qaytarmanı menecer PIN-i və ya menecer kartı ilə təsdiqləyir. Hər əməliyyat fəaliyyət jurnalında qalır.",
      },
      {
        h2: "Kassa və bank hesabları",
        text: "Nağd və kart hesabları, mədaxil-məxaric, hesablar arası köçürmə və gün sonu hesabatı. İstəsəniz hər axşam günün yekunu Telegram-ınıza gəlir.",
      },
    ],
    faq: [
      ["Online kassa proqramını quraşdırmaq lazımdır?", "Xeyr, brauzerdə quraşdırmasız işləyir. Çek printeri və pul qutusu üçün Windows kassa proqramını yükləyə bilərsiniz."],
      ["Hansı ödəniş növləri var?", "Nağd, kart, qarışıq (nağd + kart) və nisyə. Nisyə satış müştərinin borcuna yazılır."],
      ["Barkod skaneri ilə işləyir?", "Bəli. USB barkod skaneri malı birbaşa səbətə əlavə edir; telefonda kamera ilə oxutmaq olar."],
      ["İnternet kəsiləndə online kassa dayanır?", "Telefon tətbiqində satış davam edir və internet gələndə özü göndərilir."],
    ],
  },
  {
    slug: "satis-proqrami",
    name: "Satış proqramı",
    title: "Satış proqramı — satış, borc və mənfəət hesabatı",
    description:
      "HesabPro satış proqramı: kassa, nisyə satış, qaytarma, topdan və pərakəndə qiymət, gəlir-mənfəət hesabatı və kassir üzrə satış. Azərbaycan dilində, mağazalar üçün.",
    keywords: ["satış proqramı", "satis programi", "satış uçotu", "mağaza satış proqramı", "satış hesabatı", "программа для продаж"],
    aka: ["satis programi", "mağaza satış proqramı"],
    h1: "Satış proqramı: hər satışın mənfəəti, borcu və kassiri görünür",
    lead:
      "HesabPro ilə hər satış avtomatik qeydə alınır: hansı mal, neçəyə, hansı kassir, nağd, yoxsa nisyə. Gün, ay və kassir üzrə satışı, maya dəyərini və xalis mənfəəti bir yerdə görürsünüz.",
    sections: [
      {
        h2: "Satış proqramı: satışdan hesabata qədər",
        text: "Satış kassada edilir, qalan hər şeyi proqram özü yazır.",
        points: [
          "Anbar qalığı satışla azalır",
          "Nisyə satış müştərinin borc kartına düşür",
          "Satış, maya dəyəri, xərclər və xalis nəticə hesabatı",
          "Kassirlər üzrə satış hesabatı",
          "Hesabatları Excel və PDF-ə çıxarmaq",
        ],
      },
      {
        h2: "Topdan və pərakəndə satış",
        text: "Hər məhsulun iki qiyməti olur: Top 1 (topdan) və Top 2 (pərakəndə). Kassir alıcıya görə bir düymə ilə seçir.",
      },
      {
        h2: "Onlayn sifariş və çatdırılma",
        text: "Mağazanızın kataloq linkini WhatsApp və Instagram-da paylaşın: müştəri mal seçib sifariş verir, siz qəbul edib kassada satırsınız. Sifarişi kuryerə təyin etmək və qapıda alınacaq məbləği qeyd etmək olar.",
      },
      {
        h2: "Taksit və zəmanət",
        text: "Hissə-hissə ödəyən müştərilər üçün ödəniş qrafiki; IMEI və ya seriya nömrəsi ilə malın nə vaxt, kimə satıldığını və zəmanətin qalıb-qalmadığını tapmaq.",
      },
    ],
    faq: [
      ["Satış hesabatını necə görürəm?", "Hesabatlar bölməsində gün, ay və kassir üzrə satış, maya dəyəri və mənfəət görünür; Excel və PDF-ə çıxarmaq olar."],
      ["Satış proqramında nisyə satmaq olar?", "Bəli. Nisyə satış müştərinin borcuna yazılır, son ödəmə tarixi yaxınlaşanda proqram xatırladır."],
      ["Bir neçə mağaza üçün işləyir?", "Bəli. Bir hesabla bir neçə filial idarə edilir, bütün filialların günlük satışı bir cədvəldə görünür."],
    ],
  },
  {
    slug: "anbar-proqrami",
    name: "Anbar proqramı",
    title: "Anbar proqramı — qalıq, mal qəbulu və sayım",
    description:
      "HesabPro anbar proqramı: mal qalığı, az qalan mallar, təchizatçıdan mal qəbulu, sayım, son istifadə tarixi, filiallar arası mal göndərmə və Excel idxalı.",
    keywords: ["anbar proqramı", "anbar programi", "anbar uçotu", "anbar uçotu proqramı", "mal qalığı", "складской учёт", "программа для склада"],
    aka: ["anbar programi", "anbar uçotu proqramı"],
    h1: "Anbar proqramı: qalığı, qəbulu və sayımı kağızsız aparın",
    lead:
      "HesabPro anbarı satışla bir yerdə aparır: mal satılanda qalıq özü azalır, təchizatçıdan mal gələndə qəbul sənədi ilə artır. Nə qurtarır, nə yatıb qalır, nəyin tarixi keçir — bir baxışda görünür.",
    sections: [
      {
        h2: "Anbar proqramında nələr var",
        text: "Gündəlik anbar işinin hamısı bir bölmədə.",
        points: [
          "Hər malın qalığı və az qalan mallar siyahısı",
          "Təchizatçıdan mal qəbulu: alış qiyməti və təchizatçı borcu bir sənəddə",
          "Anbar sayımı (inventarizasiya)",
          "Son istifadə tarixi yaxınlaşan mallar",
          "Uzun müddət satılmayan (yatmış) mallar",
          "Təchizatçıya sifariş",
        ],
      },
      {
        h2: "Filiallar arası mal göndərmə",
        text: "Bir neçə mağazanız varsa, bir filialdan digərinə mal göndərilir və hər filialın qalığı ayrıca görünür.",
      },
      {
        h2: "Köhnə proqramdan və ya Excel-dən keçid",
        text: "Məhsulları, müştəriləri və şirkətləri Excel faylından bir dəfəyə idxal edin. Qalıq və hesabatları Excel-ə çıxarmaq olar.",
      },
      {
        h2: "Təchizatçı borcları",
        text: "Mal qəbulunda ödənməyən məbləğ təchizatçının borcuna yazılır; kimə nə qədər borclu olduğunuz kontragentlər bölməsində görünür.",
      },
    ],
    faq: [
      ["Anbar proqramında qalıq özü yenilənir?", "Bəli. Satış qalığı azaldır, mal qəbulu artırır, qaytarma geri qaytarır."],
      ["Sayım necə aparılır?", "Sayım bölməsində malları barkodla oxudub faktiki sayı yazırsınız; proqram fərqi göstərir."],
      ["Malları Excel-dən yükləmək olar?", "Bəli. Məhsul siyahısını Excel faylından bir dəfəyə idxal edə bilərsiniz."],
    ],
  },
  {
    slug: "barkod-proqrami",
    name: "Barkod satış proqramı",
    title: "Barkod satış proqramı — barkodla satış, sayım və bonus kart",
    description:
      "HesabPro barkod satış proqramı: USB skaner və telefon kamerası ilə barkod oxutmaq, barkodla satış və sayım, barkodlu bonus kartlar, IMEI ilə zəmanət axtarışı.",
    keywords: ["barkod satış proqramı", "barkod proqramı", "barkod satis programi", "barkod programi", "barkodla satış", "программа штрихкод"],
    aka: ["barkod proqramı", "barkod satis programi", "barkod programi"],
    h1: "Barkod satış proqramı: skaner və telefon kamerası ilə satış",
    lead:
      "HesabPro-da barkod hər yerdə işləyir: kassada satış, anbarda sayım və mal qəbulu, bonus kart, zəmanət axtarışı. Adi USB barkod skaneri kifayətdir, telefonda isə kamera skaner olur.",
    sections: [
      {
        h2: "Barkod satış proqramı necə işləyir",
        text: "Bir dəfə məhsula barkod yazın, sonra hər əməliyyat skanerlə gedir.",
        points: [
          "Kassada: mal skan olunan kimi səbətə düşür",
          "Anbar sayımında: malı oxudub faktiki sayı yazmaq",
          "Mal qəbulunda: gələn malı tez tapmaq",
          "Bonus kartda: müştərinin kartını skan edib bonus yığmaq",
          "Zəmanətdə: IMEI və ya seriya nömrəsi ilə satışı tapmaq",
        ],
      },
      {
        h2: "Telefon kamerası ilə barkod",
        text: "Android tətbiqində kamera barkod oxuyur: skaneri olmayan kiçik mağaza da telefonla satış edə bilər. İnternet kəsiləndə satış davam edir.",
      },
      {
        h2: "Hansı avadanlıq lazımdır",
        text: "Klaviatura kimi işləyən istənilən USB və ya simsiz barkod skaneri uyğundur. Çek üçün 80 mm termal printer Windows kassa proqramı ilə işləyir.",
      },
    ],
    faq: [
      ["Barkod satış proqramı üçün xüsusi skaner lazımdır?", "Xeyr. Klaviatura rejimində işləyən adi USB skaner kifayətdir; telefonda kamera istifadə olunur."],
      ["Barkodu olmayan mallar necə satılır?", "Malı adı ilə axtarıb səbətə əlavə etmək olar."],
      ["Bonus kartlar da barkodludur?", "Bəli. Hər müştərinin bonus kartının öz barkodu var; kassada skan olunur."],
    ],
  },
  {
    slug: "market-proqrami",
    name: "Market proqramı",
    title: "Market proqramı — kassa, anbar və borc dəftəri bir yerdə",
    description:
      "Market və ərzaq mağazası üçün HesabPro: barkodlu kassa, nisyə borc dəftəri, anbar qalığı, son istifadə tarixi, bonus kart, işçilər və gün sonu hesabatı.",
    keywords: ["market proqramı", "mağaza proqramı", "ərzaq mağazası proqramı", "программа для магазина", "программа для маркета"],
    h1: "Market proqramı: kassa, anbar və nisyə dəftəri bir proqramda",
    lead:
      "Marketdə gün kassa ilə başlayır, nisyə dəftəri ilə davam edir, anbar sayımı ilə bitir. HesabPro bunların hamısını bir proqramda birləşdirir ki, kağız dəftərə və ayrı proqramlara ehtiyac qalmasın.",
    sections: [
      {
        h2: "Market üçün əsas imkanlar",
        text: "Kiçik məhəllə marketindən bir neçə filiallı mağazaya qədər.",
        points: [
          "Barkodlu sürətli kassa və çek",
          "Müştəri borcları (nisyə) və avtomatik xatırlatma",
          "Son istifadə tarixi yaxınlaşan mallar",
          "Az qalan mallar və təchizatçıya sifariş",
          "Bonus kart və WhatsApp kampaniyası",
          "İşçilər, maaş və gəldim-getdim qeydi",
        ],
      },
      {
        h2: "Gün sonu və mənfəət",
        text: "Günün satışı, nağd və kart, xərclər və mənfəət bir hesabatda. Hər axşam günün yekunu Telegram-a gələ bilər.",
      },
      {
        h2: "İşçilər yalnız öz işini görür",
        text: "Kassir, anbardar, mühasib — hər işçiyə ayrı icazə verilir. Hər əməliyyat fəaliyyət jurnalında qalır.",
      },
    ],
    faq: [
      ["Kiçik market üçün uyğundur?", "Bəli. Tək kompüter və ya telefonla başlamaq olar; mağaza böyüdükcə filial və işçi əlavə edilir."],
      ["Nisyə dəftərini proqrama köçürmək olar?", "Bəli. Müştəriləri Excel-dən idxal edə və ya borcları əl ilə daxil edə bilərsiniz."],
      ["İnternet olmasa nə olur?", "Telefon tətbiqində satış davam edir, internet gələndə özü göndərilir."],
    ],
  },
  {
    slug: "pos-sistemi",
    name: "POS sistemi",
    title: "POS sistemi — mağazalar üçün POS proqramı",
    description:
      "HesabPro POS sistemi: Windows POS kassa, çek printeri, pul qutusu, barkod skaneri, kassir PIN-i, müştəri ekranı və bulud hesabatları. Azərbaycan dilində.",
    keywords: ["POS sistemi", "POS proqramı", "POS kassa", "POS система", "POS система Азербайджан"],
    h1: "POS sistemi: kassa, avadanlıq və hesabatlar bir buludda",
    lead:
      "HesabPro POS sistemi kassanı, anbarı və hesabatları bir buludda birləşdirir. Satış harada edilirsə edilsin — Windows kassa, brauzer və ya telefon — məlumat bir yerdə toplanır və sahibkar istənilən yerdən baxır.",
    sections: [
      {
        h2: "POS avadanlığı",
        text: "Windows kassa proqramı mağaza avadanlığı ilə işləyir.",
        points: [
          "80 mm termal çek printeri",
          "Pul qutusu",
          "USB barkod skaneri",
          "Alıcı üçün ikinci ekran (müştəri ekranı)",
        ],
      },
      {
        h2: "Kassirlər və icazələr",
        text: "Hər kassir öz PIN-i ilə daxil olur; kassa açıldıqda PIN ekranı gəlir. Qaytarma kimi həssas əməliyyatlar menecer təsdiqi istəyə bilər.",
      },
      {
        h2: "Bulud: istənilən yerdən nəzarət",
        text: "Satış, kassa və anbar məlumatları buludda saxlanılır. Sahibkar telefondan və ya kompüterdən bütün filialların satışını görür.",
      },
    ],
    faq: [
      ["POS sistemi üçün nə lazımdır?", "Windows kompüter və ya noutbuk; istəsəniz çek printeri, pul qutusu və barkod skaneri. Brauzerdə və telefonda avadanlıqsız da işləyir."],
      ["Müştəri ekranı var?", "Bəli. Alıcı ikinci ekranda səbəti və məbləği görür."],
      ["Bir neçə kassa eyni anda işləyə bilər?", "Bəli. Bütün kassalar eyni hesaba qoşulur, satışlar bir yerdə toplanır."],
    ],
  },
  {
    slug: "borc-defteri",
    name: "Borc dəftəri",
    title: "Borc dəftəri — online borc dəftəri və nisyə uçotu",
    description:
      "HesabPro online borc dəftəri: müştəri nisyə borcları, son ödəmə tarixi, WhatsApp və SMS xatırlatma, hesab çıxarışı, taksit qrafiki və müştəriyə borc linki.",
    keywords: ["borc dəftəri", "online borc dəftəri", "borc defteri", "online borc defteri", "nisyə dəftəri", "elektron borc dəftəri", "borc dəftəri proqramı", "müştəri borcları", "долговая книга", "долговая тетрадь", "учёт долгов"],
    aka: ["online borc dəftəri", "borc defteri", "online borc defteri", "elektron borc dəftəri", "nisyə dəftəri"],
    h1: "Online borc dəftəri: nisyə borcları kağızsız və mübahisəsiz",
    lead:
      "Kağız nisyə dəftəri itir, cırılır, səhv yazılır. HesabPro online borc dəftəridir: hər müştərinin borcu, ödənişləri və son ödəmə tarixi bir kartdadır; vaxtı çatanda proqram özü xatırladır. HesabPro məhz borc dəftəri kimi yaranıb, kassa və anbar sonra əlavə olunub.",
    sections: [
      {
        h2: "Borc dəftərində müştəri kartı",
        text: "Kimin nə qədər borcu var, nə vaxt ödəməlidir, nə alıb, nə ödəyib — hamısı bir kartda.",
        points: [
          "Kassada nisyə satış borca avtomatik yazılır",
          "Son ödəmə tarixi və gecikən borclar",
          "Hesab çıxarışı (Excel və PDF)",
          "Hissə-hissə ödəniş üçün taksit qrafiki",
        ],
      },
      {
        h2: "Avtomatik xatırlatma",
        text: "Son ödəmə tarixi yaxınlaşanda proqram borcluları tapır; hazır mesajı bir toxunuşla WhatsApp və ya SMS ilə göndərirsiniz.",
      },
      {
        h2: "Müştəriyə borc linki",
        text: "Müştəri borcunu və ödənişlərini göndərdiyiniz linkdən özü görür. Bu, zəngləri və mübahisəni azaldır.",
      },
      {
        h2: "Təchizatçı borcları",
        text: "Yalnız müştərilər yox: təchizatçılara olan borclarınız da mal qəbulundan avtomatik yazılır.",
      },
    ],
    faq: [
      ["Kağız dəftərdəki borcları necə köçürüm?", "Müştəriləri Excel-dən idxal edin və ya hər birinin borcunu əl ilə daxil edin."],
      ["Müştəri öz borcunu görə bilər?", "Bəli. Ona göndərdiyiniz linkdən borcunu və ödənişlərini görür."],
      ["Xatırlatma avtomatik göndərilir?", "Proqram vaxtı çatan borcları tapır və hazır mesaj qurur; WhatsApp və ya SMS ilə bir toxunuşla göndərirsiniz."],
      ["Online borc dəftəri telefonda işləyir?", "Bəli. Android tətbiqində borclara baxmaq, nisyə satış etmək və ödəniş qəbul etmək olar; brauzerdə də işləyir."],
      ["Borc dəftəri ilə kassa ayrıca ödənişlidir?", "Xeyr, ayrı proqram deyil: borc dəftəri, kassa və anbar eyni HesabPro hesabındadır. Paketlər ana səhifədə göstərilir."],
    ],
  },
  {
    slug: "bonus-kart-proqrami",
    name: "Bonus kart proqramı",
    title: "Bonus kart proqramı — müştəri loyallıq kartları",
    description:
      "HesabPro bonus kart proqramı: barkodlu bonus kartlar, hər müştəriyə öz faizi, kassada bonus yığmaq və xərcləmək, Kart Studio ilə dizayn və HesabPro Kart tətbiqi.",
    keywords: ["bonus kart proqramı", "bonus kart", "loyallıq kartı", "endirim kartı", "бонусная карта программа"],
    h1: "Bonus kart proqramı: müştərini geri qaytaran kart",
    lead:
      "HesabPro-da hər müştəriyə öz faizi ilə barkodlu bonus kart verilir. Kassada kart skan olunur, bonus yığılır və növbəti alışda pul kimi xərclənir.",
    sections: [
      {
        h2: "Bonus kart necə işləyir",
        text: "Ayrı proqram yoxdur: bonus kart kassanın bir hissəsidir.",
        points: [
          "Hər müştəriyə ayrıca bonus faizi",
          "Kassada kartı skan edib bonus yığmaq və xərcləmək",
          "Kartın barkodu ilə müştərini tez tapmaq",
          "Bonus səviyyələrinə görə kart dizaynı",
        ],
      },
      {
        h2: "Kart Studio",
        text: "Bonus kartınızın dizaynını bir kliklə hazırlayın və çap edin, ya da öz dizaynınızı yükləyin.",
      },
      {
        h2: "HesabPro Kart tətbiqi",
        text: "Müştəri pulsuz HesabPro Kart Android tətbiqində bütün mağazalardakı bonus kartlarını, balansını və endirim reklamlarınızı görür; kassada telefondan kartın barkodunu göstərir.",
      },
      {
        h2: "WhatsApp kampaniyası",
        text: "Endirim, yeni mal və ya bonus xəbərini seçdiyiniz müştərilərə göndərin: hər mesaj WhatsApp-da bir kliklə açılır.",
      },
    ],
    faq: [
      ["Plastik kart çap etmək lazımdır?", "Məcburi deyil. Kartı çap edə bilərsiniz, müştəri isə HesabPro Kart tətbiqində telefondan da göstərə bilər."],
      ["Bonus faizini kim təyin edir?", "Mağaza sahibi; hər müştəriyə ayrıca faiz vermək olar."],
      ["Müştəri balansını necə görür?", "Pulsuz HesabPro Kart tətbiqində bütün kartlarını və balansını görür."],
    ],
  },
  {
    slug: "programma-dlya-magazina",
    name: "Программа для магазина",
    lang: "ru",
    title: "Программа для магазина и кассы в Азербайджане — HesabPro",
    description:
      "HesabPro — программа для кассы, склада и учёта продаж для магазинов в Азербайджане: штрихкод, долговая тетрадь (в долг), бонусные карты, Windows-касса и Android.",
    keywords: ["программа для магазина", "программа для кассы", "складской учёт", "программа штрихкод", "долговая книга", "учёт долгов", "POS система Азербайджан"],
    h1: "Программа для магазина: касса, склад и долги в одном месте",
    lead:
      "HesabPro — облачная программа для магазинов в Азербайджане: касса со штрихкодом, складской учёт, долги покупателей, бонусные карты и отчёты. Работает в браузере, на Windows и на Android. Интерфейс программы на азербайджанском языке.",
    sections: [
      {
        h2: "Касса",
        text: "Быстрая продажа со сканером штрихкода, оплата наличными, картой, смешанная и в долг. Чековый принтер 80 мм и денежный ящик в Windows-кассе, возвраты с подтверждением менеджера.",
      },
      {
        h2: "Склад",
        text: "Остатки товаров, приёмка от поставщика, инвентаризация, сроки годности, перемещение между филиалами и импорт товаров из Excel.",
        points: ["Товары с малым остатком", "Залежавшиеся товары", "Долги поставщикам"],
      },
      {
        h2: "Долговая книга (учёт долгов) и бонусные карты",
        text: "Электронная долговая книга: долги покупателей с датой оплаты и напоминанием через WhatsApp или SMS. Бонусные карты со штрихкодом и приложение HesabPro Kart для покупателей.",
      },
      {
        h2: "Отчёты",
        text: "Продажи, себестоимость, расходы и прибыль; отчёты по кассирам и филиалам, выгрузка в Excel и PDF, итоги дня в Telegram.",
      },
    ],
    faq: [
      ["Нужно ли устанавливать программу?", "Нет, она работает в браузере. Для чекового принтера и денежного ящика есть Windows-касса, для телефона — приложение для Android."],
      ["Есть ли интерфейс на русском?", "Интерфейс программы на азербайджанском языке; по вопросам можно писать в поддержку."],
      ["Работает ли без интернета?", "В приложении для телефона продажи продолжаются и отправляются, когда появится интернет."],
    ],
  },
];

export function landing(slug: string): Landing {
  const l = LANDINGS.find((x) => x.slug === slug);
  if (!l) throw new Error(`unknown landing ${slug}`);
  return l;
}
