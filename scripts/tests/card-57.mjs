// Card #57 (alertas e consentimento): API e segurança no ambiente isolado.
import { call, check, signup, sql, summary, waitServer, XSS, SQLI } from "./helpers.mjs";

await waitServer();
const alert = { name: "Front Recife", keywords: "react", location: "Recife", frequency: "weekly" };

for (const [method, path] of [["GET", "/api/job-alerts"], ["POST", "/api/job-alerts"], ["PATCH", "/api/job-alerts/1"], ["DELETE", "/api/job-alerts/1"], ["GET", "/api/consents"]]) {
  const r = await call(null, method, path, method === "GET" || method === "DELETE" ? undefined : {});
  check(`sem login: ${method} ${path} -> 401`, r.status === 401, r.status);
}

const A = await signup("57a");
const Bu = await signup("57b");
let r = await call(A.cookie, "GET", "/api/consents");
check("consentimentos começam desligados", ["alerts", "recommendations", "history"].every((t) => r.data.consents[t].granted === false));

r = await call(A.cookie, "POST", "/api/job-alerts", alert);
check("sem consentimento: alerta salvo PAUSADO", r.status === 201 && r.data.alert.active === false, r.status);
const id = r.data.alert.id;
r = await call(A.cookie, "PATCH", `/api/job-alerts/${id}`, { active: true });
check("ativar sem consentimento -> 409", r.status === 409, r.status);

r = await call(A.cookie, "PUT", "/api/consents", { type: "alerts", granted: true });
check("autorizar alertas registra data", r.data.consents.alerts.granted === true && !!r.data.consents.alerts.updated_at);
check("autorizar alertas não autoriza recomendações", r.data.consents.recommendations.granted === false);
r = await call(A.cookie, "PATCH", `/api/job-alerts/${id}`, { active: true });
check("ativar com consentimento -> 200", r.status === 200 && r.data.alert.active === true, r.status);

for (const [label, body] of [
  ["sem nome", { ...alert, name: "" }], ["sem filtro", { name: "x", frequency: "daily" }],
  ["frequência inválida", { ...alert, frequency: "hourly" }], ["modalidade com SQL", { ...alert, work_model: SQLI }],
  ["salário negativo", { ...alert, min_salary: -5 }], ["palavras com 256 caracteres", { ...alert, keywords: "a".repeat(256) }],
]) {
  r = await call(A.cookie, "POST", "/api/job-alerts", body);
  check(`inválido (${label}) -> 422`, r.status === 422, r.status);
}
r = await call(A.cookie, "POST", "/api/job-alerts", "{x");
check("JSON quebrado -> 400", r.status === 400, r.status);
r = await call(A.cookie, "POST", "/api/job-alerts", { ...alert, name: XSS, keywords: SQLI });
check("XSS/SQL são guardados como texto", r.status === 201 && r.data.alert.name.startsWith("<script>"), r.status);
check("tabela users intacta", Number(sql("SELECT COUNT(*) FROM users")) >= 2);

r = await call(Bu.cookie, "GET", "/api/job-alerts");
check("B não vê alertas de A", r.status === 200 && r.data.alerts.length === 0);
r = await call(Bu.cookie, "PATCH", `/api/job-alerts/${id}`, { active: false });
check("B não pausa alerta de A -> 404", r.status === 404, r.status);
r = await call(Bu.cookie, "DELETE", `/api/job-alerts/${id}`);
check("B não exclui alerta de A -> 404", r.status === 404, r.status);
r = await call(A.cookie, "PATCH", `/api/job-alerts/${id}`, { name: "Novo nome", user_id: Bu.id });
check("editar ignora user_id vindo do cliente", r.status === 200 && sql(`SELECT user_id FROM portal_job_alerts WHERE id=${id}`) === String(A.id));

r = await call(A.cookie, "PUT", "/api/consents", { type: "alerts", granted: false });
check("revogar fica registrado", r.data.consents.alerts.granted === false);
check("revogar pausa todos os alertas", sql(`SELECT COUNT(*) FROM portal_job_alerts WHERE user_id=${A.id} AND active=1`) === "0");
check("log de consentimento tem aceite e revogação", sql(`SELECT COUNT(*) FROM portal_user_consents WHERE user_id=${A.id} AND consent_type='alerts'`) === "2");

let created = 0;
for (let i = 0; i < 12; i++) {
  r = await call(A.cookie, "POST", "/api/job-alerts", { ...alert, name: `n${i}` });
  if (r.status === 201) created++;
}
check("máximo de 10 alertas por usuário -> 409", r.status === 409 && sql(`SELECT COUNT(*) FROM portal_job_alerts WHERE user_id=${A.id}`) === "10", `${created} criados`);
let blocked = false;
for (let i = 0; i < 35; i++) {
  r = await call(A.cookie, "POST", "/api/job-alerts", alert);
  if (r.status === 429) { blocked = true; break; }
}
check("rate limit de criação -> 429", blocked);
r = await call(A.cookie, "DELETE", `/api/job-alerts/${id}`);
check("excluir o próprio alerta -> 200", r.status === 200, r.status);
summary();
