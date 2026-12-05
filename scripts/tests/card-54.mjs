// Card #54 (reportar vaga): teste de API e segurança no ambiente isolado.
import { call, check, signup, sql, summary, waitServer, XSS, SQLI } from "./helpers.mjs";

await waitServer();
const job = { job_id: "mysql-1", job_source: "mysql", job_title: "Vaga Teste", company: "Empresa X", location: "Recife, PE", apply_url: "https://example.com/v1" };

let r = await call(null, "POST", "/api/job-reports", { ...job, reason: "scam" });
check("sem login: reportar -> 401", r.status === 401, r.status);
r = await call(null, "GET", "/api/job-reports");
check("sem login: listar -> 401", r.status === 401, r.status);

const A = await signup("54a");
const Bu = await signup("54b");
r = await call(A.cookie, "GET", "/api/job-reports?job_source=mysql&job_id=mysql-1");
check("sem report: GET da vaga devolve null", r.status === 200 && r.data.report === null);

for (const bad of ["", "spam", "SCAM", SQLI, null, 5]) {
  r = await call(A.cookie, "POST", "/api/job-reports", { ...job, reason: bad });
  check(`motivo inválido ${JSON.stringify(bad)} -> 422`, r.status === 422, r.status);
}
r = await call(A.cookie, "POST", "/api/job-reports", { ...job, reason: "other" });
check("'Outro' sem observação -> 422", r.status === 422, r.status);
r = await call(A.cookie, "POST", "/api/job-reports", { ...job, reason: "other", details: "  \n\t " });
check("'Outro' só com espaços -> 422", r.status === 422, r.status);
r = await call(A.cookie, "POST", "/api/job-reports", { ...job, reason: "scam", details: "x".repeat(1001) });
check("observação com 1001 caracteres -> 422", r.status === 422, r.status);
r = await call(A.cookie, "POST", "/api/job-reports", { ...job, reason: "scam", details: { a: 1 } });
check("observação que não é texto -> 422", r.status === 422, r.status);
r = await call(A.cookie, "POST", "/api/job-reports", { ...job, job_source: "hack", reason: "scam" });
check("origem de vaga inválida -> 422", r.status === 422, r.status);
r = await call(A.cookie, "POST", "/api/job-reports", "{nao e json");
check("JSON quebrado -> 400", r.status === 400, r.status);

r = await call(A.cookie, "POST", "/api/job-reports", { ...job, reason: "scam", details: `${XSS} ${SQLI}\u0000\u202e` });
check("report válido -> 201 com status 'open'", r.status === 201 && r.data.report?.status === "open", r.status);
check("caracteres de controle removidos", !!r.data.report && !/[\u0000\u202e]/.test(r.data.report.details));
check("<script> guardado como texto (o React escapa ao exibir)", r.data.report?.details.startsWith("<script>"));
check("tabela users intacta", Number(sql("SELECT COUNT(*) FROM users")) >= 2);

r = await call(A.cookie, "POST", "/api/job-reports", { ...job, reason: "expired" });
check("segundo report da mesma vaga -> 409 claro (não 500)", r.status === 409 && /já reportou/.test(r.data.message) && r.data.report?.reason === "scam", r.status);
check("continua 1 report no banco para A + vaga", sql(`SELECT COUNT(*) FROM portal_job_reports WHERE user_id=${A.id} AND job_id='mysql-1'`) === "1");

r = await call(A.cookie, "GET", "/api/job-reports?job_source=mysql&job_id=mysql-1");
check("A vê o próprio report com status", r.status === 200 && r.data.report?.status === "open");
r = await call(Bu.cookie, "GET", "/api/job-reports?job_source=mysql&job_id=mysql-1");
check("B NÃO vê o report de A", r.status === 200 && r.data.report === null);
r = await call(Bu.cookie, "GET", "/api/job-reports");
check("lista de B vazia", r.status === 200 && r.data.reports.length === 0);
r = await call(Bu.cookie, "POST", "/api/job-reports", { ...job, reason: "wrong_info", details: "local errado" });
check("B pode reportar a mesma vaga (report dele)", r.status === 201, r.status);
r = await call(A.cookie, "POST", "/api/job-reports", { ...job, job_id: "mysql-999999", job_title: "Inexistente", reason: "expired" });
check("vaga inexistente: aceita como retrato da vaga (o admin confere)", r.status === 201, r.status);
r = await call(A.cookie, "GET", "/api/job-reports?job_id=mysql-1");
check("GET com só um parâmetro -> 422", r.status === 422, r.status);

const C = await signup("54c");
for (let i = 0; i < 3; i++) await call(C.cookie, "POST", "/api/job-reports", { ...job, reason: "nope" });
let created = 0;
for (let i = 0; i < 10; i++) {
  r = await call(C.cookie, "POST", "/api/job-reports", { ...job, job_id: `mysql-${100 + i}`, reason: "expired" });
  if (r.status === 201) created++;
}
check("erros de formulário não gastam a cota: 10 reports criados", created === 10, created);
r = await call(C.cookie, "POST", "/api/job-reports", { ...job, job_id: "mysql-200", reason: "expired" });
check("11º report na mesma hora -> 429 com Retry-After", r.status === 429 && !!r.headers.get("retry-after"), r.status);
r = await call(C.cookie, "POST", "/api/job-reports", { ...job, job_id: "mysql-100", reason: "expired" });
check("repetir report antigo no limite -> 409 (não 429)", r.status === 409, r.status);

const page = await fetch("http://127.0.0.1:3155/portal/jobs/mysql-1", { headers: { Cookie: A.cookie } });
check("página da vaga carrega", page.status === 200, page.status);
summary();
