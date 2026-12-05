// Card #71: meus chamados (lista, detalhe, resposta e isolamento).
import { call, check, summary, signup, sql, waitServer, XSS, SQLI } from "./helpers.mjs";

await waitServer();
const a = await signup("cham-a");
const b = await signup("cham-b");
const open = (cookie, title) => call(cookie, "POST", "/api/tickets", { title, category: "jobs", description: "Descrição com mais de vinte caracteres." });
const created = await open(a.cookie, "Problema na busca");
const id = created.data.ticket?.id;
check("abre chamado com categoria e descrição", created.status === 201, created.status);
const path = `/api/tickets/mine/${id}`;

for (const [method, p] of [["GET", "/api/tickets/mine"], ["GET", path], ["POST", `${path}/messages`]]) {
  check(`sem login: 401 em ${method} ${p}`, (await call(null, method, p, method === "POST" ? { message: "oi" } : undefined)).status === 401);
}
let r = await call(a.cookie, "GET", "/api/tickets/mine");
check("lista com status e prioridade", r.status === 200 && r.data.tickets.length === 1 && r.data.tickets[0].status === "in_analysis" && "priority" in r.data.tickets[0]);
check("resposta não expõe user_id", !/user_?id/i.test(r.text) && r.headers.get("cache-control") === "no-store");
check("lista da outra conta vazia", (await call(b.cookie, "GET", "/api/tickets/mine")).data.tickets.length === 0);
check("outra conta não vê o detalhe", (await call(b.cookie, "GET", path)).status === 404);
check("outra conta não responde", (await call(b.cookie, "POST", `${path}/messages`, { message: "invasão" })).status === 404);
check("nada gravado pela outra conta", sql(`SELECT COUNT(*) FROM portal_ticket_messages WHERE ticket_id = ${Number(id)}`) === "0");
check("usuário comum continua sem a lista do admin", (await call(a.cookie, "GET", "/api/tickets")).status === 403);
for (const bad of ["abc", "0", "-1", encodeURIComponent(SQLI), "999999999"]) {
  check(`ID inválido (${bad.slice(0, 12)}) dá 404`, (await call(a.cookie, "GET", `/api/tickets/mine/${bad}`)).status === 404);
}

check("mensagem vazia: 422", (await call(a.cookie, "POST", `${path}/messages`, { message: " " })).status === 422);
check("JSON quebrado: 400", (await call(a.cookie, "POST", `${path}/messages`, "{")).status === 400);
check("mensagem longa: 422", (await call(a.cookie, "POST", `${path}/messages`, { message: "a".repeat(3001) })).status === 422);
check("corpo gigante: 413", (await call(a.cookie, "POST", `${path}/messages`, { message: "a".repeat(40000) })).status === 413);
r = await call(a.cookie, "POST", `${path}/messages`, { message: XSS });
check("responde e texto fica como texto", r.status === 201 && r.data.messages[0].body === XSS && r.data.messages[0].author === "user", r.status);
check("repetida na hora: 409", (await call(a.cookie, "POST", `${path}/messages`, { message: XSS })).status === 409);
r = await call(a.cookie, "POST", `${path}/messages`, { message: SQLI, author: "support", userId: b.id });
check("não dá para se passar por suporte", r.status === 201 && r.data.messages.every((m) => m.author === "user"));
check("banco intacto", Number(sql("SELECT COUNT(*) FROM users")) >= 2);

sql(`UPDATE tickets SET status = 'waiting' WHERE id = ${Number(id)}`);
r = await call(a.cookie, "POST", `${path}/messages`, { message: "respondendo ao suporte" });
check("responder volta para 'em análise'", r.data.ticket.status === "in_analysis");
sql(`UPDATE tickets SET status = 'resolved' WHERE id = ${Number(id)}`);
check("chamado resolvido não aceita resposta (409)", (await call(a.cookie, "POST", `${path}/messages`, { message: "mais uma" })).status === 409);

let last = 0;
for (let i = 0; i < 21; i++) last = (await call(a.cookie, "POST", `${path}/messages`, { message: `msg ${i}` })).status;
check("limite de respostas (429)", last === 429, last);
for (const p of ["/portal/meus-chamados", `/portal/meus-chamados/${id}`]) {
  check(`tela abre ${p}`, (await call(a.cookie, "GET", p, undefined, { Accept: "text/html" })).status === 200);
}
await call(a.cookie, "DELETE", "/api/users/account");
check("excluir a conta apaga a conversa", sql(`SELECT COUNT(*) FROM portal_ticket_messages WHERE ticket_id = ${Number(id)}`) === "0");
summary();
