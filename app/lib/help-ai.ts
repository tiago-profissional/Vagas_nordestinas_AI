/**
 * Chat de ajuda com IA: o lado do Next.js. O prompt, a chamada ao modelo e as travas da resposta
 * (fonte existente, sem link, números só das fontes) ficam no serviço de IA (ai-service,
 * help_service.py). Aqui: tirar dados pessoais antes de sair, ler o histórico e dar à resposta
 * a forma que a tela já conhece. Módulo puro.
 */
import type { HelpArticle } from "./help-articles";
import { MAX_QUESTION, NO_EVIDENCE, tokenize, toSource, type HelpAnswer } from "./help-search";
import { redact } from "./resume-guard";

export const MAX_HISTORY = 3;
const MAX_ANSWER = 600;
const CPF = /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g;

/** Tira CPF, e-mail, telefone e links antes de o texto sair para a IA. */
export const hideData = (text: string) => redact(text.replace(CPF, "[cpf]"), "");

/** Perguntas anteriores vindas do navegador. Só texto do visitante, limitado. */
export function readHistory(body: unknown): string[] {
  const raw = typeof body === "object" && body !== null ? (body as Record<string, unknown>).history : undefined;
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((q): q is string => typeof q === "string")
    .map((q) => q.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, MAX_QUESTION))
    .filter(Boolean)
    .slice(-MAX_HISTORY);
}

/** O que sai para o serviço de IA: só os artigos e o texto do visitante, sem dados pessoais. */
export function buildHelpRequest(question: string, history: string[], articles: HelpArticle[]) {
  return {
    question: hideData(question),
    history: history.map(hideData),
    articles: articles.map(({ slug, title, paragraphs }) => ({ slug, title, paragraphs })),
  };
}

/**
 * Dá à resposta do serviço a forma da tela. Não confia no serviço: confere o formato e
 * as fontes. null = usa o modo sem IA.
 */
export function toHelpAnswer(value: unknown, question: string, articles: HelpArticle[]): HelpAnswer | null {
  if (!value || typeof value !== "object") return null;
  const { answered, answer, sources } = value as Record<string, unknown>;
  if (answered === false) return { answered: false, reason: "no_evidence", answer: NO_EVIDENCE, sources: [] };
  if (answered !== true || typeof answer !== "string" || !Array.isArray(sources)) return null;
  const text = answer.trim();
  if (!text || text.length > MAX_ANSWER || /https?:|www\./i.test(text)) return null;
  const cited = [...new Set(sources)]
    .map((slug) => articles.find((a) => a.slug === slug))
    .filter((a): a is HelpArticle => Boolean(a))
    .slice(0, 3);
  if (!cited.length) return null;
  const query = tokenize(question);
  return { answered: true, ambiguous: false, answer: text, sources: cited.map((a) => toSource(a, query)) };
}
