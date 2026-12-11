import { NextResponse } from "next/server";

import { aiServiceReady, callAiService } from "../../../../lib/ai-service";
import { HELP_ARTICLES } from "../../../../lib/help-articles";
import { buildHelpRequest, readHistory, toHelpAnswer } from "../../../../lib/help-ai";
import { answerQuestion, isUsable, validateQuestion } from "../../../../lib/help-search";
import { consumeRateLimit, getClientIp, tooManyRequestsResponse } from "../../../../lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "no-store" };
const fail = (message: string, status: number) => NextResponse.json({ message }, { status, headers });

/** null = serviço de IA não configurado, desligado, no limite ou com falha: usa o modo sem IA. */
async function askAi(question: string, history: string[]) {
  if (!aiServiceReady() || process.env.HELP_AI === "off") return null;
  // Teto diário para todos os visitantes juntos, para o custo não disparar.
  const daily = Number(process.env.HELP_AI_DAILY_LIMIT) || 200;
  if (!consumeRateLimit("help-ai:all", daily, 24 * 60 * 60 * 1000).allowed) return null;
  const articles = HELP_ARTICLES.filter((a) => isUsable(a));
  const result = await callAiService<unknown>("/ai/help/answer", buildHelpRequest(question, history, articles), 12_000);
  if (!result.ok) return null;
  const answer = toHelpAnswer(result.data, question, articles);
  if (!answer) console.warn("Help AI failed:", "RESPOSTA_RECUSADA");
  return answer;
}

// Não lê sessão nem banco: só os artigos públicos. A pergunta não é gravada aqui;
// com a IA ligada, ela vai ao serviço de IA sem CPF, e-mail, telefone e links.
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
  const ai = await askAi(input.question, readHistory(body));
  const answer = ai ?? answerQuestion(input.question, HELP_ARTICLES);
  return NextResponse.json({ ...answer, mode: ai ? "ai" : "rules" }, { headers });
}
