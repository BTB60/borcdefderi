/** Search-engine facts shared by the public pages: the site's address, its keywords and its structured data. */

export const SITE_URL = "https://hesabpro.cloud";
export const SITE_NAME = "HesabPro";

/** What shop owners in Azerbaijan type into Google, in Azerbaijani and Russian. */
export const KEYWORDS = [
  "kassa proqramı",
  "online kassa proqramı",
  "satış proqramı",
  "anbar proqramı",
  "barkod proqramı",
  "barkod satış proqramı",
  "market proqramı",
  "mağaza proqramı",
  "POS proqramı",
  "POS sistemi",
  "borc dəftəri",
  "borc defteri",
  "online borc dəftəri",
  "elektron borc dəftəri",
  "nisyə dəftəri",
  "bonus kart proqramı",
  "anbar uçotu",
  "программа для кассы",
  "программа для магазина",
  "складской учёт",
  "долговая книга",
  "учёт долгов",
  "программа штрихкод",
  "POS система Азербайджан",
];

// Kept under ~155 characters so Google shows it whole under the result instead of cutting it off.
export const DEFAULT_DESCRIPTION =
  "Mağazalar üçün kassa, satış, anbar və barkod proqramı, elektron borc dəftəri və bonus kartlar. Brauzerdə, Windows və Android-də işləyir. Pulsuz başlayın.";

/**
 * The name Google prints above the result ("HesabPro" instead of "hesabpro.cloud").
 * Google reads it from WebSite structured data on the home page only.
 */
export const WEBSITE_LD = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  "@id": `${SITE_URL}/#website`,
  name: SITE_NAME,
  alternateName: ["Hesab Pro", "HesabPro Kassa", "hesabpro.cloud"],
  url: `${SITE_URL}/`,
  inLanguage: "az",
  publisher: { "@id": `${SITE_URL}/#organization` },
};

export const ORGANIZATION_LD = {
  "@context": "https://schema.org",
  "@type": "Organization",
  "@id": `${SITE_URL}/#organization`,
  name: SITE_NAME,
  url: SITE_URL,
  // square logo: Google shows it next to the brand (knowledge panel); it must be at least 112×112 and look right on white
  logo: { "@type": "ImageObject", url: `${SITE_URL}/logo-512.png`, width: 512, height: 512 },
  image: `${SITE_URL}/logo-512.png`,
  // the brand's own profiles: tells Google that hesabpro.cloud and @hesabpro_cloud are the same HesabPro
  // (and not hesabpro.com / hesab.pro / hisabpro.com, which are other companies)
  sameAs: ["https://www.instagram.com/hesabpro_cloud/"],
};

export const SOFTWARE_LD = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  "@id": `${SITE_URL}/#software`,
  name: SITE_NAME,
  url: SITE_URL,
  applicationCategory: "BusinessApplication",
  applicationSubCategory: "POS, kassa və anbar proqramı",
  operatingSystem: "Web, Windows, Android",
  inLanguage: "az",
  description: DEFAULT_DESCRIPTION,
  image: `${SITE_URL}/logo.png`,
  publisher: { "@id": `${SITE_URL}/#organization` },
  featureList: [
    "Satış kassası və barkod skaneri",
    "Anbar qalığı, mal qəbulu və sayım",
    "Elektron borc dəftəri (nisyə, müştəri borcları)",
    "Bonus kartlar",
    "Windows kassa proqramı və Android tətbiqi",
    "Filiallar, işçilər və hesabatlar",
  ],
};

export function faqLd(items: [string, string][]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
  };
}

export function breadcrumbLd(trail: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: trail.map((t, i) => ({ "@type": "ListItem", position: i + 1, name: t.name, item: `${SITE_URL}${t.path}` })),
  };
}
