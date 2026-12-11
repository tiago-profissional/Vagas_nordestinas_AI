// Fase 3.1, otimizar currículo, lado do Next.js: o que sai para o serviço de IA, a forma da resposta e a aplicação.
// As travas contra invenção (número, habilidade, nome, cargo) são testadas no serviço Python:
// ai-service/tests/test_parity.py e test_optimize.py.
import "./ts-hooks.mjs";

const { diffWords, redact, resumeSourceText } = await import("../../app/lib/resume-guard.ts");
const { applyRewrites, buildOptimizeRequest, parseRewrites, passages, readOptimizeReview, sendablePassages } = await import("../../app/lib/resume-optimize.ts");

let ok = 0;
let total = 0;
const check = (name, cond, extra = "") => { total++; if (cond) ok++; else console.log(`FALHOU  ${name} ${extra}`); };

const before = "Fiz telas em React para 3 clientes e corrigi erros do sistema.";
check("redação tira e-mail, telefone, link e nome", redact("Maria Souza, maria@x.com, (85) 99999-8888, linkedin.com/in/m", "Maria Souza") === "[[NOME]], [e-mail], [telefone], [link]", redact("Maria Souza, maria@x.com, (85) 99999-8888, linkedin.com/in/m", "Maria Souza"));
check("período não é confundido com telefone", redact("2019-2023 e 2019 - 2023", "") === "2019-2023 e 2019 - 2023");

const profile = {
  name: "Maria Souza", email: "maria@x.com", phone: "85999998888", location: "Recife", summary: "Sou Maria e faço telas.", totalExperience: "2 anos",
  skills: ["React"], languages: [], education: [], projects: [{ name: "Portal", description: "Site de vagas em React." }],
  experience: [{ title: "Desenvolvedora", company: "Empresa Alfa", period: "2023", current: false, description: before }],
};
check("origem não leva contato nem nome", !/Maria|maria@|99999/.test(resumeSourceText(profile)));
check("trechos: resumo, experiência e projeto", passages(profile).map((p) => p.id).join() === "summary,experience:0,project:0");
check("trecho com o nome não vai para a IA", sendablePassages(profile).map((p) => p.id).join() === "experience:0,project:0");

const list = sendablePassages(profile);
const request = buildOptimizeRequest(list, { title: "Dev", description: "x".repeat(40_000) }, "Maria Souza");
check("pedido: só id, rótulo, trecho e origem de cada trecho", request.passages.every((p) => Object.keys(p).sort().join() === "before,id,label,source"));
check("pedido respeita os limites do serviço", request.job.description.length === 30_000 && buildOptimizeRequest([{ ...list[0], before: "y".repeat(9000) }], null, "").passages[0].before.length === 6000);
check("pedido sem vaga não leva o campo job", !("job" in buildOptimizeRequest(list, null, "Maria")));
check("o texto enviado não leva o nome", !JSON.stringify(request.passages).includes("Maria"));

check("esquema aceita o formato certo", parseRewrites({ rewrites: [{ id: "a", text: "b" }] })?.length === 1);
for (const bad of [null, {}, { rewrites: "x" }, { rewrites: [{ id: 1, text: "b" }] }, { rewrites: [{ id: "a" }] }, "texto"]) {
  check(`esquema recusa ${JSON.stringify(bad)}`, parseRewrites(bad) === null);
}

const good = { suggestions: [{ id: "experience:0", label: "qualquer", before: "outro", after: "Criei telas em React." }], discarded: [{ id: "project:0", reasons: ["habilidade Docker"] }] };
const review = readOptimizeReview(good, list);
check("resposta do serviço vira sugestão com o rótulo e o trecho originais do Next", review?.suggestions[0].label === list[0].label && review.suggestions[0].before === list[0].before && review.discarded[0].label === list[1].label, JSON.stringify(review));
for (const [name, bad] of [["nulo", null], ["sem listas", {}], ["id que não existe", { ...good, suggestions: [{ id: "x", after: "a" }] }], ["texto vazio", { ...good, suggestions: [{ id: "experience:0", after: " " }] }], ["motivos inválidos", { ...good, discarded: [{ id: "project:0", reasons: [1] }] }]]) {
  check(`resposta do serviço recusada: ${name}`, readOptimizeReview(bad, list) === null);
}

const applied = applyRewrites(profile, [{ id: "experience:0", text: "novo" }]);
check("aplica sem mudar o original", applied.experience[0].description === "novo" && profile.experience[0].description === before);

const diff = diffWords("Fiz telas em React", "Criei telas em React");
check("destaca o que saiu e o que entrou", diff.some((p) => p.type === "removed" && p.text === "Fiz") && diff.some((p) => p.type === "added" && p.text === "Criei"), JSON.stringify(diff));
check("remonta os dois lados", diff.filter((p) => p.type !== "added").map((p) => p.text).join("") === "Fiz telas em React" && diff.filter((p) => p.type !== "removed").map((p) => p.text).join("") === "Criei telas em React");

console.log(`${ok} de ${total} passaram`);
process.exitCode = ok === total ? 0 : 1;
