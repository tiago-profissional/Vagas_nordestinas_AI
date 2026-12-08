// Chat de ajuda com IA (sem servidor e sem chamar o Gemini): travas da resposta.
import "./ts-hooks.mjs";

const { aiErrorCode, buildHelpPrompt, hideData, parseHelpAnswer, readHistory } = await import("../../app/lib/help-ai.ts");
const { HELP_ARTICLES } = await import("../../app/lib/help-articles.ts");

let ok = 0, fail = 0;
const check = (n, c) => { c ? ok++ : fail++; console.log(`${c ? "PASSOU" : "FALHOU"}  ${n}`); };
const parse = (value) => parseHelpAnswer(value, "esqueci minha senha", HELP_ARTICLES);
const good = { answered: true, answer: "O link vale por 30 minutos.", sources: ["recuperar-senha"] };

const r = parse(good);
check("resposta com fonte válida é aceita", r?.answered && r.sources[0].slug === "recuperar-senha" && r.answer === good.answer);
check("número que não está na fonte é recusado", parse({ ...good, answer: "O link vale por 45 minutos." }) === null);
check("número por extenso que não está na fonte é recusado", parse({ ...good, answer: "O link vale por quarenta minutos." }) === null);
check("frase sem número é aceita", parse({ ...good, answer: "Você recebe um link para criar uma senha nova." })?.answered === true);
check("sem fonte é recusada", parse({ ...good, sources: [] }) === null);
check("fonte inventada é recusada", parse({ ...good, sources: ["nao-existe"] }) === null);
check("link é recusado", parse({ ...good, answer: "Acesse https://exemplo.com" }) === null);
check("resposta enorme é recusada", parse({ ...good, answer: "a".repeat(601) }) === null);
check("formato errado é recusado", [null, "x", {}, { answered: "sim" }].every((v) => parse(v) === null));
const none = parse({ answered: false });
check("sem resposta oferece chamado", none && !none.answered && /chamado/.test(none.answer));

const hidden = hideData("sou ana@exemplo.com, CPF 123.456.789-09, (85) 99999-8888, www.meu.site");
check("dados pessoais saem do texto", !/ana@|123\.456|99999|meu\.site/.test(hidden));
const prompt = buildHelpPrompt("meu e-mail é a@b.com", ["ligue (85) 99999-8888"], HELP_ARTICLES);
check("prompt vai sem e-mail e telefone", !/a@b\.com|99999/.test(prompt));
check("histórico é limitado", readHistory({ history: ["1", 2, "3", "4", "a".repeat(999)] }).length === 3 && readHistory({ history: ["a".repeat(999)] })[0].length === 300);
check("histórico inválido vira vazio", readHistory(null).length === 0 && readHistory({ history: "x" }).length === 0);
const secret = "Error fetching from https://x/y?key=segredo: pergunta do visitante";
check("código do erro: HTTP", aiErrorCode({ status: 429, message: secret }) === "HTTP_429");
check("código do erro: tempo, JSON, bloqueio e conexão",
  aiErrorCode(new Error("Request aborted when fetching x")) === "TEMPO_ESGOTADO" && aiErrorCode(new SyntaxError("x")) === "JSON_INVALIDO"
  && aiErrorCode({ response: {}, message: "blocked" }) === "RESPOSTA_BLOQUEADA" && aiErrorCode(new Error(secret)) === "SEM_CONEXAO");
check("código do erro nunca repete a mensagem", [secret, null, undefined, 7].every((v) => /^[A-Z_0-9]+$/.test(aiErrorCode(typeof v === "string" ? new Error(v) : v))));
const novas = [["como salvo uma vaga", "salvar-vaga"], ["como criar um alerta de vagas", "alertas"], ["como acompanhar meus chamados", "meus-chamados"]];
const { answerQuestion } = await import("../../app/lib/help-search.ts");
for (const [question, slug] of novas) check(`modo sem IA acha o artigo ${slug}`, answerQuestion(question, HELP_ARTICLES).sources[0]?.slug === slug);
console.log(`\n${ok} de ${ok + fail} passaram`);
process.exitCode = fail ? 1 : 0;
