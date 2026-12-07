// #52 vagas salvas: teste de API no ambiente isolado.
import { call, check, signup, sql, summary, waitServer, SQLI, XSS } from "./helpers.mjs";

await waitServer();
const job = { job_id: "mysql-52", job_source: "mysql", job_title: "Dev React", company: "Acme", location: "Recife", apply_url: "https://example.com/vaga" };

let r = await call(null, "GET", "/api/saved-jobs");
check("sem login: lista -> 401", r.status === 401, r.status);
r = await call(null, "POST", "/api/saved-jobs", job);
check("sem login: salvar -> 401", r.status === 401, r.status);
r = await call(null, "DELETE", "/api/saved-jobs/1");
check("sem login: remover -> 401", r.status === 401, r.status);

const A = await signup("s52a");
const B = await signup("s52b");
r = await call(A.cookie, "POST", "/api/saved-jobs", job);
check("salvar -> 201", r.status === 201 && r.data.saved_job.job_id === "mysql-52", r.status);
const id = r.data.saved_job?.id;
r = await call(A.cookie, "POST", "/api/saved-jobs", job);
check("salvar de novo -> 200, a mesma linha", r.status === 200 && r.data.saved_job.id === id, r.status);
check("sem duplicata no banco", sql(`SELECT COUNT(*) FROM portal_saved_jobs WHERE user_id=${A.id}`) === "1");
r = await call(A.cookie, "GET", "/api/saved-jobs");
check("a lista traz a vaga salva", r.status === 200 && r.data.saved_jobs.length === 1 && r.data.saved_jobs[0].title === "Dev React");

r = await call(B.cookie, "GET", "/api/saved-jobs");
check("B não vê as vagas de A", r.status === 200 && r.data.saved_jobs.length === 0);
r = await call(B.cookie, "DELETE", `/api/saved-jobs/${id}`);
check("B não remove a vaga de A -> 404", r.status === 404, r.status);
check("a vaga de A continua lá", sql(`SELECT COUNT(*) FROM portal_saved_jobs WHERE id=${id}`) === "1");

r = await call(A.cookie, "POST", "/api/saved-jobs", { ...job, job_id: "x-1", apply_url: "javascript:alert(1)" });
check("link javascript: recusado -> 422", r.status === 422, r.status);
r = await call(A.cookie, "POST", "/api/saved-jobs", { ...job, job_id: "x-2", job_source: "inventada" });
check("origem inventada -> 422", r.status === 422, r.status);
r = await call(A.cookie, "POST", "/api/saved-jobs", "{quebrado");
check("JSON quebrado -> 400", r.status === 400, r.status);
r = await call(A.cookie, "POST", "/api/saved-jobs", { ...job, job_id: "x-3", job_title: `${SQLI} ${XSS}` });
check("texto malicioso é guardado como texto", r.status === 201 && r.data.saved_job.title.includes("DROP TABLE"), r.status);
check("tabela users intacta", Number(sql("SELECT COUNT(*) FROM users")) >= 2);
r = await call(A.cookie, "DELETE", "/api/saved-jobs/abc");
check("id inválido -> 404", r.status === 404, r.status);

r = await call(A.cookie, "DELETE", `/api/saved-jobs/${id}`);
check("remover a própria -> 200", r.status === 200, r.status);
r = await call(A.cookie, "DELETE", `/api/saved-jobs/${id}`);
check("remover de novo -> 404", r.status === 404, r.status);
r = await call(null, "GET", "/portal/vagas-salvas", undefined, { Accept: "text/html" });
check("a tela de vagas salvas abre", r.status === 200, r.status);
summary();
