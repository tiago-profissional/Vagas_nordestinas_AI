/**
 * Card #72, primeira versão sem IA: busca por relevância (TF-IDF) nos artigos
 * e resposta com um trecho literal, sempre com a fonte. Nada é gerado.
 * Para usar um modelo de IA no futuro, substitua `composeAnswer`, mantendo a
 * regra de só responder com fontes recuperadas. Módulo puro.
 */
import type { HelpArticle } from "./help-articles";

export const MAX_QUESTION = 300;
const MAX_AGE_DAYS = 365;
const MIN_COVERAGE = 0.5;
const AMBIGUOUS_RATIO = 0.75;

const STOPWORDS = new Set(
  "a o as os um uma de do da dos das em no na nos nas por para com sem e ou que como eu meu minha meus minhas se ao aos posso pode quero preciso consigo faco fazer onde quando qual quais porque isso essa esse este esta ja nao sim me mais ser ter tem sou estou la aqui sobre portal site plataforma".split(" "),
);
const SYNONYMS: Record<string, string> = {
  apago: "excluir", apagar: "excluir", deletar: "excluir", deleto: "excluir", excluo: "excluir", remover: "excluir",
  password: "senha", cv: "curriculo", resume: "curriculo", ticket: "chamado", vagas: "vaga", emprego: "vaga", empregos: "vaga",
};

export function tokenize(text: string) {
  return text
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1 && !STOPWORDS.has(w))
    .map((w) => SYNONYMS[w] ?? w)
    // radical simples: "candidatar", "candidatura" e "candidaturas" coincidem
    .map((w) => (w.length > 6 ? w.slice(0, 6) : w.replace(/s$/, "")));
}

export function isUsable(article: HelpArticle, now = new Date()) {
  const age = (now.getTime() - new Date(`${article.reviewedAt}T00:00:00Z`).getTime()) / 86_400_000;
  return article.status === "published" && age <= MAX_AGE_DAYS;
}

export type Source = { slug: string; title: string; version: number; reviewedAt: string; excerpt: string };
export type HelpAnswer =
  | { answered: true; ambiguous: boolean; answer: string; sources: Source[] }
  | { answered: false; reason: "no_evidence" | "outdated"; answer: string; sources: [] };

type Scored = { article: HelpArticle; score: number; coverage: number };

function rank(query: string[], articles: HelpArticle[]): Scored[] {
  const docs = articles.map((article) => {
    const strong = tokenize(`${article.title} ${article.keywords.join(" ")}`);
    const body = tokenize(article.paragraphs.join(" "));
    return { article, strong: new Set(strong), all: [...strong, ...strong, ...strong, ...body] };
  });
  const idf = new Map(query.map((term) => {
    const found = docs.filter((d) => d.all.includes(term)).length;
    return [term, Math.log(1 + docs.length / (1 + found))];
  }));
  const total = query.reduce((sum, t) => sum + idf.get(t)!, 0);
  return docs
    .map(({ article, strong, all }) => {
      let score = 0;
      let covered = 0;
      for (const term of query) {
        const count = all.filter((w) => w === term).length;
        if (!count) continue;
        score += (count / Math.sqrt(all.length)) * idf.get(term)!;
        covered += idf.get(term)!;
      }
      // Exige ao menos um termo no título ou nas palavras-chave.
      return { article, score, coverage: query.some((t) => strong.has(t)) ? covered / total : 0 };
    })
    .filter((d) => d.coverage >= MIN_COVERAGE)
    .sort((a, b) => b.score - a.score);
}

function toSource(article: HelpArticle, query: string[]): Source {
  const hits = (text: string) => { const words = new Set(tokenize(text)); return query.filter((t) => words.has(t)).length; };
  const excerpt = [...article.paragraphs].sort((a, b) => hits(b) - hits(a))[0];
  return { slug: article.slug, title: article.title, version: article.version, reviewedAt: article.reviewedAt, excerpt };
}

const NO_EVIDENCE = "Não encontrei essa resposta nos artigos de ajuda. Você pode abrir um chamado com a sua pergunta.";

function composeAnswer(sources: Source[], ambiguous: boolean) {
  return ambiguous
    ? "Sua pergunta pode ser sobre mais de um assunto. Veja os trechos abaixo."
    : sources[0].excerpt;
}

export function answerQuestion(question: string, articles: HelpArticle[], now = new Date()): HelpAnswer {
  const query = [...new Set(tokenize(question.slice(0, MAX_QUESTION)))];
  const none: HelpAnswer = { answered: false, reason: "no_evidence", answer: NO_EVIDENCE, sources: [] };
  if (!query.length) return none;
  const ranked = rank(query, articles.filter((a) => isUsable(a, now)));
  if (!ranked.length) {
    const old = rank(query, articles.filter((a) => !isUsable(a, now))).length > 0;
    return old ? { ...none, reason: "outdated" } : none;
  }
  // Uma palavra só que serve a vários artigos é pergunta ambígua.
  const close = ranked.filter((r) => query.length === 1 || r.score >= ranked[0].score * AMBIGUOUS_RATIO).slice(0, 3);
  const sources = close.map((r) => toSource(r.article, query));
  const ambiguous = sources.length > 1;
  return { answered: true, ambiguous, answer: composeAnswer(sources, ambiguous), sources };
}

export function validateQuestion(body: unknown): { question: string } | { error: string } {
  const raw = typeof body === "object" && body !== null ? (body as Record<string, unknown>).question : undefined;
  if (typeof raw !== "string") return { error: "Escreva sua pergunta." };
  const question = raw.replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  if (question.length < 3) return { error: "Escreva sua pergunta." };
  if (question.length > MAX_QUESTION) return { error: `A pergunta pode ter até ${MAX_QUESTION} caracteres.` };
  return { question };
}
