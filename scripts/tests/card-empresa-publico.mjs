// Empresa e membros (etapa 5): empresa Inativa tira as vagas dela de TODOS os caminhos públicos. Banco TEMPORÁRIO.
import { call, check, signup, sql, summary, waitServer } from "./helpers.mjs";

await waitServer();
const rec = async (tag) => { const u = await signup(tag); sql(`UPDATE users SET role='recruiter' WHERE id=${Number(u.id)}`); return u; };
const ownerA = await rec("ep-a-dono"), memA = await rec("ep-a-membro"), ownerB = await rec("ep-b-dono"), free = await rec("ep-livre");
const cand = await signup("ep-candidato");

await call(ownerA.cookie, "POST", "/api/company", { name: "Zpub Empresa A" });
await call(ownerB.cookie, "POST", "/api/company", { name: "Zpub Empresa B" });
await call(ownerA.cookie, "POST", "/api/company/members", { email: memA.email });
const A = Number(sql(`SELECT company_id FROM company_members WHERE user_id=${ownerA.id}`));
const B = Number(sql(`SELECT company_id FROM company_members WHERE user_id=${ownerB.id}`));

const mk = async (u, title) => {
  const r = await call(u.cookie, "POST", "/api/my-jobs", { title, company: "Zpub Nome Digitado", city: "Natal", state: "RN", work_mode: "remote", employment_type: "full_time", description: "Precisamos de React, Python e SQL.", url: "" });
  return Number(String(r.data.job.id).replace("employer-", ""));
};
const j1 = await mk(memA, "Zpub vaga da A ativa");
const j2 = await mk(ownerA, "Zpub vaga da A pausada");
await call(ownerA.cookie, "POST", `/api/my-jobs/employer-${j2}/status`, { action: "pause" });
const j3 = await mk(free, "Zpub vaga avulsa");
const j4 = await mk(ownerB, "Zpub vaga da B");

const profile = JSON.stringify({ name: "Teste", email: "", phone: "", location: "Recife", summary: "", totalExperience: "2 anos", skills: ["React", "Python", "SQL"], languages: [], experience: [], education: [], projects: [] });
sql(`INSERT INTO portal_resumes (user_id, version, original_name, stored_name, file_kind, status, profile_json, confirmed_json, confirmed_at, confirmed_revision)
     VALUES (${cand.id}, 1, 'a.docx', 'x', 'docx', 'completed', '${profile}', '${profile}', NOW(), 1)`);
const resumeId = sql(`SELECT id FROM portal_resumes WHERE user_id = ${cand.id}`);

const get = (q) => call(null, "GET", `/portal/api/database-jobs?${q}`);
const meta = (html, key) => html.match(new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)"`))?.[1] || "";
async function visibility(id) {
  const out = {};
  let r = await get("search=Zpub"); out.lista = (r.data.jobs || []).some((j) => j.id === `recruiter-${id}`); out.contagem = r.data.totalCount === (r.data.jobs || []).length;
  for (const q of ["sort=relevance", "state=RN", "mode=remote", "sort=salary", "source=Recrutador"]) {
    r = await get(`search=Zpub&${q}`);
    out[`filtro ${q}`] = r.status === 200 && (r.data.jobs || []).some((j) => j.id === `recruiter-${id}`);
  }
  r = await get(`id=recruiter-${id}`); out.detalhe = r.status === 200 && (r.data.jobs || []).length === 1;
  r = await call(null, "GET", `/portal/jobs/recruiter-${id}`, undefined, { Accept: "text/html", "User-Agent": "facebookexternalhit/1.1" }); out.compartilhado = meta(r.text, "og:title").startsWith("Zpub");
  r = await call(cand.cookie, "GET", "/api/compare?q=Zpub"); out.recomendacao = (r.data.jobs || []).some((j) => j.job.id === `recruiter-${id}`);
  r = await call(cand.cookie, "GET", `/api/compare/recruiter-${id}`); out.evidencias = r.status === 200;
  r = await call(cand.cookie, "POST", `/api/resumes/${resumeId}/compare/recruiter-${id}`, {}); out.comparacao = r.status === 200;
  return out;
}
const flags = (v) => Object.entries(v).filter(([k]) => k !== "contagem");
const all = (v) => flags(v).every(([, x]) => x === true);
const none = (v) => flags(v).every(([, x]) => x === false);
const show = (v) => flags(v).filter(([, x]) => x).map(([k]) => k).join(",") || "nenhum";

// ---- Empresa ativa: tudo como antes
let v1 = await visibility(j1), v2 = await visibility(j2), v3 = await visibility(j3), v4 = await visibility(j4);
check("empresa Ativa: a vaga ativa aparece em todos os caminhos", all(v1), JSON.stringify(v1));
check("empresa Ativa: a vaga pausada continua escondida", none(v2), show(v2));
check("vaga avulsa aparece", all(v3), JSON.stringify(v3));
check("vaga de outra empresa aparece", all(v4), JSON.stringify(v4));
check("a contagem bate com a lista", v1.contagem === true);

// ---- Inativar a empresa A
const snap = (id) => ({ job_id: `recruiter-${id}`, job_source: "recruiter", job_title: "Zpub vaga da A ativa", company: "x", location: "Natal", apply_url: "" });
await call(cand.cookie, "POST", "/api/saved-jobs", snap(j1)); await call(cand.cookie, "POST", "/api/applications", snap(j1));
await call(cand.cookie, "POST", "/api/saved-jobs", { ...snap(j3), job_id: `recruiter-${j3}`, job_title: "Zpub vaga avulsa" });
let r = await call(memA.cookie, "POST", "/api/company/status", { action: "deactivate" });
check("membro não inativa a empresa -> 403 e as vagas seguem públicas", r.status === 403 && all(await visibility(j1)));
r = await call(ownerA.cookie, "POST", "/api/company/status", { action: "deactivate" });
check("dono inativa a empresa -> 200", r.status === 200 && r.data.company.status === "Inativa", r.status);
v1 = await visibility(j1);
check("empresa Inativa: a vaga some da lista, filtros, detalhe, link compartilhado, evidências, comparação e recomendações", none(v1), show(v1));
check("empresa Inativa: a contagem continua batendo com a lista", v1.contagem === true);
check("empresa Inativa: o status da vaga NÃO foi alterado (continua Ativa)", sql(`SELECT status FROM employer_jobs WHERE id=${j1}`) === "Ativa");
check("empresa Inativa: a vaga pausada segue escondida", none(await visibility(j2)));
check("empresa Inativa: vaga avulsa e vaga de outra empresa não são afetadas", all(await visibility(j3)) && all(await visibility(j4)));
check("empresa Inativa: o dono e os membros continuam vendo e gerenciando a vaga", ((await call(memA.cookie, "GET", "/api/my-jobs")).data.jobs || []).some((j) => j.id === `employer-${j1}` && j.status === "Ativa") && (await call(ownerA.cookie, "PUT", `/api/my-jobs/employer-${j1}`, { title: "Zpub vaga da A ativa" })).status === 200);
const jNew = await mk(memA, "Zpub vaga criada com a empresa inativa");
check("vaga nova de empresa Inativa nasce escondida", none(await visibility(jNew)));
const saved = (await call(cand.cookie, "GET", "/api/saved-jobs")).data.saved_jobs, apps = (await call(cand.cookie, "GET", "/api/applications")).data.applications;
check("quem salvou ou se candidatou vê 'Vaga encerrada' enquanto a empresa está inativa", saved.find((s) => s.job_id === `recruiter-${j1}`)?.job_closed === true && apps[0]?.job_closed === true);
check("...e a vaga avulsa salva não é marcada", saved.find((s) => s.job_id === `recruiter-${j3}`)?.job_closed === false);
r = await get("search=Zpub&source=Recrutador");
check("a fonte Recrutador continua com as vagas das outras (não zera)", r.status === 200 && (r.data.jobs || []).length === 2 && !(r.data.jobs || []).some((j) => j.id === `recruiter-${j1}`), (r.data.jobs || []).map((j) => j.id).join(","));

// ---- Reativar
r = await call(ownerA.cookie, "POST", "/api/company/status", { action: "reactivate" });
check("dono reativa a empresa -> 200", r.status === 200 && r.data.company.status === "Ativa");
check("reativada: a vaga volta a aparecer em todos os caminhos", all(await visibility(j1)));
check("reativada: a nova (criada enquanto inativa) também aparece", all(await visibility(jNew)));
check("reativada: a pausada continua escondida (empresa ativa não reativa vaga pausada)", none(await visibility(j2)));
check("reativada: o aviso 'Vaga encerrada' some", (await call(cand.cookie, "GET", "/api/saved-jobs")).data.saved_jobs.find((s) => s.job_id === `recruiter-${j1}`)?.job_closed === false);

// ---- Pausar a vaga e inativar a empresa se somam
await call(ownerA.cookie, "POST", `/api/my-jobs/employer-${j1}/status`, { action: "pause" });
await call(ownerA.cookie, "POST", "/api/company/status", { action: "deactivate" });
await call(ownerA.cookie, "POST", "/api/company/status", { action: "reactivate" });
check("vaga pausada continua escondida depois de inativar e reativar a empresa", none(await visibility(j1)));

// ---- Sem o filtro quebrar nada: SQL com a subconsulta em todas as ordens
for (const sort of ["recent", "relevance", "salary", "company"]) {
  r = await get(`search=Zpub&sort=${sort}&page=1`);
  check(`lista com ordenação '${sort}' responde 200`, r.status === 200, r.status);
}

sql(`DELETE FROM companies WHERE id IN (${A},${B})`);
sql("DELETE FROM employer_jobs WHERE title LIKE 'Zpub%'");
summary();
