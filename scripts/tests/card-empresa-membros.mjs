// Empresa e membros (etapa 2): criar, editar, status, membros, sair, remover, transferir e anexar vagas avulsas.
// Banco TEMPORÁRIO. Os testes de vagas por empresa e de exclusão de conta ficam em outros cards.
import { call, check, signup, sql, summary, waitServer } from "./helpers.mjs";

await waitServer();
const role = (u, r) => sql(`UPDATE users SET role='${r}' WHERE id=${Number(u.id)}`);
const rec = async (tag, r = "recruiter") => { const u = await signup(tag); role(u, r); return u; };
const ownerA = await rec("emp-a-dono");
const memA = await rec("emp-a-membro");
const memA2 = await rec("emp-a-membro2");
const ownerB = await rec("emp-b-dono");
const free = await rec("emp-livre");          // recrutador sem empresa
const admin = await rec("emp-admin", "admin");
const cand = await signup("emp-candidato");   // papel candidate

const me = (u) => call(u.cookie, "GET", "/api/company");
const post = (u, path, body) => call(u.cookie, "POST", `/api/company${path}`, body);
const events = (companyId) => sql(`SELECT CONCAT_WS('|',action,IFNULL(actor_user_id,'-'),IFNULL(target_user_id,'-')) FROM company_events WHERE company_id=${companyId} ORDER BY id`).split(/\r?\n/).filter(Boolean);
const idOf = (r) => r.data?.company?.id;

// ---- Acesso
let r = await call(null, "GET", "/api/company");
check("sem login -> 401", r.status === 401, r.status);
r = await me(cand);
check("candidato (sem papel de recrutador) -> 403", r.status === 403, r.status);
r = await post(cand, "", { name: "Empresa do candidato" });
check("candidato não cria empresa -> 403", r.status === 403 && sql("SELECT COUNT(*) FROM companies WHERE name='Empresa do candidato'") === "0", r.status);
r = await me(free);
check("recrutador sem empresa: company nula e papel nulo", r.status === 200 && r.data.company === null && r.data.role === null && r.data.members.length === 0, JSON.stringify(r.data).slice(0, 100));

// ---- Criar
for (const [name, body] of [["sem corpo útil", {}], ["nome de 1 letra", { name: "A" }], ["nome só com espaços", { name: "   " }], ["domínio inválido", { name: "Empresa X", domain: "localhost" }], ["domínio com script", { name: "Empresa X", domain: "<script>.com" }], ["descrição gigante", { name: "Empresa X", description: "y".repeat(2001) }]]) {
  r = await post(free, "", body);
  check(`criar: ${name} -> 422`, r.status === 422, r.status);
}
r = await post(free, "", "isso não é json");
check("criar: corpo que não é JSON -> 400", r.status === 400, r.status);
check("nenhuma tentativa inválida criou empresa", (await me(free)).data.company === null);

r = await post(ownerA, "", { name: "  Empresa   Igual ", domain: "https://www.Igual.com.br/vagas", description: "Somos a A." });
const A = idOf(r);
check("criar: 201, dono, nome limpo e domínio normalizado", r.status === 201 && r.data.role === "owner" && r.data.company.name === "Empresa Igual" && r.data.company.domain === "igual.com.br" && r.data.company.status === "Ativa", JSON.stringify(r.data).slice(0, 160));
check("criar: o domínio vem marcado como não verificado", r.data.company.domain_verified === false);
check("criar: o dono é o único membro e vê o próprio e-mail", r.data.members.length === 1 && r.data.members[0].role === "owner" && r.data.members[0].is_me === true && r.data.members[0].email === ownerA.email);
r = await post(ownerA, "", { name: "Outra Empresa" });
check("criar uma segunda empresa -> 409 (uma por pessoa)", r.status === 409 && sql("SELECT COUNT(*) FROM companies WHERE name='Outra Empresa'") === "0", r.status);
r = await post(ownerB, "", { name: "Empresa Igual", domain: "igual.com.br" });
const B = idOf(r);
check("outra pessoa cria empresa com o MESMO nome e domínio: vale, e são empresas diferentes", r.status === 201 && B && B !== A, `${A} ${B}`);
check("as duas empresas continuam separadas no banco", sql("SELECT COUNT(*) FROM companies WHERE name='Empresa Igual'") === "2");
r = await post(admin, "", { name: "Empresa do Admin" });
check("admin também pode criar empresa", r.status === 201 && r.data.role === "owner", r.status);

// ---- Ver e editar
r = await call(ownerA.cookie, "PUT", "/api/company", { description: "Descrição nova" });
check("dono edita parcialmente (só a descrição)", r.status === 200 && r.data.company.description === "Descrição nova" && r.data.company.name === "Empresa Igual" && r.data.company.domain === "igual.com.br", JSON.stringify(r.data).slice(0, 120));
r = await call(ownerA.cookie, "PUT", "/api/company", { name: "Empresa Igual Ltda", domain: null });
check("dono troca o nome e remove o domínio", r.status === 200 && r.data.company.name === "Empresa Igual Ltda" && r.data.company.domain === null);
r = await call(ownerA.cookie, "PUT", "/api/company", { name: "x" });
check("editar com nome inválido -> 422 e nada muda", r.status === 422 && (await me(ownerA)).data.company.name === "Empresa Igual Ltda", r.status);
r = await call(ownerA.cookie, "PUT", "/api/company", { domain: "ftp://nao.vale" });
check("editar com domínio inválido -> 422", r.status === 422, r.status);
r = await call(free.cookie, "PUT", "/api/company", { name: "Invasão" });
check("quem não tem empresa não edita nada -> 404", r.status === 404, r.status);
check("a empresa B não foi tocada pelas edições da A", (await me(ownerB)).data.company.name === "Empresa Igual" && (await me(ownerB)).data.company.domain === "igual.com.br");

// ---- Membros: adicionar
const add = (u, email) => post(u, "/members", { email });
r = await add(ownerA, memA.email);
check("dono adiciona recrutador por e-mail -> 201 (sem e-mail de convite)", r.status === 201 && r.data.member.user_id === memA.id && r.data.member.role === "recruiter" && r.data.members.length === 2, JSON.stringify(r.data).slice(0, 140));
r = await add(ownerA, memA2.email.toUpperCase());
check("e-mail em maiúsculas também funciona", r.status === 201 && r.data.members.length === 3, r.status);
const generic = [];
for (const [name, email] of [["e-mail que não existe", "ninguem-aqui@example.com"], ["conta de candidato", cand.email], ["conta que já é de outra empresa", ownerB.email], ["a própria conta do dono", ownerA.email], ["quem já é membro", memA.email]]) {
  r = await add(ownerA, email);
  generic.push(r.data?.message);
  check(`adicionar ${name} -> 404`, r.status === 404, r.status);
}
check("todas as falhas têm exatamente a mesma resposta (não revela quais e-mails têm conta)", new Set(generic).size === 1, generic.join(" | "));
for (const bad of ["", "sem-arroba", "a@b", 5, null]) {
  r = await add(ownerA, bad);
  check(`adicionar com e-mail inválido (${JSON.stringify(bad)}) -> 422`, r.status === 422, r.status);
}
r = await add(memA, memA2.email);
check("membro (recrutador) não adiciona ninguém -> 403", r.status === 403, r.status);
r = await add(free, ownerB.email);
check("quem não tem empresa não adiciona -> 404", r.status === 404, r.status);
check("as falhas não criaram vínculo", sql(`SELECT COUNT(*) FROM company_members WHERE company_id=${A}`) === "3");

r = await me(memA);
check("membro vê a empresa, o papel e os nomes dos colegas, mas NENHUM e-mail", r.status === 200 && r.data.role === "recruiter" && r.data.members.length === 3 && r.data.members.every((m) => m.email === undefined) && r.data.company.id === A, JSON.stringify(r.data).slice(0, 150));
r = await me(ownerA);
check("o dono vê os e-mails dos membros", r.data.members.every((m) => typeof m.email === "string"));
r = await me(ownerB);
check("a empresa B não enxerga ninguém da A", r.data.members.length === 1 && r.data.company.id === B);
r = await call(memA.cookie, "PUT", "/api/company", { name: "Golpe" });
check("membro (recrutador) não edita a empresa -> 403", r.status === 403 && (await me(ownerA)).data.company.name === "Empresa Igual Ltda", r.status);

// ---- Status da empresa
r = await post(memA, "/status", { action: "deactivate" });
check("membro não inativa a empresa -> 403", r.status === 403, r.status);
r = await post(ownerA, "/status", { action: "deactivate" });
check("dono inativa -> status Inativa", r.status === 200 && r.data.company.status === "Inativa" && sql(`SELECT status FROM companies WHERE id=${A}`) === "Inativa", r.status);
r = await post(ownerA, "/status", { action: "deactivate" });
check("inativar de novo -> 409", r.status === 409, r.status);
r = await post(ownerA, "/status", { action: "reactivate" });
check("dono reativa -> Ativa", r.status === 200 && r.data.company.status === "Ativa");
for (const bad of [{ action: "delete" }, {}, { action: 1 }, { status: "Inativa" }]) {
  r = await post(ownerA, "/status", bad);
  check(`status da empresa: corpo ${JSON.stringify(bad)} -> 422`, r.status === 422, r.status);
}
check("a empresa B segue Ativa", sql(`SELECT status FROM companies WHERE id=${B}`) === "Ativa");

// ---- Sair, remover, transferir
r = await post(ownerA, "/leave", {});
check("o dono não sai sem transferir -> 409", r.status === 409 && sql(`SELECT COUNT(*) FROM company_members WHERE company_id=${A} AND role='owner'`) === "1", r.status);
r = await post(free, "/leave", {});
check("quem não tem empresa não 'sai' -> 404", r.status === 404, r.status);
r = await post(memA2, "/leave", {});
check("recrutador sai da empresa -> 200 e fica sem empresa", r.status === 200 && r.data.company === null && (await me(memA2)).data.company === null, r.status);
check("quem saiu pode entrar em outra empresa (o dono de B o adiciona)", (await add(ownerB, memA2.email)).status === 201 && (await me(memA2)).data.company.id === B);
r = await post(memA2, "/leave", {});
check("...e sai de novo", r.status === 200);

const rm = (u, id) => call(u.cookie, "DELETE", `/api/company/members/${id}`);
r = await rm(memA, ownerA.id);
check("membro não remove o dono -> 403", r.status === 403, r.status);
r = await rm(ownerA, ownerA.id);
check("o dono não remove a si mesmo -> 404", r.status === 404, r.status);
r = await rm(ownerB, memA.id);
check("dono de OUTRA empresa não remove membro da A -> 404 e o vínculo fica", r.status === 404 && (await me(memA)).data.company.id === A, r.status);
for (const bad of ["abc", "0", "-1", "99999999999", "999999"]) {
  r = await rm(ownerA, bad);
  check(`remover id inválido (${bad}) -> 404`, r.status === 404, r.status);
}
r = await add(ownerA, memA2.email);
check("a pessoa que saiu volta para a A por adição do dono", r.status === 201);
r = await rm(ownerA, memA2.id);
check("dono remove o recrutador -> 200 e ele fica sem empresa", r.status === 200 && r.data.members.length === 2 && (await me(memA2)).data.company === null, r.status);

r = await post(memA, "/transfer", { user_id: ownerA.id });
check("membro não transfere -> 403", r.status === 403, r.status);
for (const [name, body] of [["para si mesmo", { user_id: ownerA.id }], ["para quem é de outra empresa", { user_id: ownerB.id }], ["para quem não existe", { user_id: 999999 }]]) {
  r = await post(ownerA, "/transfer", body);
  check(`transferir ${name} -> 404`, r.status === 404, r.status);
}
for (const bad of [{}, { user_id: "5" }, { user_id: -1 }, { user_id: 1.5 }]) {
  r = await post(ownerA, "/transfer", bad);
  check(`transferir com corpo inválido ${JSON.stringify(bad)} -> 422`, r.status === 422, r.status);
}
r = await post(ownerA, "/transfer", { user_id: memA.id });
check("dono transfere a titularidade -> 200, o novo é dono e o antigo vira recrutador", r.status === 200 && r.data.role === "recruiter" && (await me(memA)).data.role === "owner" && sql(`SELECT COUNT(*) FROM company_members WHERE company_id=${A} AND role='owner'`) === "1");
r = await call(ownerA.cookie, "PUT", "/api/company", { name: "Não pode mais" });
check("o antigo dono já não edita -> 403", r.status === 403, r.status);
r = await call(memA.cookie, "PUT", "/api/company", { name: "Empresa Igual Ltda (nova gestão)" });
check("o novo dono edita", r.status === 200);
r = await post(ownerA, "/leave", {});
check("o antigo dono, agora recrutador, pode sair", r.status === 200 && (await me(ownerA)).data.company === null, r.status);

// ---- Anexar vagas avulsas
const solo = await rec("emp-avulsas");
const mkJob = async (u, title, company) => Number(String((await call(u.cookie, "POST", "/api/my-jobs", { title, company, city: "Natal", state: "RN", work_mode: "remote", employment_type: "full_time", description: "d", url: "" })).data.job.id).replace("employer-", ""));
const j1 = await mkJob(solo, "Zemp avulsa 1", "Nome Digitado Um");
const j2 = await mkJob(solo, "Zemp avulsa 2", "Nome Digitado Dois");
const others = await mkJob(ownerB, "Zemp da outra empresa", "Zemp Outra");
check("antes de ter empresa, as vagas ficam avulsas", sql(`SELECT COUNT(*) FROM employer_jobs WHERE id IN (${j1},${j2}) AND company_id IS NULL`) === "2");
r = await post(solo, "/jobs/attach", { ids: [`employer-${j1}`] });
check("quem não tem empresa não anexa -> 404", r.status === 404, r.status);
await post(solo, "", { name: "Empresa das Avulsas" });
const C = idOf(await me(solo));
r = await post(solo, "/jobs/attach", { ids: [`employer-${j1}`, `employer-${j2}`, `employer-${others}`, `employer-99999`] });
check("anexar: só as avulsas do próprio dono entram (2 de 4)", r.status === 200 && r.data.attached === 2, JSON.stringify(r.data));
check("anexar: as vagas passam a ser da empresa e o nome digitado em cada uma NÃO muda", sql(`SELECT COUNT(*) FROM employer_jobs WHERE id IN (${j1},${j2}) AND company_id=${C}`) === "2" && sql(`SELECT company FROM employer_jobs WHERE id=${j1}`) === "Nome Digitado Um" && sql(`SELECT company FROM employer_jobs WHERE id=${j2}`) === "Nome Digitado Dois");
check("anexar: a vaga de outra empresa não foi tocada", sql(`SELECT IFNULL(company_id,'avulsa') FROM employer_jobs WHERE id=${others}`) !== String(C));
r = await post(solo, "/jobs/attach", { ids: [`employer-${j1}`] });
check("anexar de novo uma que já é da empresa -> 0", r.status === 200 && r.data.attached === 0);
for (const bad of [{}, { ids: [] }, { ids: "employer-1" }, { ids: [1] }, { ids: ["mysql-1"] }, { ids: ["employer-0"] }, { ids: ["employer-1; DROP TABLE users"] }, { ids: Array.from({ length: 201 }, (_, i) => `employer-${i + 1}`) }]) {
  r = await post(solo, "/jobs/attach", bad);
  check(`anexar com corpo inválido (${JSON.stringify(bad).slice(0, 40)}) -> 422`, r.status === 422, r.status);
}

// ---- Limite de tentativas ao adicionar membros
const spammer = await rec("emp-spam");
await post(spammer, "", { name: "Empresa Spam" });
let limited = 0;
for (let i = 0; i < 22; i++) { if ((await add(spammer, `ninguem${i}@example.com`)).status === 429) limited++; }
check("adicionar membros tem limite de tentativas por hora (429)", limited >= 1, limited);

// ---- Registro de mudanças
const ev = events(A);
check("o registro da empresa A tem create, update, add, deactivate, reactivate, leave, remove e transfer, com autor e alvo",
  ["create", "update", "add", "deactivate", "reactivate", "leave", "remove", "transfer"].every((a) => ev.some((e) => e.startsWith(`${a}|`))) && ev[0] === `create|${ownerA.id}|-`, ev.join(" ; "));
check("o registro da empresa B não mistura eventos da A", events(B).every((e) => !e.includes(`|${memA.id}`)) && events(B).length >= 2);

for (const id of [A, B, C]) sql(`DELETE FROM companies WHERE id=${id}`);
sql("DELETE FROM companies WHERE name IN ('Empresa do Admin','Empresa Spam')");
sql("DELETE FROM employer_jobs WHERE title LIKE 'Zemp%'");
summary();
