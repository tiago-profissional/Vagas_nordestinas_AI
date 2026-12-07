// Fase 3.1, carta de apresentação: ambiente isolado. Rode sem e com FAKE_AI=1.
import { call, check, signup, sql, summary, waitServer, SQLI, XSS } from "./helpers.mjs";
import { consent, FAKE, fakeGemini, seedJob, userWithResume } from "./fase31.mjs";

await waitServer();
const fake = FAKE ? await fakeGemini() : null;
const jobId = seedJob();
const A = await userWithResume("carta-a");
const B = await signup("carta-b");
const path = `/api/resumes/${A.resumeId}/cover-letter/${jobId}`;
const write = (body = { language: "pt" }, user = A, url = path) => call(user.cookie, "POST", url, body);

if (!FAKE) {
  check("sem login -> 401", (await call(null, "POST", path, {})).status === 401);
  check("currículo de outra pessoa -> 404", (await write({}, B)).status === 404);
  const C = await userWithResume("carta-c", { confirmed: false });
  check("sem currículo confirmado -> 409", (await write({}, C, `/api/resumes/${C.resumeId}/cover-letter/${jobId}`)).status === 409);

  let r = await write();
  check("sem chave: modelo com aviso", r.status === 200 && r.data.mode === "template" && /não está ativada/.test(r.data.notice), r.status);
  check("modelo usa vaga e currículo, com o nome", /Acme Dados/.test(r.data.letter) && /Empresa Alfa/.test(r.data.letter) && /Maria da Silva/.test(r.data.letter));
  check("modelo não atribui Docker nem 10 anos", !/Docker|10 anos/.test(r.data.letter));
  r = await write({ language: "en" });
  check("em inglês", r.status === 200 && r.data.letter.startsWith("Dear hiring team,"), r.status);
  for (const bad of ["es", XSS, SQLI, 5, {}]) {
    check(`idioma hostil ${JSON.stringify(bad).slice(0, 12)} -> 422`, (await write({ language: bad })).status === 422);
  }
  for (const bad of ["mysql-999999", "abc", encodeURIComponent(SQLI)]) {
    check(`vaga hostil ${bad.slice(0, 12)} -> 404`, (await write({}, A, `/api/resumes/${A.resumeId}/cover-letter/${bad}`)).status === 404);
  }
  check("currículo hostil -> 404", (await write({}, A, `/api/resumes/${encodeURIComponent(SQLI)}/cover-letter/${jobId}`)).status === 404);
  check("JSON quebrado -> 400", (await write("{")).status === 400);
  check("corpo grande -> 413", (await write({ language: "a".repeat(9000) })).status === 413);
  check("nada é gravado", sql(`SELECT COUNT(*) FROM portal_resumes WHERE user_id=${A.id}`) === "1");
} else {
  let before = fake.calls.length;
  let r = await write();
  check("sem consentimento: modelo, e nada sai para a IA", r.data.mode === "template" && /consentimento/.test(r.data.notice) && fake.calls.length === before, r.data.notice);
  await consent(A);

  fake.set(() => ({ paragraphs: [
    "Sou [[NOME]] e me candidato à vaga de Dev React T31 na Acme Dados.",
    "Fiz telas em React na Empresa Alfa. Tenho 10 anos de experiência com Docker. Trabalhei na Google.",
  ] }));
  before = fake.calls.length;
  r = await write();
  check("com IA: carta aproveitada", r.data.mode === "ai" && /Fiz telas em React na Empresa Alfa/.test(r.data.letter), JSON.stringify(r.data));
  check("fatos inventados fora da carta e avisados", !/Docker|10 anos|Google/.test(r.data.letter) && r.data.removed.length === 2, JSON.stringify(r.data.removed));
  check("nome preenchido no servidor", r.data.letter.includes("Maria da Silva") && !r.data.letter.includes("[["));
  const sent = fake.calls[before] || "";
  const data = JSON.parse(sent || "{}").contents?.[0]?.parts?.[0]?.text || "";
  check("nome, e-mail e telefone não são enviados", data.length > 0 && !/Maria|maria@|99999/.test(sent));
  check("vaga hostil não fecha o delimitador", data.split("</vaga>").length === 2 && data.trimEnd().endsWith("</vaga>"));
  await write({ language: "en" });
  check("idioma vai no pedido", (fake.calls.at(-1) || "").includes("inglês"));

  fake.set(() => ({ paragraphs: ["Tenho 10 anos de Docker na Google."] }));
  r = await write();
  check("tudo inventado: cai no modelo e avisa", r.data.mode === "template" && /não passou/.test(r.data.notice) && !/Google/.test(r.data.letter), r.data.notice);
  fake.set(() => 500);
  before = fake.calls.length;
  r = await write();
  check("IA fora do ar: uma nova tentativa e modelo", r.data.mode === "template" && /não respondeu/.test(r.data.notice) && fake.calls.length === before + 2, fake.calls.length - before);

  const D = await userWithResume("carta-d");
  await consent(D);
  fake.set(() => ({ paragraphs: ["Fiz telas em React."] }));
  let ai = 0;
  for (let i = 0; i < 10; i++) if ((await write({}, D, `/api/resumes/${D.resumeId}/cover-letter/${jobId}`)).data.mode === "ai") ai++;
  before = fake.calls.length;
  r = await write({}, D, `/api/resumes/${D.resumeId}/cover-letter/${jobId}`);
  check("10 cartas com IA no dia", ai === 10, ai);
  check("a 11ª usa só o modelo, sem chamar a IA", r.data.mode === "template" && /10 vezes/.test(r.data.notice) && fake.calls.length === before, r.data.notice);
  fake.close();
}
summary();
