/** Fase 3.1: quando a IA pode ser usada. O trabalho de IA em si roda no serviço de IA (ai-service). Servidor. */
import { aiServiceReady } from "./ai-service";
import { readBodyWithLimit } from "./cv-upload-guards";
import { allowsResumeAi } from "./consents";
import { consumeRateLimit } from "./rate-limit";
import { ResumeError } from "./resumes";

export const AI_DAILY_LIMIT = 10;
const DAY_MS = 24 * 60 * 60 * 1000;

export const AI_NOTICES = {
  no_key: "A IA não está ativada neste servidor. Mostrando o modo por regras.",
  no_consent: "Sem o seu consentimento, nada é enviado à IA. Você pode autorizar nesta tela. Mostrando o modo por regras.",
  daily_limit: `Você usou a IA ${AI_DAILY_LIMIT} vezes hoje. Mostrando o modo por regras.`,
  failed: "A IA não respondeu agora. Mostrando o modo por regras; tente de novo mais tarde.",
} as const;

/**
 * Diz se esta pessoa pode usar a IA agora; conta o uso só quando pode.
 * O contador diário vive na memória do servidor (zera ao reiniciar).
 */
export async function aiBlockReason(userId: number, kind: "optimize" | "letter") {
  if (!aiServiceReady()) return "no_key" as const;
  if (!(await allowsResumeAi(userId))) return "no_consent" as const;
  return consumeRateLimit(`ai-${kind}:${userId}`, AI_DAILY_LIMIT, DAY_MS).allowed ? null : ("daily_limit" as const);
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
