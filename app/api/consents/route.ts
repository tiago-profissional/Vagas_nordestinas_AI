import { NextResponse } from "next/server";

import { getSessionUser, AuthConfigurationError } from "../../lib/auth";
import { pauseAllAlerts } from "../../lib/job-alerts";
import { clearJobViews } from "../../lib/job-views";
import { getConsents, isConsentType, setConsent } from "../../lib/consents";
import { consumeRateLimit, tooManyRequestsResponse } from "../../lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

function errorResponse(error: unknown) {
  if (error instanceof AuthConfigurationError) {
    return json({ message: "O serviço de privacidade não está configurado." }, 503);
  }
  const code =
    typeof error === "object" && error !== null && "code" in error &&
    typeof error.code === "string" && /^[A-Z0-9_]+$/.test(error.code)
      ? error.code
      : "UNKNOWN";
  console.error("Consents API failed:", code);
  return json({ message: "Não foi possível concluir a solicitação. Tente novamente." }, 500);
}

/** Estado atual dos consentimentos do usuário logado. */
export async function GET(request: Request) {
  try {
    const user = await getSessionUser(request);
    if (!user) return json({ message: "Entre na sua conta." }, 401);
    return json({ success: true, consents: await getConsents(user.id) });
  } catch (error) {
    return errorResponse(error);
  }
}

/**
 * Concede ou revoga um consentimento: { "type": "history", "granted": false }.
 * Revogar o histórico também apaga o histórico já guardado; revogar os
 * alertas pausa todos os alertas.
 */
export async function PUT(request: Request) {
  try {
    const user = await getSessionUser(request);
    if (!user) return json({ message: "Entre na sua conta." }, 401);

    const limit = consumeRateLimit(`consents:${user.id}`, 30, 60 * 1000);
    if (!limit.allowed) return tooManyRequestsResponse(limit.retryAfterSeconds);

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return json({ message: "Corpo JSON inválido." }, 400);
    }
    if (
      typeof body !== "object" || body === null ||
      !("type" in body) || !isConsentType(body.type) ||
      !("granted" in body) || typeof body.granted !== "boolean"
    ) {
      return json({ message: "Consentimento inválido." }, 422);
    }

    await setConsent(user.id, body.type, body.granted);
    if (body.type === "history" && !body.granted) {
      await clearJobViews(user.id);
    }
    if (body.type === "alerts" && !body.granted) {
      await pauseAllAlerts(user.id);
    }
    return json({ success: true, consents: await getConsents(user.id) });
  } catch (error) {
    return errorResponse(error);
  }
}
