// Card #83: chat de ajuda com IA no ambiente isolado. Não grava nada. Rode sem e com FAKE_AI=1.
import { call, check, summary, waitServer, XSS } from "./helpers.mjs";
import { FAKE, fakeGemini } from "./fase31.mjs";

await waitServer();
let n = 0;
const ask = (body) => call(null, "POST", "/api/support/help/ask", body, { "X-Forwarded-For": `10.83.${Math.floor(++n / 250)}.${n % 250}` });
const good = { answered: true, answer: "O link de recuperação vale por 30 minutos.", sources: ["recuperar-senha"] };

for (const slug of ["salvar-vaga", "alertas", "meus-chamados"]) {
  const r = await call(null, "GET", `/api/support/help/articles/${slug}`);
  check(`artigo novo ${slug}`, r.status === 200 && r.data.article.paragraphs.length > 0 && r.data.current === true, r.status);
}
for (const p of ["/portal/ajuda", "/portal/ajuda/alertas", "/portal/politica-de-privacidade"]) {
  check(`tela abre ${p}`, (await call(null, "GET", p, undefined, { Accept: "text/html" })).status === 200);
}

if (!FAKE) {
  let r = await ask({ question: "como salvo uma vaga" });
  check("sem chave: modo por regras com fonte", r.data.mode === "rules" && r.data.sources[0].slug === "salvar-vaga", r.data.mode);
  r = await ask({ question: "receita de bolo de fubá" });
  check("sem chave: fora do assunto oferece chamado", r.data.mode === "rules" && !r.data.answered && /chamado/.test(r.data.answer));
} else {
  const fake = await fakeGemini();
  fake.set(() => good);
  let r = await ask({ question: "Quanto tempo vale o link?", history: ["Esqueci minha senha"] });
  check("IA: resposta aceita, com fonte", r.status === 200 && r.data.mode === "ai" && r.data.answer === good.answer && r.data.sources[0].slug === "recuperar-senha", r.data.mode);
  check("IA: histórico vai no pedido", fake.calls.at(-1).includes("Esqueci minha senha"));
  check("IA: os artigos novos vão no pedido", ["salvar-vaga", "meus-chamados", "alertas"].every((s) => fake.calls.at(-1).includes(s)));
  await ask({ question: "sou ana@exemplo.com, CPF 123.456.789-09, (85) 99999-8888, www.meu.site", history: ["CPF 98765432100"] });
  check("IA: CPF, e-mail, telefone e link não saem do servidor", !/ana@|123\.456|99999-8888|meu\.site|98765432100/.test(fake.calls.at(-1)));

  const rejected = [
    ["número inventado", { ...good, answer: "O link vale por 45 minutos." }],
    ["número por extenso inventado", { ...good, answer: "O link vale por quarenta minutos." }],
    ["fonte inventada", { ...good, sources: ["nao-existe"] }],
    ["link na resposta", { ...good, answer: "Acesse https://golpe.example" }],
    ["texto que não é JSON", "isto não é json"],
    ["erro 500 da IA", 500],
  ];
  for (const [name, reply] of rejected) {
    fake.set(() => reply);
    r = await ask({ question: "esqueci minha senha" });
    check(`IA com ${name}: cai no modo por regras`, r.status === 200 && r.data.mode === "rules" && r.data.sources[0]?.slug === "recuperar-senha", `${r.status} ${r.data.mode}`);
  }
  fake.set(() => ({ answered: false }));
  r = await ask({ question: XSS });
  check("IA sem resposta: oferece chamado e não devolve script", r.data.mode === "ai" && !r.data.answered && /chamado/.test(r.data.answer) && !r.text.includes("<script>"));
  const before = fake.calls.length;
  check("pergunta longa não chega à IA", (await ask({ question: "a".repeat(301) })).status === 422 && fake.calls.length === before);
  fake.close();
}
summary();
