// Card #72: busca nos artigos (sem servidor): conhecida, ambígua, sem resposta
// e documento desatualizado.
import { answerQuestion, validateQuestion, tokenize, isUsable } from "../../app/lib/help-search.ts";
import { HELP_ARTICLES } from "../../app/lib/help-articles.ts";

let ok = 0, fail = 0;
const check = (n, c, extra = "") => { c ? ok++ : fail++; console.log(`${c ? "PASSOU" : "FALHOU"}  ${n}${c ? "" : "  " + extra}`); };
const now = new Date("2026-12-06T00:00:00Z");
const ask = (q, articles = HELP_ARTICLES) => answerQuestion(q, articles, now);
const first = (r) => r.sources[0]?.slug;

for (const [q, slug] of [
  ["esqueci minha senha", "recuperar-senha"],
  ["como me candidatar a uma vaga?", "candidatura"],
  ["como apago minha conta?", "excluir-conta"],
  ["posso enviar currículo em pdf?", "curriculo"],
  ["como abrir um chamado", "abrir-chamado"],
  ["como criar uma conta", "criar-conta"],
]) {
  const r = ask(q);
  check(`pergunta conhecida: ${q}`, r.answered && r.sources.some((s) => s.slug === slug) && first(r) === slug, `${r.reason ?? ""} ${r.sources.map((s) => s.slug)}`);
}
const all = HELP_ARTICLES.flatMap((a) => a.paragraphs);
const r = ask("esqueci minha senha");
check("trecho é cópia literal do artigo", r.sources.every((s) => all.includes(s.excerpt)));
check("fonte mostra versão e data", r.sources.every((s) => s.version >= 1 && /^\d{4}-/.test(s.reviewedAt)));
const amb = ask("minha conta");
check("pergunta ambígua mostra mais de uma fonte", amb.answered && amb.ambiguous && amb.sources.length > 1, JSON.stringify(amb.sources.map((s) => s.slug)));
for (const q of ["qual a previsão do tempo amanhã em marte", "quanto custa um carro usado", "???", "", "de para com"]) {
  const none = ask(q);
  check(`sem resposta: "${q}"`, !none.answered && none.sources.length === 0 && /chamado/.test(none.answer), JSON.stringify(none.sources));
}
const old = HELP_ARTICLES.map((a) => (a.slug === "recuperar-senha" ? { ...a, status: "outdated" } : a));
const o = ask("redefinir senha", old);
check("artigo desatualizado não é usado", !o.sources.some((s) => s.slug === "recuperar-senha"));
const stale = [{ ...HELP_ARTICLES[1], reviewedAt: "2024-01-01" }];
const s = ask("esqueci minha senha", stale);
check("só documento velho: avisa e manda para chamado", !s.answered && s.reason === "outdated", JSON.stringify(s));
check("validade de 1 ano", !isUsable(stale[0], now) && isUsable(HELP_ARTICLES[1], now));
check("radical junta variações", new Set(tokenize("candidatar candidatura candidaturas")).size === 1);
check("pergunta validada", "error" in validateQuestion({ question: "a" }) && "error" in validateQuestion({ question: "a".repeat(301) }) && "error" in validateQuestion(null) && validateQuestion({ question: " oi? " }).question === "oi?");
check("slugs únicos", new Set(HELP_ARTICLES.map((a) => a.slug)).size === HELP_ARTICLES.length);
console.log(`\n${ok} de ${ok + fail} passaram`);
process.exitCode = fail ? 1 : 0;
