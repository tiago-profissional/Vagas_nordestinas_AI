// Card #59: revisar e confirmar o perfil lido do currículo.
import { call, check, summary, signup, sql, waitServer, XSS, SQLI } from "./helpers.mjs";
import { makeDocx, SAMPLE_CV, formWith, waitResume } from "./docx.mjs";

await waitServer();
const a = await signup("rev-a");
const b = await signup("rev-b");
const up = await call(a.cookie, "POST", "/api/resumes", formWith(await makeDocx(SAMPLE_CV), "cv.docx"));
const id = up.data.resume.id;
await waitResume(call, a.cookie, id);
const path = `/api/resumes/${id}/profile`;
let r = await call(a.cookie, "GET", path);
const original = r.data.profile;
check("começa sem confirmação", r.data.confirmed === null && r.data.revision === 0 && r.data.resume.confirmedAt === null);
const body = (extra = {}) => ({ profile: { ...original, name: "Maria S. Silva" }, confirm: true, revision: 0, ...extra });

check("sem login: 401", (await call(null, "PATCH", path, body())).status === 401);
check("outra conta: 404", (await call(b.cookie, "PATCH", path, body())).status === 404);
check("sem confirmar nada é salvo", (await call(a.cookie, "PATCH", path, body({ confirm: false }))).status === 422);
check("JSON quebrado: 400", (await call(a.cookie, "PATCH", path, "{")).status === 400);
check("campo com tipo errado: 422", (await call(a.cookie, "PATCH", path, body({ profile: { name: 9 } }))).status === 422);
check("corpo gigante: 413", (await call(a.cookie, "PATCH", path, body({ profile: { name: "a".repeat(200_000) } }))).status === 413);
check("banco ainda sem confirmação", sql(`SELECT confirmed_revision FROM portal_resumes WHERE id = ${Number(id)}`) === "0");

r = await call(a.cookie, "PATCH", path, body({ profile: { ...original, name: "Maria S. Silva", summary: XSS, skills: [SQLI.slice(0, 50)] } }));
check("confirma e grava data e revisão", r.status === 200 && r.data.revision === 1 && Boolean(r.data.resume.confirmedAt), r.status);
check("texto malicioso guardado como texto", r.data.confirmed.summary === XSS && sql("SELECT COUNT(*) FROM users") !== "0");
check("o extraído original não muda", r.data.profile.name === original.name && r.data.profile.skills.join() === original.skills.join());
check("revisão antiga é recusada (409)", (await call(a.cookie, "PATCH", path, body())).status === 409);
r = await call(a.cookie, "PATCH", path, body({ revision: 1 }));
check("confirmar de novo sobe a revisão", r.status === 200 && r.data.revision === 2);
check("continua depois de reabrir", (await call(a.cookie, "GET", path)).data.confirmed.name === "Maria S. Silva");
const failed = await call(a.cookie, "POST", "/api/resumes", formWith(await makeDocx(""), "v.docx"));
await waitResume(call, a.cookie, failed.data.resume.id);
check("currículo com falha não pode ser confirmado", (await call(a.cookie, "PATCH", `/api/resumes/${failed.data.resume.id}/profile`, body())).status === 409);

let last = 0;
for (let i = 0; i < 31; i++) last = (await call(a.cookie, "PATCH", path, body({ confirm: false }))).status;
check("limite de gravações (429)", last === 429, last);
check("tela de revisão abre", (await call(null, "GET", "/dashboard/review", undefined, { Accept: "text/html" })).status === 200);
summary();
