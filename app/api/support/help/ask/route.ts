import { GoogleGenerativeAI } from "@google/generative-ai";
import { NextResponse } from "next/server";

import { HELP_ARTICLES } from "../../../../lib/help-articles";
import { aiErrorCode, buildHelpPrompt, HELP_SYSTEM, parseHelpAnswer, readHistory } from "../../../../lib/help-ai";
import { answerQuestion, isUsable, validateQuestion } from "../../../../lib/help-search";
import { consumeRateLimit, getClientIp, tooManyRequestsResponse } from "../../../../lib/rate-limit";
import { geminiOptions } from "../../../../lib/resume-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "no-store" };
const fail = (message: string, status: number) => NextResponse.json({ message }, { status, headers });

/** null = sem chave, desligada, no limite ou com falha: usa o modo sem IA. */
async function askAi(question: string, history: string[]) {
  const key = process.env.GEMINI_API_KEY;
  if (!key || process.env.HELP_AI === "off") return null;
  // Teto diário para todos os visitantes juntos, para o custo não disparar.
  const daily = Number(process.env.HELP_AI_DAILY_LIMIT) || 200;
  if (!consumeRateLimit("help-ai:all", daily, 24 * 60 * 60 * 1000).allowed) return null;
  const articles = HELP_ARTICLES.filter((a) => isUsable(a));
  try {
    const model = new GoogleGenerativeAI(key).getGenerativeModel(
      {
        model: process.env.HELP_AI_MODEL || "gemini-2.5-flash",
        systemInstruction: HELP_SYSTEM,
        generationConfig: { responseMimeType: "application/json", temperature: 0.2 },
      },
      geminiOptions(process.env, 10_000),
    );
    const result = await model.generateContent(buildHelpPrompt(question, history, articles));
    const answer = parseHelpAnswer(JSON.parse(result.response.text()), question, articles);
    if (!answer) console.warn("Help AI failed:", "RESPOSTA_RECUSADA");
    return answer;
  } catch (error) {
    console.error("Help AI failed:", aiErrorCode(error));
    return null;
  }
}

// Não lê sessão nem banco: só os artigos públicos. A pergunta não é gravada aqui;
// com a IA ligada, ela é enviada ao Gemini sem CPF, e-mail, telefone e links.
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
