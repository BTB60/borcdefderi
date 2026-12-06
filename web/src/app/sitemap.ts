import type { MetadataRoute } from "next";
import { LANDINGS } from "@/lib/landings";
import { SITE_URL } from "@/lib/seo";

/** The public pages Google should know about: the home page, the keyword pages and the legal pages. */
export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return [
    { url: `${SITE_URL}/`, lastModified: now, changeFrequency: "weekly", priority: 1 },
    ...LANDINGS.map((l) => ({ url: `${SITE_URL}/${l.slug}`, lastModified: now, changeFrequency: "monthly" as const, priority: l.slug === "programma-dlya-magazina" ? 0.7 : 0.9 })),
    { url: `${SITE_URL}/register`, lastModified: now, changeFrequency: "yearly", priority: 0.5 },
    { url: `${SITE_URL}/mexfilik`, lastModified: now, changeFrequency: "yearly", priority: 0.2 },
    { url: `${SITE_URL}/hesabi-sil`, lastModified: now, changeFrequency: "yearly", priority: 0.2 },
  ];
}
