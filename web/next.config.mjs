import { readdirSync } from "node:fs";

/**
 * Pages Google must not index: every folder of src/app/(app) (the signed-in app, read at build time so a new page is
 * covered without a list to keep) and the private links (customer cabinets, card sign-up, view and reset links).
 * After the build the folders are gone (Docker), so a failed read keeps the list baked in at build time.
 */
function privatePaths() {
  let app = [];
  try {
    app = readdirSync(new URL("./src/app/(app)", import.meta.url), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => `/${d.name}`);
  } catch { /* runtime without sources */ }
  const links = ["/baxis", "/izle", "/kabinet", "/kart-qeydiyyat", "/kassa-giris", "/musteri-ekrani", "/sifre-berpa", "/sifre-unutdum", "/login"];
  return [...app, ...links];
}
const PRIVATE = privatePaths();

/** @type {import("next").NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  env: { PRIVATE_PATHS: PRIVATE.join(",") },
  poweredByHeader: false,
  async redirects() {
    // hesabpro.cloud/kart: the customers' bonus card app (HesabPro Kart), sent in the card SMS
    return [{ source: "/kart", destination: "https://github.com/BTB60/borcdefderi/releases/download/kart-latest/HesabPro-Kart.apk", permanent: false }];
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" }
        ]
      },
      // the signed-in app and private links: never in search results, even if a link to them leaks somewhere public
      ...PRIVATE.flatMap((p) => [p, `${p}/:path*`]).map((source) => ({ source, headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] }))
    ];
  }
};

export default nextConfig;
