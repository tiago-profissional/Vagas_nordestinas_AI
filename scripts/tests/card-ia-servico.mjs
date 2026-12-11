// Next.js x serviço de IA (Python): contrato, plano B e porta fechada. Ambiente isolado.
//   Serviço no ar:       FAKE_AI=1 node scripts/tests/card-ia-servico.mjs
//   Serviço fora do ar:  AI_DOWN=1 node scripts/tests/card-ia-servico.mjs   (pare o serviço de IA antes)
import { call, check, signup, sql, summary, waitServer } from "./helpers.mjs";
import { makeDocx, SAMPLE_CV, formWith, waitResume } from "./docx.mjs";
import { consent, FAKE, fakeGemini, seedJob, userWithResume } from "./fase31.mjs";

const DOWN = process.env.AI_DOWN === "1";
if (!FAKE && !DOWN) {
  console.log("Rode com FAKE_AI=1 (serviço no ar) ou AI_DOWN=1 (serviço parado). Nada foi testado.");
  process.exit(0);
}
const SERVICE = process.env.AI_SERVICE_TEST_URL || "http://127.0.0.1:8155";
await waitServer();
const fake = FAKE && !DOWN ? await fakeGemini() : null;
const jobId = seedJob();
const A = await userWithResume("iasv-a");
const B = await signup("iasv-b");
await consent(A);
const base = `/api/resumes/${A.resumeId}`;
let r;

if (!DOWN) {
  // Porta do serviço: só abre com o token interno.
  const post = (path, headers = {}) => fetch(`${SERVICE}${path}`, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify({ profile: {}, jobs: [{ id: "1" }] }) });
  check("serviço: saúde é aberta", (await fetch(`${SERVICE}/health`)).status === 200);
  check("serviço sem token -> 401", (await post("/ai/match/rank")).status === 401);
  check("serviço com token errado -> 401", (await post("/ai/match/rank", { "X-Internal-Token": "errado" })).status === 401);
  check("serviço com token certo -> 200", (await post("/ai/match/rank", { "X-Internal-Token": "token-de-teste-ia" })).status === 200);
  check("serviço não publica /docs nem /openapi.json", (await fetch(`${SERVICE}/docs`)).status === 404 && (await fetch(`${SERVICE}/openapi.json`)).status === 404);
  check("o navegador não alcança o serviço pelo Next.js", (await call(A.cookie, "POST", "/ai/match/rank", {})).status === 404);

  r = await call(A.cookie, "GET", "/api/compare?q=T31");
  check("comparar: nota vem do serviço (engine python)", r.status === 200 && r.data.engine === "python" && r.data.jobs.length > 0, `${r.status} ${r.data?.engine}`);
  check("comparar: nota entre 0 e 100 e termos achados", r.data.jobs[0].score >= 0 && r.data.jobs[0].score <= 100 && r.data.jobs[0].matched.includes("React"), JSON.stringify(r.data.jobs[0]));
  r = await call(A.cookie, "GET", `/api/compare/${jobId}`);
  check("explicar: serviço, com os dois componentes da nota", r.status === 200 && r.data.engine === "python" && typeof r.data.components?.semantic === "number" && typeof r.data.components?.skills === "number", JSON.stringify(r.data.components));
  check("explicar: trecho real do currículo e da vaga", r.data.matched_skills.some((e) => e.skill === "React" && /React/.test(e.resume_excerpt) && /React/.test(e.job_excerpt)));
  check("explicar: aviso de que não é chance de contratação", /chance de contratação/.test(r.data.disclaimer));
  check("comparar: outra conta sem currículo confirmado não recebe nota", (await call(B.cookie, "GET", "/api/compare?q=T31")).data.resume === null);

  // O currículo vai ao serviço sem contato: confere o que o Gemini falso recebeu.
  fake.set(() => ({ rewrites: [{ id: "summary", text: "Desenvolvedora de telas em React." }] }));
  await call(A.cookie, "POST", `${base}/optimize`, {});
  const sent = fake.calls.join("\n");
  check("o que chega ao modelo não tem e-mail, telefone nem o nome", sent.length > 0 && !/maria@example\.com|85999998888|Maria da Silva/.test(sent));
  fake.close();
} else {
  r = await call(null, "POST", "/api/support/help/ask", { question: "esqueci minha senha" });
  check("ajuda: serviço fora do ar -> modo por regras, 200", r.status === 200 && r.data.mode === "rules" && r.data.answered === true, `${r.status} ${r.data?.mode}`);

  r = await call(A.cookie, "GET", "/api/compare?q=T31");
  check("comparar: serviço fora do ar -> regras (engine rules)", r.status === 200 && r.data.engine === "rules" && r.data.jobs.length > 0, `${r.status} ${r.data?.engine}`);
  r = await call(A.cookie, "GET", `/api/compare/${jobId}`);
  check("explicar: serviço fora do ar -> regras", r.status === 200 && r.data.engine === "rules" && r.data.matched_skills.length > 0, `${r.status} ${r.data?.engine}`);

  r = await call(A.cookie, "POST", `${base}/optimize`, {});
  check("otimizar: serviço fora do ar -> modo por regras com aviso", r.status === 200 && r.data.mode === "rules" && /não respondeu/.test(r.data.notice), `${r.status} ${r.data?.mode} ${r.data?.notice}`);
  r = await call(A.cookie, "POST", `${base}/cover-letter/${jobId}`, { language: "pt" });
  check("carta: serviço fora do ar -> modelo montado com os dados", r.status === 200 && r.data.mode === "template" && /Maria da Silva/.test(r.data.letter), `${r.status} ${r.data?.mode}`);

  const versionsBefore = Number(sql(`SELECT COUNT(*) FROM portal_resumes WHERE user_id=${A.id}`));
  r = await call(A.cookie, "POST", `${base}/optimize/save`, { confirm: true, revision: 1, rewrites: [{ id: "summary", text: "Desenvolvedora de telas em React." }] });
  check("salvar reescrita sem poder conferir -> 503 (nada passa sem conferência)", r.status === 503, r.status);
  check("e nada foi gravado", Number(sql(`SELECT COUNT(*) FROM portal_resumes WHERE user_id=${A.id}`)) === versionsBefore);

  const up = await call(A.cookie, "POST", "/api/resumes", formWith(await makeDocx(SAMPLE_CV), "cv2.docx"));
  const status = await waitResume(call, A.cookie, Number(up.data.resume.id));
  check("ler currículo DOCX: serviço fora do ar -> leitura por regras, sem falhar", up.status < 300 && status?.status === "completed", JSON.stringify(status)?.slice(0, 80));
}

summary();
