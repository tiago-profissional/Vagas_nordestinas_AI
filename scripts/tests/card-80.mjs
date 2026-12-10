// Card #80: comparar currículo com vaga e versões (antes/depois).
import { call, check, summary, signup, sql, waitServer, SQLI } from "./helpers.mjs";
import { makeDocx, SAMPLE_CV, formWith, waitResume } from "./docx.mjs";

await waitServer();
sql("DELETE FROM jobs WHERE source = 'T80'");
sql("INSERT INTO jobs (source,source_url,title,company,description) VALUES ('T80','https://exemplo.test/vaga-80','Dev React Z80','Z80','Requisitos: React, SQL, Docker')");
const jobId = sql("SELECT id FROM jobs WHERE source = 'T80'");
const a = await signup("cmp-a");
const b = await signup("cmp-b");
const send = async (cookie, text) => {
  const up = await call(cookie, "POST", "/api/resumes", formWith(await makeDocx(text), "cv.docx"));
  await waitResume(call, cookie, up.data.resume.id);
  return up.data.resume.id;
};
const text = SAMPLE_CV.replace("React, SQL, Git", "Git").replace("usado por 200 pessoas", "e consultas SQL");
const id = await send(a.cookie, text);
const path = `/api/resumes/${id}/compare/mysql-${jobId}`;
let r = await call(a.cookie, "POST", path, {});
check("requisitos atendidos e ausentes", r.status === 200 && r.data.present.map((x) => x.term).includes("SQL") && r.data.absent.map((x) => x.term).includes("Docker"), r.status);
check("sem aceitar nada, nenhuma mudança", r.data.preview.changes.length === 0);
check("não sugere o que não existe", !JSON.stringify(r.data.suggestions).includes("Docker"));
const ids = r.data.suggestions.map((s) => s.id);
r = await call(a.cookie, "POST", path, { accept: ids });
check("antes/depois só nas habilidades", r.data.preview.changes.map((c) => c.field).join() === "skills");
check("comparar não grava nada", sql(`SELECT confirmed_revision FROM portal_resumes WHERE id = ${Number(id)}`) === "0");

check("sem login: 401", (await call(null, "POST", path, {})).status === 401);
check("outra conta: 404", (await call(b.cookie, "POST", path, {})).status === 404);
for (const bad of ["999999999", "abc", encodeURIComponent(SQLI), "employer-1"]) {
  check(`vaga inválida (${bad.slice(0, 12)}) dá 404`, (await call(a.cookie, "POST", `/api/resumes/${id}/compare/${bad}`, {})).status === 404);
}
check("JSON quebrado: 400", (await call(a.cookie, "POST", path, "{")).status === 400);
check("accept inválido: 422", (await call(a.cookie, "POST", path, { accept: "x" })).status === 422);
check("corpo grande: 413", (await call(a.cookie, "POST", path, { accept: ["a".repeat(20000)] })).status === 413);

const second = await send(a.cookie, text.replace("Git", "Git, Docker"));
r = await call(a.cookie, "GET", `/api/resumes/${second}/diff?with=${id}`);
check("antes/depois entre versões", r.status === 200 && r.data.before.version === 1 && r.data.after.version === 2 && r.data.changes.some((c) => c.field === "skills"));
const other = await send(b.cookie, text);
check("não compara com versão de outra conta", (await call(a.cookie, "GET", `/api/resumes/${id}/diff?with=${other}`)).status === 404);
check("outra conta não vê a diferença", (await call(b.cookie, "GET", `/api/resumes/${id}/diff?with=${second}`)).status === 404);
check("diff sem parâmetro: 404", (await call(a.cookie, "GET", `/api/resumes/${id}/diff`)).status === 404);
let last = 0;
for (let i = 0; i < 61; i++) last = (await call(a.cookie, "POST", path, {})).status;
check("limite de comparações (429)", last === 429, last);
check("tela abre", (await call(null, "GET", "/dashboard/compare-resume", undefined, { Accept: "text/html" })).status === 200);
sql("DELETE FROM jobs WHERE source = 'T80'");
summary();
