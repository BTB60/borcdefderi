import { ORGANIZATION_LD, SITE_URL, SOFTWARE_LD, WEBSITE_LD, faqLd } from "@/lib/seo";
import { JsonLd } from "./JsonLd";

/**
 * The home page's canonical address and structured data. The home page is a client component and cannot export
 * metadata; React hoists the <link> into <head>.
 */
export function HomeSeo({ faq }: { faq: [string, string][] }) {
  return (
    <>
      <link rel="canonical" href={`${SITE_URL}/`} />
      <JsonLd data={WEBSITE_LD} />
      <JsonLd data={ORGANIZATION_LD} />
      <JsonLd data={SOFTWARE_LD} />
      <JsonLd data={faqLd(faq)} />
    </>
  );
}
