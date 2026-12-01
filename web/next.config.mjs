const isDev = process.env.NODE_ENV !== "production";
const apiOrigin = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080").origin;
  } catch {
    return "";
  }
})();

// Content-Security-Policy. The login token lives in localStorage, so the main job here is that injected code cannot
// load scripts from elsewhere or send data anywhere but our own API (connect-src / img-src / media-src).
// 'unsafe-inline' scripts stay allowed: Next.js inlines its bootstrap, and printing opens popups with a small script.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  `img-src 'self' data: blob: ${apiOrigin}`,
  `media-src 'self' blob: ${apiOrigin}`,
  `connect-src 'self' ${apiOrigin} https://api.github.com${isDev ? " ws: http://localhost:*" : ""}`,
  "frame-src 'self' blob:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isDev ? [] : ["upgrade-insecure-requests"])
].join("; ");

/** @type {import("next").NextConfig} */
const nextConfig = {
  reactStrictMode: true,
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
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          { key: "Content-Security-Policy", value: csp },
          // browsers only honour HSTS over HTTPS, so this is harmless on localhost
          { key: "Strict-Transport-Security", value: "max-age=31536000" }
        ]
      }
    ];
  }
};

export default nextConfig;
