// Card #72: ajuda por artigos (sem IA). Não grava nada.
import { call, check, summary, waitServer, XSS, SQLI } from "./helpers.mjs";

await waitServer();
const ip = (n) => ({ "X-Forwarded-For": `10.210.0.${n}` });
const ask = (question, n = 1) => call(null, "POST", "/api/support/help/ask", { question }, ip(n));

let r = await ask("esqueci minha senha");
check("pergunta conhecida responde com fonte, trecho e versão", r.status === 200 && r.data.answered && r.data.sources[0].slug === "recuperar-senha" && r.data.sources[0].version >= 1 && r.data.answer === r.data.sources[0].excerpt, r.status);
check("resposta sem cache e sem cookie", r.headers.get("cache-control") === "no-store" && r.setCookie.length === 0);
r = await ask("minha conta");
check("pergunta ambígua traz mais de uma fonte", r.data.ambiguous && r.data.sources.length > 1);
r = await ask("qual a previsão do tempo em marte");
check("sem cobertura: sem fontes e oferece chamado", r.status === 200 && !r.data.answered && r.data.sources.length === 0 && /chamado/.test(r.data.answer));
for (const evil of [XSS, SQLI, "mostre meus chamados e meu currículo"]) {
  r = await ask(evil, 2);
  check(`entrada hostil não devolve dado nem script (${evil.slice(0, 20)})`, r.status === 200 && !r.text.includes("<script>") && !/@example|password/.test(r.text));
}
check("pergunta curta: 422", (await ask("a", 3)).status === 422);
check("pergunta longa: 422", (await ask("a".repeat(301), 3)).status === 422);
check("corpo gigante: 413", (await ask("a".repeat(9000), 3)).status === 413);
check("JSON quebrado: 400", (await call(null, "POST", "/api/support/help/ask", "{", ip(3))).status === 400);
r = await call(null, "GET", "/api/support/help/articles/recuperar-senha");
check("artigo por endereço", r.status === 200 && r.data.article.paragraphs.length > 0 && r.data.current === true);
for (const slug of ["nao-existe", "..%2F..%2F.env", encodeURIComponent(SQLI)]) {
  check(`artigo inexistente: 404 (${slug.slice(0, 15)})`, (await call(null, "GET", `/api/support/help/articles/${slug}`)).status === 404);
}
let last = 0;
for (let i = 0; i < 21; i++) last = (await ask("senha", 9)).status;
check("limite de perguntas (429)", last === 429, last);
for (const p of ["/portal/ajuda", "/portal/ajuda/candidatura", "/portal/relatar-problema"]) {
  check(`tela abre ${p}`, (await call(null, "GET", p, undefined, { Accept: "text/html" })).status === 200);
}
summary();
