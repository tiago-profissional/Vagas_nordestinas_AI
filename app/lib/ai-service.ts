/**
 * Cliente do serviço de IA (Python, pasta ai-service). Servidor.
 *
 * O Next.js cuida de sessão, consentimento, limites e banco; o serviço faz o trabalho de IA
 * (prompts, chamada ao modelo, travas contra invenção, comparação). Nada de IA roda aqui.
 *
 * Qualquer falha vira { ok: false, code } e quem chamou usa o plano B sem IA. Depois de
 * falhas seguidas, o serviço fica de fora por um tempo, para a tela não esperar o tempo
 * limite a cada clique.
 */
const FAILURES_TO_OPEN = 3;
const COOLDOWN_MS = 30_000;
const NOT_AN_OUTAGE = new Set([422, 502]); // pedido recusado ou resposta do modelo recusada: o serviço está vivo

let failures = 0;
let openUntil = 0;

export type AiResult<T> = { ok: true; data: T } | { ok: false; code: string };

export function aiServiceConfig(env: Record<string, string | undefined> = process.env): { url: string; token: string } | null {
  const raw = env.AI_SERVICE_URL?.trim();
  const token = env.AI_SERVICE_TOKEN ?? "";
  if (!raw || !token) return null;
  try {
    const url = new URL(raw);
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) return null;
    return { url: `${url.origin}${url.pathname.replace(/\/+$/, "")}`, token };
  } catch {
    return null;
  }
}

export const aiServiceReady = () => aiServiceConfig() !== null;

/** Só para os testes. */
export function resetAiServiceCircuit() {
  failures = 0;
  openUntil = 0;
}

export async function callAiService<T>(path: string, body: unknown, timeoutMs: number): Promise<AiResult<T>> {
  const config = aiServiceConfig();
  if (!config) return { ok: false, code: "not_configured" };
  if (Date.now() < openUntil) return { ok: false, code: "circuit_open" };
  const fail = (code: string, outage: boolean): AiResult<T> => {
    if (outage && ++failures >= FAILURES_TO_OPEN) openUntil = Date.now() + COOLDOWN_MS;
    // Só o código: nunca o corpo da resposta, que pode repetir o currículo.
    console.error("AI service failed:", code);
    return { ok: false, code };
  };
  let response: Response;
  try {
    response = await fetch(`${config.url}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Internal-Token": config.token },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    return fail(timedOut ? "timeout" : "network", true);
  }
  if (!response.ok) {
    const code = await response.json().then((v: { code?: unknown }) => (typeof v?.code === "string" ? v.code : ""), () => "");
    return fail(`http_${response.status}${code ? `:${code}` : ""}`, !NOT_AN_OUTAGE.has(response.status));
  }
  try {
    const data = (await response.json()) as T;
    failures = 0;
    return { ok: true, data };
  } catch {
    return fail("bad_response", true);
  }
}
