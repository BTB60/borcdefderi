import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo";

/**
 * Crawlers may read the public site; the signed-in app and private links stay out. PRIVATE_PATHS comes from
 * next.config.mjs (the folders of app/(app) plus the private links). Each path is closed as "/x$" and "/x/" so that
 * "/kassa" does not also close "/kassa-proqrami".
 */
export default function robots(): MetadataRoute.Robots {
  const paths = (process.env.PRIVATE_PATHS ?? "").split(",").filter(Boolean);
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: paths.flatMap((p) => [`${p}$`, `${p}/`]) }],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
