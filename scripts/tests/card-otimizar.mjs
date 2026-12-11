// Fase 3.1, otimizar currículo: ambiente isolado. Rode sem e com FAKE_AI=1.
import { call, check, signup, sql, summary, waitServer, SQLI, XSS } from "./helpers.mjs";
import { consent, FAKE, fakeGemini, seedJob, userWithResume } from "./fase31.mjs";

await waitServer();
const fake = FAKE ? await fakeGemini() : null;
const jobId = seedJob();
const A = await userWithResume("otim-a");
const B = await signup("otim-b");
const base = `/api/resumes/${A.resumeId}/optimize`;
const versions = () => Number(sql(`SELECT COUNT(*) FROM portal_resumes WHERE user_id=${A.id}`));
const GOOD = "Criei telas em React e consultas em Python.";
const BAD = "Telas em React e Docker.";

if (!FAKE) {
  check("sem login: sugerir -> 401", (await call(null, "POST", base, {})).status === 401);
  check("sem login: salvar -> 401", (await call(null, "POST", `${base}/save`, {})).status === 401);
  check("outra conta: sugerir -> 404", (await call(B.cookie, "POST", base, {})).status === 404);
  check("outra conta: salvar -> 404", (await call(B.cookie, "POST", `${base}/save`, { confirm: true, revision: 1 })).status === 404);
  for (const bad of ["abc", "999999999", encodeURIComponent(SQLI)]) {
    check(`id hostil ${bad.slice(0, 10)} -> 404`, (await call(A.cookie, "POST", `/api/resumes/${bad}/optimize`, {})).status === 404);
  }
  const C = await userWithResume("otim-c", { confirmed: false });
  check("sem currículo confirmado -> 409", (await call(C.cookie, "POST", `/api/resumes/${C.resumeId}/optimize`, {})).status === 409);

  let r = await call(A.cookie, "POST", base, {});
  check("sem chave: modo por regras com aviso", r.status === 200 && r.data.mode === "rules" && /não está ativada/.test(r.data.notice), r.status);
  check("sem chave: nenhuma reescrita, pontos a melhorar presentes", r.data.suggestions.length === 0 && Array.isArray(r.data.gaps) && r.data.gaps.length > 0);
  r = await call(A.cookie, "POST", base, { jobId });
  check("com vaga: sugere pôr Python na lista", r.data.rules.some((x) => x.id === "add:Python"), r.status);
  check("com vaga: nunca sugere Docker", !JSON.stringify(r.data.rules).includes("Docker"));
  for (const bad of [XSS, SQLI, "mysql-999999", 5, ["x"]]) {
    check(`vaga hostil ${JSON.stringify(bad).slice(0, 12)} -> 404`, (await call(A.cookie, "POST", base, { jobId: bad })).status === 404);
  }
  check("JSON quebrado -> 400", (await call(A.cookie, "POST", base, "{")).status === 400);
  check("corpo grande -> 413", (await call(A.cookie, "POST", base, { jobId: "a".repeat(9000) })).status === 413);

  const save = (body) => call(A.cookie, "POST", `${base}/save`, { confirm: true, revision: 1, jobId, ...body });
  check("sem confirmar -> 422", (await call(A.cookie, "POST", `${base}/save`, { revision: 1, rules: ["add:Python"], jobId })).status === 422);
  check("revisão antiga -> 409", (await save({ revision: 0, rules: ["add:Python"] })).status === 409);
  // Sem o serviço de IA ninguém confere o texto reescrito: nada passa (falha fechada).
  r = await save({ rewrites: [{ id: "experience:0", text: GOOD }] });
  check("reescrita sem o serviço de IA -> 503", r.status === 503, r.status);
  check("trecho desconhecido -> 422", (await save({ rewrites: [{ id: "experience:7", text: GOOD }] })).status === 422);
  check("lista inválida -> 422", (await save({ rules: "add:Python" })).status === 422);
  check("nada escolhido -> 422", (await save({})).status === 422);
  check("até aqui nada foi gravado", versions() === 1);

  r = await save({ rules: ["add:Python"] });
  check("salvar -> 201", r.status === 201 && Number(r.data.id) > 0, r.status);
  const optimized = Number(r.data.id);
  const row = sql(`SELECT status, confirmed_at IS NOT NULL, JSON_VALUE(confirmed_json,'$.experience[0].description') FROM portal_resumes WHERE id=${optimized}`).split("\t");
  check("versão nova já nasce confirmada", row[0] === "completed" && row[1] === "1" && row[2] === "Fiz telas em React e consultas em Python.", row.join("|"));
  check("versão anterior intacta", sql(`SELECT JSON_VALUE(confirmed_json,'$.experience[0].description') FROM portal_resumes WHERE id=${A.resumeId}`) === "Fiz telas em React e consultas em Python.");
  r = await call(A.cookie, "GET", "/api/compare");
  check("a página de comparar usa a versão nova", r.data.resume?.skills.includes("Python"), JSON.stringify(r.data.resume?.skills));
  r = await call(A.cookie, "GET", "/api/resumes");
  check("só a nova é marcada como otimizada", r.data.resumes.length === 2 && r.data.resumes[0].optimized === true && r.data.resumes[1].optimized === false);
  r = await call(A.cookie, "POST", `/api/resumes/${A.resumeId}/restore`);
  check("restaurar a anterior", r.status === 201 || r.status === 200, r.status);
  r = await call(A.cookie, "GET", "/api/compare");
  check("depois de restaurar, comparar volta ao original", !r.data.resume?.skills.includes("Python"));
  await call(A.cookie, "POST", `/api/resumes/${optimized}/restore`);
  r = await call(A.cookie, "GET", "/api/resumes");
  check("cópia da otimizada continua marcada", r.data.resumes[0].optimized === true && r.data.resumes[1].optimized === false);
} else {
  const sent = () => fake.calls.length;
  let before = sent();
  fake.set(() => ({ rewrites: [{ id: "experience:0", text: GOOD }] }));
  let r = await call(A.cookie, "POST", base, { jobId });
  check("sem consentimento: regras, e nada sai para a IA", r.data.mode === "rules" && /consentimento/.test(r.data.notice) && sent() === before, r.data.notice);
  check("consentimento ligado", (await consent(A)).status < 300);

  fake.set(() => ({ rewrites: [{ id: "experience:0", text: GOOD }, { id: "project:0", text: BAD }, { id: "summary", text: "Sênior com 10 anos na Google." }] }));
  before = sent();
  r = await call(A.cookie, "POST", base, { jobId });
  check("com IA: só a reescrita honesta aparece", r.data.mode === "ai" && r.data.suggestions.length === 1 && r.data.suggestions[0].after === GOOD, JSON.stringify(r.data));
  check("fatos inventados bloqueados e avisados", r.data.discarded.length === 2 && !JSON.stringify(r.data.suggestions).match(/Docker|Google|10 anos/));
  const prompt = fake.calls[before] || "";
  check("o pedido chegou ao Gemini falso", sent() === before + 1);
  check("nome, e-mail e telefone não são enviados", !/Maria|maria@|99999/.test(prompt));
  // Só o texto com os dados: a instrução fixa também cita os delimitadores.
  const data = JSON.parse(prompt || "{}").contents?.[0]?.parts?.[0]?.text || "";
  check("vaga hostil não fecha o delimitador", data.split("</vaga>").length === 2 && data.trimEnd().endsWith("</vaga>"));
  check("pedido manda só reformular", /Não acrescente realizações/.test(prompt));
  check("sugerir não grava nada", versions() === 1);

  fake.set(() => "isto não é JSON");
  before = sent();
  r = await call(A.cookie, "POST", base, {});
  check("resposta fora do formato: uma nova tentativa e depois regras", r.data.mode === "rules" && /não respondeu/.test(r.data.notice) && sent() === before + 2, sent() - before);
  let failures = 0;
  fake.set(() => (failures++ === 0 ? 500 : { rewrites: [{ id: "experience:0", text: GOOD }] }));
  r = await call(A.cookie, "POST", base, {});
  check("erro na primeira, certo na segunda", r.data.mode === "ai" && r.data.suggestions.length === 1, r.data.mode);

  const D = await userWithResume("otim-d");
  await consent(D);
  fake.set(() => ({ rewrites: [] }));
  let ai = 0;
  for (let i = 0; i < 10; i++) if ((await call(D.cookie, "POST", `/api/resumes/${D.resumeId}/optimize`, {})).data.mode === "ai") ai++;
  before = sent();
  r = await call(D.cookie, "POST", `/api/resumes/${D.resumeId}/optimize`, {});
  check("10 usos da IA no dia", ai === 10, ai);
  check("o 11º fica só nas regras, sem chamar a IA", r.data.mode === "rules" && /10 vezes/.test(r.data.notice) && sent() === before, r.data.notice);

  // Ao salvar, o serviço Python confere de novo o texto (o navegador pode ter sido alterado).
  const save = (body) => call(A.cookie, "POST", `${base}/save`, { confirm: true, revision: 1, jobId, ...body });
  r = await save({ rewrites: [{ id: "experience:0", text: BAD }] });
  check("salvar texto inventado -> 422", r.status === 422 && /Docker/.test(r.data.message), r.status);
  check("salvar texto 30% maior -> 422", (await save({ rewrites: [{ id: "project:0", text: "Site de vagas feito em React, com muito cuidado e muita atenção." }] })).status === 422);
  check("nada gravado depois das recusas", versions() === 1);
  r = await save({ rewrites: [{ id: "experience:0", text: GOOD }] });
  check("salvar reescrita honesta -> 201", r.status === 201 && Number(r.data.id) > 0, r.status);
  const saved = sql(`SELECT JSON_VALUE(confirmed_json,'$.experience[0].description') FROM portal_resumes WHERE id=${Number(r.data.id)}`);
  check("versão gravada tem o texto conferido", saved === GOOD, saved);
  fake.close();
}
summary();
