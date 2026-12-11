// Chat de ajuda com IA, lado do Next.js (sem servidor e sem o serviço de IA).
// As travas do texto da IA (número, link, fonte) são testadas no serviço Python: ai-service/tests/test_help.py.
import "./ts-hooks.mjs";

const { buildHelpRequest, hideData, readHistory, toHelpAnswer } = await import("../../app/lib/help-ai.ts");
const { HELP_ARTICLES } = await import("../../app/lib/help-articles.ts");
const { answerQuestion } = await import("../../app/lib/help-search.ts");

let ok = 0, fail = 0;
const check = (n, c) => { c ? ok++ : fail++; console.log(`${c ? "PASSOU" : "FALHOU"}  ${n}`); };
const convert = (value) => toHelpAnswer(value, "esqueci minha senha", HELP_ARTICLES);
const good = { answered: true, answer: "O link vale por 30 minutos.", sources: ["recuperar-senha"] };

const r = convert(good);
check("resposta do serviço vira a forma da tela, com a fonte completa", r?.answered && r.sources[0].slug === "recuperar-senha" && r.sources[0].title && r.answer === good.answer);
check("fonte que o Next não conhece é recusada (não confia no serviço)", convert({ ...good, sources: ["nao-existe"] }) === null);
check("sem fonte é recusada", convert({ ...good, sources: [] }) === null);
check("link é recusado", convert({ ...good, answer: "Acesse https://exemplo.com" }) === null);
check("resposta enorme é recusada", convert({ ...good, answer: "a".repeat(601) }) === null);
check("formato errado é recusado", [null, "x", {}, { answered: "sim" }, { answered: true, answer: 3, sources: [] }].every((v) => convert(v) === null));
check("no máximo 3 fontes", convert({ ...good, sources: HELP_ARTICLES.slice(0, 5).map((a) => a.slug) }).sources.length === 3);
const none = convert({ answered: false });
check("sem resposta oferece chamado", none && !none.answered && /chamado/.test(none.answer));

const hidden = hideData("sou ana@exemplo.com, CPF 123.456.789-09, (85) 99999-8888, www.meu.site");
check("dados pessoais saem do texto", !/ana@|123\.456|99999|meu\.site/.test(hidden));
const request = JSON.stringify(buildHelpRequest("meu e-mail é a@b.com", ["ligue (85) 99999-8888"], HELP_ARTICLES));
check("o que sai para o serviço vai sem e-mail e telefone", !/a@b\.com|99999/.test(request));
check("só slug, título e parágrafos dos artigos saem", buildHelpRequest("oi", [], HELP_ARTICLES).articles.every((a) => Object.keys(a).sort().join() === "paragraphs,slug,title"));
check("histórico é limitado", readHistory({ history: ["1", 2, "3", "4", "a".repeat(999)] }).length === 3 && readHistory({ history: ["a".repeat(999)] })[0].length === 300);
check("histórico inválido vira vazio", readHistory(null).length === 0 && readHistory({ history: "x" }).length === 0);
const novas = [["como salvo uma vaga", "salvar-vaga"], ["como criar um alerta de vagas", "alertas"], ["como acompanhar meus chamados", "meus-chamados"]];
for (const [question, slug] of novas) check(`modo sem IA acha o artigo ${slug}`, answerQuestion(question, HELP_ARTICLES).sources[0]?.slug === slug);
console.log(`\n${ok} de ${ok + fail} passaram`);
process.exitCode = fail ? 1 : 0;
