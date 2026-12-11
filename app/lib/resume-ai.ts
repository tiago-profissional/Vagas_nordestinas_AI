/**
 * Leitura do currículo por IA: o lado do Next.js. O prompt, a chamada ao modelo e a limpeza da
 * resposta ficam no serviço de IA (ai-service, resume_service.py). Aqui só se envia o texto ou o
 * PDF e se confere de novo o formato antes de gravar. Servidor.
 */
import { aiServiceReady, callAiService } from "./ai-service";
import { parseAiResult } from "./resume-profile";

const TIMEOUT_MS = 70_000;

/** null = serviço de IA não configurado. Falha do serviço ou resposta fora do formato lançam erro. */
export async function analyzeWithAi(input: { text: string } | { pdf: Buffer }) {
  if (!aiServiceReady()) return null;
  const body = "pdf" in input ? { pdf_base64: input.pdf.toString("base64") } : { text: input.text };
  const result = await callAiService<{ data?: unknown }>("/ai/resume/extract", body, TIMEOUT_MS);
  if (!result.ok) throw new Error(`Serviço de IA: ${result.code}`);
  const parsed = parseAiResult(result.data?.data);
  if (!parsed) throw new Error("Resposta da IA fora do formato.");
  return parsed;
}
