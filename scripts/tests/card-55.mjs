// #55 histórico de vagas vistas, com consentimento: teste de API no ambiente isolado.
import { call, check, signup, sql, summary, waitServer } from "./helpers.mjs";

await waitServer();
const job = (n) => ({ job_id: `mysql-${n}`, job_source: "mysql", job_title: `Vaga ${n}`, company: "Acme", location: "Recife" });
const allow = (user, granted) => call(user.cookie, "PUT", "/api/consents", { type: "history", granted });
const rows = (user) => sql(`SELECT COUNT(*) FROM portal_job_views WHERE user_id=${user.id}`);

let r = await call(null, "GET", "/api/job-views");
check("sem login: ver -> 401", r.status === 401, r.status);
r = await call(null, "POST", "/api/job-views", job(1));
check("sem login: registrar -> 401", r.status === 401, r.status);

const A = await signup("h55a");
const B = await signup("h55b");
r = await call(A.cookie, "POST", "/api/job-views", job(1));
check("sem consentimento: não registra", r.status === 200 && r.data.recorded === false, r.status);
check("nada no banco sem consentimento", rows(A) === "0");

r = await allow(A, true);
check("consentimento dado", r.status === 200 && r.data.consents.history.granted === true, r.status);
await call(A.cookie, "POST", "/api/job-views", job(1));
await call(A.cookie, "POST", "/api/job-views", job(2));
r = await call(A.cookie, "POST", "/api/job-views", job(1));
check("com consentimento: registra", r.status === 200 && r.data.recorded === true, r.status);
check("revisitar não duplica", rows(A) === "2");
r = await call(A.cookie, "GET", "/api/job-views");
check("histórico traz as 2 vagas e o contador", r.data.history_enabled === true && r.data.views.length === 2 && r.data.views.find((v) => v.job_id === "mysql-1")?.view_count === 2);

r = await call(B.cookie, "GET", "/api/job-views");
check("B não vê o histórico de A", r.status === 200 && r.data.views.length === 0);
r = await call(B.cookie, "DELETE", "/api/job-views");
check("limpar de B não apaga o de A", r.data.removed === 0 && rows(A) === "2");
r = await call(A.cookie, "POST", "/api/job-views", { ...job(3), job_source: "inventada" });
check("origem inventada -> 422", r.status === 422, r.status);

r = await call(A.cookie, "DELETE", "/api/job-views");
check("limpar apaga de fato", r.status === 200 && r.data.removed === 2 && rows(A) === "0", r.status);
await call(A.cookie, "POST", "/api/job-views", job(4));
r = await allow(A, false);
check("revogar apaga o histórico guardado", r.status === 200 && rows(A) === "0", r.status);
r = await call(A.cookie, "POST", "/api/job-views", job(5));
check("depois de revogar não registra", r.data.recorded === false && rows(A) === "0");
r = await call(null, "GET", "/portal/historico", undefined, { Accept: "text/html" });
check("a tela de histórico abre", r.status === 200, r.status);
summary();
