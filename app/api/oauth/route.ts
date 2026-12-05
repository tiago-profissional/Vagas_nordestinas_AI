import { NextResponse } from "next/server";

import { getSessionUser } from "../../lib/auth";
import { getProviderConfig, OAUTH_PROVIDERS } from "../../lib/oauth";
import { listLinkedProviders } from "../../lib/oauth-accounts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Quais botões mostrar: só os provedores com variáveis configuradas.
export async function GET(request: Request) {
  const providers = OAUTH_PROVIDERS.filter((p) => getProviderConfig(p, process.env));
  let linked: string[] = [];
  if (providers.length) {
    try {
      const user = await getSessionUser(request);
      if (user) linked = await listLinkedProviders(user.id);
    } catch (error) {
      console.error("OAuth linked lookup failed:", error instanceof Error ? error.name : "UnknownError");
    }
  }
  return NextResponse.json({ providers, linked }, { headers: { "Cache-Control": "no-store" } });
}
