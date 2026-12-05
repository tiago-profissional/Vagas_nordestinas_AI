import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";

function originOf(value: string | undefined) {
  if (!value) return null;
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

// Origens extras que o navegador pode chamar (serviço de IA, API).
const connectSources = [
  "'self'",
  originOf(process.env.NEXT_PUBLIC_AI_API_URL),
  originOf(process.env.NEXT_PUBLIC_API_URL),
  // O HMR do next dev usa WebSocket.
  ...(isProd ? [] : ["ws:", "wss:"]),
].filter((source): source is string => Boolean(source));

// CSP aplicada de verdade: só diretivas que não quebram a página.
const enforcedCsp = [
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

// CSP completa em modo Report-Only: o navegador só registra violações no
// console. Depois de conferir que nada legítimo é bloqueado, mova estas
// diretivas para o header "Content-Security-Policy" (idealmente com nonce,
// veja node_modules/next/dist/docs/app/guides/content-security-policy.md).
const reportOnlyCsp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isProd ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  `connect-src ${connectSources.join(" ")}`,
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: enforcedCsp },
  { key: "Content-Security-Policy-Report-Only", value: reportOnlyCsp },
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
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // O token de reset vai na query string: nunca vazar via Referer.
      {
        source: "/portal/reset-password",
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      },
    ];
  },
};

export default nextConfig;
