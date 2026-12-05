import { NextResponse } from "next/server";

import { HELP_ARTICLES } from "../../../../lib/help-articles";
import { answerQuestion, validateQuestion } from "../../../../lib/help-search";
import { consumeRateLimit, getClientIp, tooManyRequestsResponse } from "../../../../lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "no-store" };
const fail = (message: string, status: number) => NextResponse.json({ message }, { status, headers });

// Não lê sessão nem banco: só os artigos públicos. A pergunta não é gravada.
export async function POST(request: Request) {
  const limit = consumeRateLimit(`help:${getClientIp(request)}`, 20, 10 * 60 * 1000);
  if (!limit.allowed) return tooManyRequestsResponse(limit.retryAfterSeconds);
  if (Number(request.headers.get("content-length")) > 4096) return fail("Pergunta grande demais.", 413);
  const text = await request.text();
  if (text.length > 4096) return fail("Pergunta grande demais.", 413);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return fail("Corpo JSON inválido.", 400);
  }
  const input = validateQuestion(body);
  if ("error" in input) return fail(input.error, 422);
  return NextResponse.json(answerQuestion(input.question, HELP_ARTICLES), { headers });
}
