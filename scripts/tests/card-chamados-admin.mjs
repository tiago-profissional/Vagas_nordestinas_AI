// Atendimento de chamados pelo admin (responder e resolver). Ambiente isolado.
import { call, check, signup, sql, summary, waitServer, SQLI, XSS } from "./helpers.mjs";

await waitServer();
const owner = await signup("chamado-dono");
const other = await signup("chamado-outro");
const admin = await signup("chamado-admin");
sql(`UPDATE users SET role='admin' WHERE id=${Number(admin.id)}`);

async function open(title) {
  const r = await call(owner.cookie, "POST", "/api/tickets", { title, category: "other", description: "Descrição com mais de vinte caracteres." });
  return r.data.ticket.id;
}
const id = await open("Chamado para atender");
const base = `/api/tickets/${id}`;
const status = () => sql(`SELECT status FROM tickets WHERE id=${id}`);
const messages = () => Number(sql(`SELECT COUNT(*) FROM portal_ticket_messages WHERE ticket_id=${id}`));

// Quem não é admin não lê, não responde e não resolve.
const attempts = (cookie) => Promise.all([
  call(cookie, "GET", base),
  call(cookie, "POST", `${base}/messages`, { message: "Sou o suporte" }),
  call(cookie, "PATCH", base, { status: "resolved" }),
]);
const codes = (list) => list.map((r) => r.status).join(",");
let r = await attempts(null);
check("sem login: ler, responder e resolver -> 401", codes(r) === "401,401,401", codes(r));
r = await attempts(owner.cookie);
check("dono do chamado (não admin) -> 403", codes(r) === "403,403,403", codes(r));
r = await attempts(other.cookie);
check("outra conta -> 403", codes(r) === "403,403,403", codes(r));
sql(`UPDATE users SET role='recruiter' WHERE id=${Number(other.id)}`);
r = await attempts(other.cookie);
check("recrutador -> 403", codes(r) === "403,403,403", codes(r));
check("nada mudou depois das tentativas", status() === "analysis" && messages() === 0, `${status()} ${messages()}`);

r = await call(admin.cookie, "GET", base);
check("admin lê o chamado", r.status === 200 && r.data.ticket.title === "Chamado para atender" && r.data.canReply === true, r.status);
for (const [name, body, expected] of [["vazia", { message: " " }, 422], ["sem campo", {}, 422], ["longa", { message: "a".repeat(3001) }, 422], ["corpo enorme", { message: "a".repeat(40000) }, 413], ["JSON quebrado", "{", 400]]) {
  r = await call(admin.cookie, "POST", `${base}/messages`, body);
  check(`resposta ${name} -> ${expected}`, r.status === expected, r.status);
}
r = await call(admin.cookie, "POST", `${base}/messages`, { message: `Olá! ${XSS}` });
check("admin responde -> 201 e passa a aguardar a pessoa", r.status === 201 && r.data.ticket.status === "waiting_for_user", r.status);
check("a mesma resposta duas vezes -> 409", (await call(admin.cookie, "POST", `${base}/messages`, { message: `Olá! ${XSS}` })).status === 409);

r = await call(owner.cookie, "GET", `/api/tickets/mine/${id}`);
check("o dono vê a resposta como Suporte, em texto puro", r.data.messages?.[0]?.author === "support" && r.data.messages[0].body === `Olá! ${XSS}`, r.status);
check("outra conta não vê o chamado em Meus chamados", (await call(other.cookie, "GET", `/api/tickets/mine/${id}`)).status === 404);
await call(owner.cookie, "POST", `/api/tickets/mine/${id}/messages`, { message: "Obrigado, ainda preciso de ajuda." });
r = await call(admin.cookie, "GET", base);
check("o admin vê a volta da pessoa, em análise", r.data.ticket.status === "in_analysis" && r.data.messages.length === 2 && r.data.messages[1].author === "user");

for (const bad of ["waiting", "analysis", SQLI, null]) {
  check(`status ${JSON.stringify(bad).slice(0, 12)} -> 422`, (await call(admin.cookie, "PATCH", base, { status: bad })).status === 422);
}
r = await call(admin.cookie, "PATCH", base, { status: "resolved" });
check("admin marca como resolvido", r.status === 200 && r.data.ticket.status === "resolved" && status() === "resolved", r.status);
check("depois de resolvido, o admin não responde (409)", (await call(admin.cookie, "POST", `${base}/messages`, { message: "Mais uma" })).status === 409);
check("depois de resolvido, o dono não responde (409)", (await call(owner.cookie, "POST", `/api/tickets/mine/${id}/messages`, { message: "Mais uma" })).status === 409);

for (const bad of ["999999999", "abc", "0", encodeURIComponent(SQLI)]) {
  r = await attempts(admin.cookie).then(() => call(admin.cookie, "GET", `/api/tickets/${bad}`));
  check(`id hostil ${bad.slice(0, 10)} -> 404`, r.status === 404, r.status);
}
check("a lista dos próprios chamados continua no lugar", (await call(admin.cookie, "GET", "/api/tickets/mine")).status === 200);

const orphan = await open("Chamado sem conta");
sql(`UPDATE tickets SET user_id=NULL WHERE id=${orphan}`);
r = await call(admin.cookie, "POST", `/api/tickets/${orphan}/messages`, { message: "Alguém aí?" });
check("chamado sem conta: não dá para responder (409)", r.status === 409, r.status);
check("chamado sem conta: dá para resolver", (await call(admin.cookie, "PATCH", `/api/tickets/${orphan}`, { status: "resolved" })).status === 200);

sql(`UPDATE users SET role='candidate' WHERE id=${Number(admin.id)}`);
check("quem deixa de ser admin perde o acesso na hora", (await call(admin.cookie, "GET", base)).status === 403);
summary();
