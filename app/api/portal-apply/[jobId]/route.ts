import { NextResponse } from "next/server";

import {
  getApplyPreview,
  PortalApplyError,
  portalApplyErrorResponse,
  readSubmitInput,
  requireApplicant,
  submitApplication,
} from "../../../lib/portal-apply";
import { APPLY_RATE_LIMIT } from "../../../lib/portal-apply-rules";
import { consumeRateLimit, tooManyRequestsResponse } from "../../../lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

type RouteContext = { params: Promise<{ jobId: string }> };

/**
 * Prévia da candidatura pelo portal: o texto do consentimento, a cópia exata do que será enviado
 * (tirada do currículo confirmado) e a impressão digital dela. Não grava nada.
 * `?phone=1` inclui o telefone na prévia.
 */
export async function GET(request: Request, context: RouteContext) {
  try {
    const user = await requireApplicant(request);
    const limit = consumeRateLimit(`portal-apply:preview:${user.id}`, 60, 60 * 1000);
    if (!limit.allowed) return tooManyRequestsResponse(limit.retryAfterSeconds);
    const { jobId } = await context.params;
    const includePhone = new URL(request.url).searchParams.get("phone") === "1";
    const preview = await getApplyPreview(user.id, jobId, includePhone);
    return NextResponse.json({ success: true, ...preview }, { headers: NO_STORE });
  } catch (error) {
    return portalApplyErrorResponse(error);
  }
}

/**
 * Envia a candidatura: { accept: true, consent_version, preview_hash, include_phone?, message? }.
 * Se o currículo ou a vaga mudou desde a prévia, responde 409 com a prévia nova (nada é enviado).
 * Repetir o envio devolve a candidatura que já existe (200), sem mudar o que a empresa recebeu.
 */
export async function POST(request: Request, context: RouteContext) {
  try {
    const user = await requireApplicant(request);
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new PortalApplyError("Corpo JSON inválido.", 400);
    }
    const input = readSubmitInput(body);
    // O limite só conta tentativas bem formadas.
    const limit = consumeRateLimit(`portal-apply:submit:${user.id}`, APPLY_RATE_LIMIT.max, APPLY_RATE_LIMIT.windowMs);
    if (!limit.allowed) return tooManyRequestsResponse(limit.retryAfterSeconds);
    const { jobId } = await context.params;
    const result = await submitApplication(user.id, jobId, input);
    return NextResponse.json(
      { success: true, already: result.already, application: result.application },
      { status: result.already ? 200 : 201, headers: NO_STORE },
    );
  } catch (error) {
    return portalApplyErrorResponse(error);
  }
}
