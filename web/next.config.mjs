import { execSync } from "node:child_process";

/**
 * The same id in every part of one build (this file is read more than once): the git commit when there is one,
 * otherwise a time kept in the environment, which the build's worker processes inherit.
 */
function buildId() {
  if (!process.env.NEXT_PUBLIC_BUILD_ID) {
    let id = "";
    try { id = execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch { /* no git */ }
    process.env.NEXT_PUBLIC_BUILD_ID = id || String(Date.now());
  }
  return process.env.NEXT_PUBLIC_BUILD_ID;
}

/** @type {import("next").NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // one value per build: the Windows kassa compares it with /build-id and lights its "Yenilə" button
  env: { NEXT_PUBLIC_BUILD_ID: buildId() },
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
      }
    ];
  }
};

export default nextConfig;
