// Card #56 (candidaturas com 7 estados): API e segurança no ambiente isolado.
import { call, check, signup, sql, summary, waitServer, XSS, SQLI } from "./helpers.mjs";

await waitServer();
const job = { job_id: "mysql-1", job_source: "mysql", job_title: "Vaga Teste", company: "Empresa X", location: "Recife, PE", apply_url: "https://example.com/v1" };

for (const [method, path, body] of [["GET", "/api/applications"], ["GET", "/api/applications/1"], ["PATCH", "/api/applications/1", { status: "applied" }], ["DELETE", "/api/applications/1"]]) {
  const r = await call(null, method, path, body);
  check(`sem login: ${method} ${path} -> 401`, r.status === 401, r.status);
}

const A = await signup("56a");
const Bu = await signup("56b");
let r = await call(A.cookie, "POST", "/api/applications", job);
check("registrar candidatura -> 201 'in_progress'", r.status === 201 && r.data.application.status === "in_progress", r.status);
const id = r.data.application.id;
await call(A.cookie, "POST", "/api/applications", job);
check("registrar de novo não duplica nem cria 2º evento inicial", sql(`SELECT COUNT(*) FROM portal_job_application_events WHERE application_id=${id}`) === "1");

r = await call(A.cookie, "PATCH", `/api/applications/${id}`, { status: "approved" });
check("pular de Preparada para Aprovada -> 409", r.status === 409, r.status);
for (const bad of ["APPLIED", "hired", SQLI, 3, null]) {
  r = await call(A.cookie, "PATCH", `/api/applications/${id}`, { status: bad });
  check(`status inválido ${JSON.stringify(bad)} -> 422`, r.status === 422, r.status);
}
r = await call(A.cookie, "PATCH", `/api/applications/${id}`, {});
check("PATCH vazio -> 422", r.status === 422, r.status);

for (const status of ["applied", "in_review", "interview", "in_review", "interview", "approved"]) {
  r = await call(A.cookie, "PATCH", `/api/applications/${id}`, { status });
  check(`transição válida para ${status} -> 200`, r.status === 200 && r.data.application.status === status, r.status);
}
r = await call(A.cookie, "GET", `/api/applications/${id}`);
check("linha do tempo com 7 eventos em ordem e com data", r.data.events.length === 7 && r.data.events[0].to_status === "in_progress" && r.data.events.at(-1).to_status === "approved" && r.data.events.every((e) => e.created_at), r.data.events?.length);
r = await call(A.cookie, "PATCH", `/api/applications/${id}`, { status: "approved" });
check("repetir o mesmo status não cria evento", r.status === 200 && r.data.events.length === 7, r.data.events?.length);

r = await call(A.cookie, "PATCH", `/api/applications/${id}`, { note: `${XSS} ${SQLI}` });
check("nota com <script>/SQL é guardada como texto", r.status === 200 && r.data.application.personal_note.startsWith("<script>"), r.status);
r = await call(A.cookie, "PATCH", `/api/applications/${id}`, { note: "x".repeat(2001) });
check("nota com 2001 caracteres -> 422", r.status === 422, r.status);
r = await call(A.cookie, "PATCH", `/api/applications/${id}`, { note: { a: 1 } });
check("nota que não é texto -> 422", r.status === 422, r.status);

r = await call(Bu.cookie, "GET", `/api/applications/${id}`);
check("B não lê candidatura de A -> 404", r.status === 404, r.status);
r = await call(Bu.cookie, "PATCH", `/api/applications/${id}`, { status: "withdrawn" });
check("B não retira candidatura de A -> 404", r.status === 404, r.status);
r = await call(Bu.cookie, "PATCH", `/api/applications/${id}`, { note: "invadi" });
check("B não escreve nota em A -> 404", r.status === 404, r.status);
r = await call(Bu.cookie, "DELETE", `/api/applications/${id}`);
check("B não exclui candidatura de A -> 404", r.status === 404, r.status);
check("candidatura de A intacta", sql(`SELECT status FROM portal_job_applications WHERE id=${id}`) === "approved");
r = await call(Bu.cookie, "GET", "/api/applications");
check("lista de B vazia", r.data.applications.length === 0);

r = await call(A.cookie, "PATCH", `/api/applications/${id}`, { status: "withdrawn" });
check("retirar (A) -> 200", r.status === 200 && r.data.application.status === "withdrawn", r.status);
r = await call(A.cookie, "PATCH", `/api/applications/${id}`, { status: "applied" });
check("depois de retirada não muda mais -> 409", r.status === 409, r.status);
for (const bad of ["0", "abc", "1%20OR%201=1", "99999999999"]) {
  r = await call(A.cookie, "GET", `/api/applications/${bad}`);
  check(`id inválido ${bad} -> 404`, r.status === 404, r.status);
}

let blocked = false;
for (let i = 0; i < 65; i++) {
  r = await call(A.cookie, "PATCH", `/api/applications/${id}`, { note: `n${i}` });
  if (r.status === 429) { blocked = true; break; }
}
check("mais de 60 mudanças por minuto -> 429", blocked);

r = await call(A.cookie, "DELETE", `/api/applications/${id}`);
check("excluir registro apaga os eventos (cascade)", r.status === 200 && sql(`SELECT COUNT(*) FROM portal_job_application_events WHERE application_id=${id}`) === "0", r.status);
summary();
