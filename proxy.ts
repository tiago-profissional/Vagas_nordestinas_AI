import { NextResponse, type NextRequest } from "next/server";

// CSP das páginas, com um nonce novo a cada pedido: só roda o script que o
// próprio Next marcou. As rotas fora do "matcher" recebem a CSP básica do
// next.config.ts.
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

export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = [
    "default-src 'self'",
    // O React usa eval apenas em desenvolvimento.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isProd ? "" : " 'unsafe-eval'"}`,
    // Estilos continuam com 'unsafe-inline': os avisos na tela (react-hot-toast)
    // e os atributos style não aceitam nonce.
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

  // O Next lê o nonce da CSP do pedido e o coloca nos scripts da página.
  const headers = new Headers(request.headers);
  headers.set("Content-Security-Policy", csp);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: ["/((?!api/|_next/|favicon.ico).*)"],
};
