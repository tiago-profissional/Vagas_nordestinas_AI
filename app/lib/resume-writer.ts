/** Fase 3.1: quando a IA pode ser usada e como é chamada. Servidor. */
import { GoogleGenerativeAI } from "@google/generative-ai";

import { readBodyWithLimit } from "./cv-upload-guards";
import { hasConsent } from "./consents";
import { consumeRateLimit } from "./rate-limit";
import { geminiOptions } from "./resume-guard";
import { ResumeError } from "./resumes";

export const AI_DAILY_LIMIT = 10;
const DAY_MS = 24 * 60 * 60 * 1000;
const TIMEOUT_MS = 25_000;

export const AI_NOTICES = {
  no_key: "A IA não está ativada neste servidor. Mostrando o modo por regras.",
  no_consent: "Para usar a IA, ligue o consentimento de recomendações/IA em Alertas e Privacidade. Mostrando o modo por regras.",
  daily_limit: `Você usou a IA ${AI_DAILY_LIMIT} vezes hoje. Mostrando o modo por regras.`,
  failed: "A IA não respondeu agora. Mostrando o modo por regras; tente de novo mais tarde.",
} as const;

/**
 * Diz se esta pessoa pode usar a IA agora; conta o uso só quando pode.
 * O contador diário vive na memória do servidor (zera ao reiniciar).
 */
export async function aiBlockReason(userId: number, kind: "optimize" | "letter") {
  if (!process.env.GEMINI_API_KEY) return "no_key" as const;
  if (!(await hasConsent(userId, "recommendations").catch(() => false))) return "no_consent" as const;
  return consumeRateLimit(`ai-${kind}:${userId}`, AI_DAILY_LIMIT, DAY_MS).allowed ? null : ("daily_limit" as const);
}

/** Uma tentativa e mais uma. null = falhou ou veio fora do formato. */
export async function generateJson<T>(system: string, prompt: string, parse: (value: unknown) => T | null): Promise<T | null> {
  const model = new GoogleGenerativeAI(process.env.GEMINI_API_KEY ?? "").getGenerativeModel(
    { model: "gemini-2.5-flash", systemInstruction: system, generationConfig: { responseMimeType: "application/json" } },
    geminiOptions(process.env, TIMEOUT_MS),
  );
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const result = await model.generateContent(prompt);
      const parsed = parse(JSON.parse(result.response.text()));
      if (parsed) return parsed;
    } catch (error) {
      console.error("AI request failed:", error instanceof Error ? error.name : "UNKNOWN");
    }
  }
  return null;
}

/** Corpo JSON pequeno; vazio vira {}. */
export async function readJson(request: Request, limit: number): Promise<Record<string, unknown>> {
  if (!request.body) return {};
  const text = (await readBodyWithLimit(request, limit)).toString("utf8").trim();
  if (!text) return {};
  try {
    const value = JSON.parse(text);
    if (value && typeof value === "object" && !Array.isArray(value)) return value;
  } catch {
    // cai no erro abaixo
  }
  throw new ResumeError("Corpo JSON inválido.", 400);
}
