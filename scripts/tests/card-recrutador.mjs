// Vagas de recrutadores na busca pública. Ambiente isolado (banco temporário).
import { call, check, signup, sql, summary, waitServer, XSS } from "./helpers.mjs";

await waitServer();
sql("DELETE FROM jobs WHERE source='TesteRec'");
sql("DELETE FROM employer_jobs WHERE title LIKE 'ZR%' OR company LIKE 'ZR%'");

const owner = await signup("rec-dono");
const other = await signup("rec-outro");
const candidate = await signup("rec-cand");
sql(`UPDATE users SET role='recruiter' WHERE id IN (${Number(owner.id)}, ${Number(other.id)})`);

const create = async (cookie, extra = {}) => {
  const r = await call(cookie, "POST", "/api/my-jobs", {
    title: "ZR Dev Node", company: "ZR Empresa", city: "Recife", state: "PE", work_mode: "remote",
    employment_type: "full_time", description: "Vaga com node e zrpalavra.", url: "https://example.com/zr", ...extra,
  });
  if (r.status !== 201) throw new Error(`criar vaga falhou: HTTP ${r.status} ${JSON.stringify(r.data)}`);
  return Number(String(r.data.job.id).replace("employer-", ""));
};

// Uma vaga coletada com o MESMO número de uma de recrutador: os ids não podem se misturar.
const mysqlId = Number(sql(`INSERT INTO jobs (source, source_url, title, company, description, work_mode, city, state, published_at)
     VALUES ('TesteRec', 'https://exemplo.test/zr', 'ZR Coletada igual', 'ZR Coleta', 'zrpalavra coletada', 'remote', 'Recife', 'PE', NOW() - INTERVAL 30 DAY); SELECT LAST_INSERT_ID();`));
const created = await create(owner.cookie, { salary_min: 5000, salary_max: 8000 });
sql(`UPDATE employer_jobs SET id=${mysqlId} WHERE id=${created}`);
const a = mysqlId;
const b = await create(other.cookie, { title: "ZR Analista Senior", city: "Natal", state: "RN", work_mode: "onsite", employment_type: "pj", description: "Atende clientes.", url: "" });
const paused = await create(owner.cookie, { title: "ZR Pausada" });
sql(`UPDATE employer_jobs SET status='Pausada' WHERE id=${paused}`);

const get = (q, cookie = null) => call(cookie, "GET", `/portal/api/database-jobs?${q}`);
const ids = (r) => (r.data.jobs || []).map((j) => j.id);

let r = await get("search=ZR");
check("sem login, a busca mostra as vagas de recrutadores", r.status === 200 && ids(r).includes(`recruiter-${a}`) && ids(r).includes(`recruiter-${b}`), ids(r).join());
check("vaga coletada continua na lista", ids(r).includes(`mysql-${mysqlId}`));
check("pausada não aparece", !r.data.jobs.some((j) => j.title === "ZR Pausada"));
check("total conta as duas origens", r.data.totalCount === 3, r.data.totalCount);
const rec = r.data.jobs.find((j) => j.id === `recruiter-${a}`);
check("traz fonte Recrutador e salário", rec.source === "Recrutador" && rec.salary_min === 5000 && rec.salary_max === 8000);
check("sem vazar dono, status nem e-mail", !/user_id|"status"|@example\.com/.test(r.text), r.text.match(/user_id|"status"|@example\.com/)?.[0]);
check("a ordem é a mesma de antes: recentes primeiro, coletada antiga por último", ids(r).at(-1) === `mysql-${mysqlId}`);
check("fonte Recrutador vira opção do filtro", r.data.facets.sources.includes("Recrutador"));

r = await get("search=ZR&source=Recrutador");
check("filtro por fonte Recrutador", r.data.totalCount === 2 && ids(r).every((id) => id.startsWith("recruiter-")), ids(r).join());
r = await get("search=ZR&source=TesteRec");
check("filtro por outra fonte não traz recrutador", ids(r).join() === `mysql-${mysqlId}`);
check("modalidade", ids(await get("search=ZR&mode=onsite")).join() === `recruiter-${b}`);
check("estado", ids(await get("search=ZR&state=RN")).join() === `recruiter-${b}`);
check("contrato", ids(await get("search=ZR&employmentType=pj&contractUnknown=0")).join() === `recruiter-${b}`);
check("período de 7 dias exclui a coletada antiga", !ids(await get("search=ZR&period=7")).includes(`mysql-${mysqlId}`));
check("salário mínimo", ids(await get("search=ZR&minSalary=6000")).join() === `recruiter-${a}`);
check("ordenar por salário", ids(await get("search=ZR&sort=salary"))[0] === `recruiter-${a}`);
r = await get("search=ZR&sort=relevance");
check("relevância lê a descrição das duas origens", r.status === 200 && r.data.totalCount === 3, r.status);
check("senioridade pelo título", ids(await get("search=ZR&seniority=senior&seniorityUnknown=0")).join() === `recruiter-${b}`);
check("área não existe para recrutador: filtrar esconde", !ids(await get("search=ZR&area=Tecnologia")).some((id) => id.startsWith("recruiter-")));
r = await get("search=ZR&page=1");
check("a mesma consulta devolve a mesma ordem", JSON.stringify(ids(r)) === JSON.stringify(ids(await get("search=ZR&page=1"))));

// Detalhe
r = await get(`id=recruiter-${a}`);
const job = r.data.jobs?.[0];
check("detalhe da vaga de recrutador", r.status === 200 && job?.id === `recruiter-${a}` && job.description.includes("zrpalavra") && job.apply_url === "https://example.com/zr", r.status);
check("detalhe sem vazar dono", !/user_id|"status"/.test(r.text));
r = await get(`id=recruiter-${b}`);
check("vaga sem link vem sem link", r.data.jobs[0]?.title === "ZR Analista Senior" && !r.data.jobs[0].apply_url);
check("pausada não abre", (await get(`id=recruiter-${paused}`)).data.jobs.length === 0);
check("id só com número continua sendo a vaga coletada", (await get(`id=${a}`)).data.jobs[0]?.id === `mysql-${mysqlId}`);
check("recruiter-N e mysql-N com o mesmo número são vagas diferentes", (await get(`id=mysql-${a}`)).data.jobs[0]?.title === "ZR Coletada igual");
check("id de recrutador inexistente: lista vazia", (await get("id=recruiter-99999999")).data.jobs.length === 0);
for (const bad of ["recruiter-0", "recruiter-abc", "recruiter-", "employer-1", "recruiter-1; DROP TABLE jobs", "-5", "recruiter-12345678901"]) {
  check(`id inválido ${bad} -> 400`, (await get(`id=${encodeURIComponent(bad)}`)).status === 400, bad);
}
check("a vaga do dono continua só dele em /api/my-jobs", (await call(candidate.cookie, "GET", "/api/my-jobs")).status === 403);

// Salvar e candidatar com o id público.
const saved = { job_id: `recruiter-${a}`, job_source: "recruiter", job_title: "ZR Dev Node", company: "ZR Empresa", location: "Recife, PE", apply_url: "https://example.com/zr" };
r = await call(candidate.cookie, "POST", "/api/saved-jobs", saved);
check("salvar vaga de recrutador", r.status === 201 || r.status === 200, r.status);
r = await call(candidate.cookie, "POST", "/api/applications", saved);
check("registrar candidatura", r.status === 201, r.status);
r = await call(candidate.cookie, "POST", "/api/job-views", saved);
check("histórico de vagas vistas", r.status === 201 || r.status === 200, r.status);

// Link compartilhado
const page = (path) => call(null, "GET", path, undefined, { Accept: "text/html", "User-Agent": "facebookexternalhit/1.1" });
const meta = (html, key) => html.match(new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)"`))?.[1] || "";
r = await page(`/portal/jobs/recruiter-${a}`);
check("link compartilhado: título e local", r.status === 200 && meta(r.text, "og:title") === "ZR Dev Node · ZR Empresa" && meta(r.text, "og:description").includes("Recife, PE"), meta(r.text, "og:title"));
check("link de vaga pausada não expõe texto", !(await page(`/portal/jobs/recruiter-${paused}`)).text.includes("ZR Pausada"));

// Texto perigoso fica como texto
const evil = await create(owner.cookie, { title: `ZR ${XSS}`, company: "ZR Evil" });
r = await get("search=ZR+Evil");
check("título com script volta como texto na API JSON", r.status === 200 && r.data.jobs[0]?.title.includes("<script>") && String(r.headers.get("content-type")).includes("application/json"));

// Comparação com o currículo confirmado
const profile = JSON.stringify({ name: "Teste", email: "", phone: "", location: "Recife", summary: "", totalExperience: "2 anos", skills: ["zrpalavra", "node"], languages: [], experience: [], education: [], projects: [] });
sql(`INSERT INTO portal_resumes (user_id, version, original_name, stored_name, file_kind, status, profile_json, confirmed_json, confirmed_at, confirmed_revision)
     VALUES (${candidate.id}, 1, 'a.docx', 'x', 'docx', 'completed', '${profile}', '${profile}', NOW(), 1)`);
const resumeId = Number(sql(`SELECT id FROM portal_resumes WHERE user_id=${candidate.id}`));
r = await call(candidate.cookie, "GET", "/api/compare?q=ZR");
check("comparar: a lista traz vaga de recrutador", r.status === 200 && r.data.jobs.some(({ job }) => job.id === `recruiter-${a}`), r.data.jobs?.map(({ job }) => job.id).join());
const byId = (id) => r.data.jobs.find((item) => item.job.id === id);
check("comparar: a nota da vaga de recrutador vem do texto dela", byId(`recruiter-${a}`)?.matched.length > 0 && byId(`recruiter-${a}`).score > byId(`mysql-${mysqlId}`).score, r.data.jobs?.map((item) => `${item.job.id}:${item.score}`).join());
check("comparar: quem casa mais vem antes de quem casa menos", r.data.jobs.findIndex((item) => item.job.id === `recruiter-${a}`) < r.data.jobs.findIndex((item) => item.job.id === `mysql-${mysqlId}`));
r = await call(candidate.cookie, "GET", `/api/compare/recruiter-${a}`);
check("comparar: evidências da vaga de recrutador", r.status === 200, r.status);
r = await call(candidate.cookie, "POST", `/api/resumes/${resumeId}/compare/recruiter-${a}`);
check("comparar com o currículo pelo id de recrutador", r.status === 200 && r.data.job?.id === `recruiter-${a}`, r.status);
r = await call(candidate.cookie, "POST", `/api/resumes/${resumeId}/compare/recruiter-${paused}`);
check("vaga pausada: comparação -> 404", r.status === 404, r.status);
r = await call(candidate.cookie, "POST", `/api/resumes/${resumeId}/compare/${mysqlId}`);
check("comparação por número continua valendo para vaga coletada", r.status === 200 && r.data.job?.id === `mysql-${mysqlId}`, r.status);
r = await call(candidate.cookie, "POST", `/api/resumes/${resumeId}/compare/recruiter-1;DROP`);
check("id estranho na comparação -> 404", r.status === 404, r.status);

// Mudar a vaga do recrutador reflete na busca na hora (não fica em cache).
await call(owner.cookie, "PUT", `/api/my-jobs/employer-${a}`, { title: "ZR Dev Node Editada" });
check("edição aparece na busca", (await get("search=ZR+Dev+Node+Editada")).data.jobs[0]?.id === `recruiter-${a}`);
await call(owner.cookie, "DELETE", `/api/my-jobs/employer-${a}`);
check("vaga excluída some da busca", !ids(await get("search=ZR")).includes(`recruiter-${a}`));

// Sem nenhuma vaga ativa de recrutador, a busca é a de antes (só coletadas, sem a fonte Recrutador).
sql("UPDATE employer_jobs SET status='Pausada' WHERE title LIKE 'ZR%' OR company LIKE 'ZR%'");
if (sql("SELECT COUNT(*) FROM employer_jobs WHERE status='Ativa'") === "0") {
  r = await get("search=ZR");
  check("sem vaga ativa de recrutador: só a coletada, sem a fonte Recrutador", ids(r).join() === `mysql-${mysqlId}` && !r.data.facets.sources.includes("Recrutador"), ids(r).join());
  check("sem vaga ativa: detalhe da coletada continua", (await get(`id=mysql-${mysqlId}`)).data.jobs[0]?.id === `mysql-${mysqlId}`);
  check("sem vaga ativa: comparar continua", (await call(candidate.cookie, "GET", "/api/compare?q=ZR")).data.jobs.every(({ job }) => job.id.startsWith("mysql-")));
}
sql("DELETE FROM jobs WHERE source='TesteRec'");
sql("DELETE FROM employer_jobs WHERE title LIKE 'ZR%' OR company LIKE 'ZR%'");
void evil; void b;
summary();
