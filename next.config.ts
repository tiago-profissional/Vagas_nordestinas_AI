import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";

// CSP básica para o que não passa pelo proxy.ts (API e arquivos do Next).
// A CSP completa das páginas, com nonce, está no proxy.ts.
const basicCsp = [
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  },
  ...(isProd
    ? [
        {
          key: "Strict-Transport-Security",
          value: "max-age=63072000; includeSubDomains",
        },
      ]
    : []),
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async redirects() {
    // A lista antiga (/jobs) agora é a busca do portal. app/jobs/page.tsx fica
    // no lugar; /jobs/[id] continua respondendo. Temporário (307), dá para voltar.
    return [{ source: "/jobs", destination: "/portal/jobs", permanent: false }];
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      ...["/api/:path*", "/_next/:path*", "/favicon.ico"].map((source) => ({
        source,
        headers: [{ key: "Content-Security-Policy", value: basicCsp }],
      })),
      // O token de reset vai na query string: nunca vazar via Referer.
      {
        source: "/portal/reset-password",
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      },
    ];
  },
};

export default nextConfig;
