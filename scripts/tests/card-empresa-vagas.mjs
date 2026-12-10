// Empresa e membros (etapa 3): quem gerencia cada vaga. Vaga de empresa = membros da empresa; vaga avulsa = só o responsável.
// Inclui o que acontece com o acesso na hora em que alguém sai ou é removido. Banco TEMPORÁRIO.
import { call, check, signup, sql, summary, waitServer } from "./helpers.mjs";

await waitServer();
const rec = async (tag, r = "recruiter") => { const u = await signup(tag); sql(`UPDATE users SET role='${r}' WHERE id=${Number(u.id)}`); return u; };
const ownerA = await rec("ev-a-dono");
const memA = await rec("ev-a-membro");
const memA2 = await rec("ev-a-membro2");
const memA3 = await rec("ev-a-membro3");   // já tinha vaga avulsa antes de entrar
const ownerB = await rec("ev-b-dono");
const free = await rec("ev-livre");        // recrutador sem empresa
const admin = await rec("ev-admin", "admin");
const cand = await signup("ev-candidato");

const company = (u, body) => call(u.cookie, "POST", "/api/company", body);
const job = (u, id) => `/api/my-jobs/employer-${id}`;
const mk = async (u, title, companyText = "Nome Digitado") => {
  const r = await call(u.cookie, "POST", "/api/my-jobs", { title, company: companyText, city: "Natal", state: "RN", work_mode: "remote", employment_type: "full_time", description: "Descrição", url: "" });
  if (r.status !== 201) throw new Error(`criar vaga falhou: ${r.status}`);
  return { id: Number(String(r.data.job.id).replace("employer-", "")), data: r.data.job };
};
const listIds = async (u) => ((await call(u.cookie, "GET", "/api/my-jobs")).data.jobs || []).map((j) => j.id);
const statusOf = (id) => sql(`SELECT status FROM employer_jobs WHERE id=${id}`);
const titleOf = (id) => sql(`SELECT title FROM employer_jobs WHERE id=${id}`);
const rowOf = (id) => sql(`SELECT CONCAT_WS('|', IFNULL(company_id,'-'), user_id) FROM employer_jobs WHERE id=${id}`);

// Vaga avulsa de memA3, criada ANTES de ele ter empresa
const soloOfA3 = await mk(memA3, "Zev avulsa do A3", "Digitada Antes");
const soloFree = await mk(free, "Zev avulsa da livre");

await company(ownerA, { name: "Empresa A" });
const A = Number(sql(`SELECT company_id FROM company_members WHERE user_id=${ownerA.id}`));
await company(ownerB, { name: "Empresa B" });
const B = Number(sql(`SELECT company_id FROM company_members WHERE user_id=${ownerB.id}`));
for (const u of [memA, memA2, memA3]) await call(ownerA.cookie, "POST", "/api/company/members", { email: u.email });
check("preparo: A tem 4 membros e B tem 1", sql(`SELECT COUNT(*) FROM company_members WHERE company_id=${A}`) === "4" && sql(`SELECT COUNT(*) FROM company_members WHERE company_id=${B}`) === "1");

// ---- Vaga nova de membro entra na empresa
const jA = await mk(memA, "Zev vaga do A (criada por membro)", "Nome Que o Membro Digitou");
check("vaga nova de membro entra automaticamente na empresa", rowOf(jA.id) === `${A}|${memA.id}` && jA.data.company_id === A && jA.data.scope === "company", rowOf(jA.id));
check("o nome de empresa digitado na vaga é mantido (não vira o nome da empresa)", sql(`SELECT company FROM employer_jobs WHERE id=${jA.id}`) === "Nome Que o Membro Digitou" && jA.data.company === "Nome Que o Membro Digitou");
check("o painel recebe o nome do responsável", jA.data.responsible_name === "Teste ev-a-membro", jA.data.responsible_name);
const jOwner = await mk(ownerA, "Zev vaga do A (criada pelo dono)");
const jB = await mk(ownerB, "Zev vaga do B");
check("vaga do dono também entra na empresa", rowOf(jOwner.id) === `${A}|${ownerA.id}`);
check("vaga de B entra em B", rowOf(jB.id).startsWith(`${B}|`));
const jFree = await mk(free, "Zev vaga nova da livre");
check("quem não tem empresa cria vaga avulsa (company_id vazio)", rowOf(jFree.id) === `-|${free.id}` && jFree.data.scope === "personal" && jFree.data.responsible_name === null);

// ---- Listagem: empresa + as próprias avulsas
let ids = await listIds(memA);
check("membro lista as vagas da empresa (de todos os membros)", ids.includes(`employer-${jA.id}`) && ids.includes(`employer-${jOwner.id}`), ids.join(","));
check("membro não lista vagas de outra empresa nem avulsas de outras pessoas", !ids.includes(`employer-${jB.id}`) && !ids.includes(`employer-${soloOfA3.id}`) && !ids.includes(`employer-${soloFree.id}`));
ids = await listIds(memA3);
check("quem tinha vaga avulsa antes de entrar continua vendo a avulsa e vê as da empresa", ids.includes(`employer-${soloOfA3.id}`) && ids.includes(`employer-${jA.id}`) && ids.includes(`employer-${jOwner.id}`));
check("a avulsa continua avulsa depois de entrar na empresa", rowOf(soloOfA3.id) === `-|${memA3.id}`);
ids = await listIds(ownerA);
check("o dono não vê a avulsa de um membro (continua sendo só dele)", !ids.includes(`employer-${soloOfA3.id}`));
ids = await listIds(ownerB);
check("outra empresa vê só a dela", ids.includes(`employer-${jB.id}`) && !ids.includes(`employer-${jA.id}`) && !ids.includes(`employer-${jOwner.id}`) && ids.length === 1, ids.join(","));
ids = await listIds(free);
check("quem não tem empresa vê só as próprias avulsas", ids.length === 2 && ids.includes(`employer-${soloFree.id}`) && ids.includes(`employer-${jFree.id}`), ids.join(","));

// ---- Membros da mesma empresa gerenciam as vagas dela
let r = await call(memA2.cookie, "GET", job(memA2, jA.id));
check("outro membro abre a vaga criada por um colega", r.status === 200 && r.data.job.id === `employer-${jA.id}`, r.status);
r = await call(memA2.cookie, "PUT", job(memA2, jA.id), { title: "Zev vaga do A (editada pelo colega)" });
check("outro membro edita a vaga do colega", r.status === 200 && titleOf(jA.id) === "Zev vaga do A (editada pelo colega)", r.status);
check("editar não troca a empresa nem o responsável da vaga", rowOf(jA.id) === `${A}|${memA.id}`);
check("editar não troca o nome digitado na vaga", sql(`SELECT company FROM employer_jobs WHERE id=${jA.id}`) === "Nome Que o Membro Digitou");
r = await call(memA2.cookie, "POST", `${job(memA2, jA.id)}/status`, { action: "pause" });
check("outro membro pausa a vaga do colega", r.status === 200 && statusOf(jA.id) === "Pausada", r.status);
check("o registro de status guarda quem pausou (o colega, não o responsável)", sql(`SELECT CONCAT(actor_user_id,'|',actor_role) FROM employer_job_status_events WHERE job_id=${jA.id} ORDER BY id DESC LIMIT 1`) === `${memA2.id}|recruiter`);
r = await call(ownerA.cookie, "POST", `${job(ownerA, jA.id)}/status`, { action: "reactivate" });
check("o dono reativa", r.status === 200 && statusOf(jA.id) === "Ativa");
r = await call(memA.cookie, "DELETE", job(memA, jOwner.id));
check("membro arquiva (Excluir) vaga do dono", r.status === 200 && statusOf(jOwner.id) === "Arquivada", r.status);
await call(ownerA.cookie, "POST", `${job(ownerA, jOwner.id)}/status`, { action: "restore" });
await call(ownerA.cookie, "POST", `${job(ownerA, jOwner.id)}/status`, { action: "reactivate" });

// ---- Quem é de outra empresa (ou de nenhuma) não vê nem altera nada
const target = jA.id;
const before = { title: titleOf(target), status: statusOf(target), row: rowOf(target) };
for (const [name, user, expected] of [["dono de outra empresa", ownerB, 404], ["recrutador sem empresa", free, 404], ["candidato", cand, 403]]) {
  const get = await call(user.cookie, "GET", job(user, target));
  const put = await call(user.cookie, "PUT", job(user, target), { title: "INVASÃO" });
  const st = await call(user.cookie, "POST", `${job(user, target)}/status`, { action: "archive" });
  const del = await call(user.cookie, "DELETE", job(user, target));
  check(`${name}: ver, editar, mudar status e excluir -> ${expected}`, [get, put, st, del].every((x) => x.status === expected), [get, put, st, del].map((x) => x.status).join(","));
}
check("nenhuma tentativa de fora mudou título, status, empresa ou responsável", titleOf(target) === before.title && statusOf(target) === before.status && rowOf(target) === before.row);
r = await call(null, "GET", job(null, target));
check("sem login -> 401", r.status === 401, r.status);
r = await call(memA.cookie, "GET", job(memA, soloOfA3.id));
check("membro da empresa não vê a vaga AVULSA de um colega", r.status === 404, r.status);
r = await call(memA.cookie, "PUT", job(memA, soloOfA3.id), { title: "INVASÃO" });
check("...nem edita", r.status === 404 && titleOf(soloOfA3.id) === "Zev avulsa do A3");
r = await call(ownerA.cookie, "POST", `${job(ownerA, soloOfA3.id)}/status`, { action: "pause" });
check("...nem o dono da empresa muda o status dela", r.status === 404 && statusOf(soloOfA3.id) === "Ativa", r.status);
r = await call(memA3.cookie, "PUT", job(memA3, soloOfA3.id), { title: "Zev avulsa do A3 (editada)" });
check("o responsável edita a própria avulsa mesmo estando numa empresa", r.status === 200 && titleOf(soloOfA3.id) === "Zev avulsa do A3 (editada)");
r = await call(admin.cookie, "POST", `${job(admin, target)}/status`, { action: "pause" });
check("admin continua mudando o status de qualquer vaga", r.status === 200 && statusOf(target) === "Pausada", r.status);
await call(admin.cookie, "POST", `${job(admin, target)}/status`, { action: "reactivate" });
r = await call(admin.cookie, "GET", job(admin, target));
check("...mas admin não abre nem edita a vaga como se fosse da empresa (404)", r.status === 404, r.status);
r = await call(admin.cookie, "PUT", job(admin, target), { title: "INVASÃO" });
check("...editar -> 404", r.status === 404 && titleOf(target) === before.title);

// ---- Sair da empresa: o acesso some na hora e o responsável passa ao dono
const jLeave = await mk(memA, "Zev vaga de quem vai sair");
check("antes de sair: o responsável é quem criou", rowOf(jLeave.id) === `${A}|${memA.id}`);
r = await call(memA.cookie, "GET", job(memA, jLeave.id));
check("antes de sair: ele gerencia a vaga", r.status === 200);
r = await call(memA.cookie, "POST", "/api/company/leave", {});
check("sair da empresa -> 200", r.status === 200, r.status);
check("o responsável pela vaga passou ao dono, na mesma operação", rowOf(jLeave.id) === `${A}|${ownerA.id}`, rowOf(jLeave.id));
const leaveChecks = async (label, user, jobId, before) => {
  const get = await call(user.cookie, "GET", job(user, jobId));
  const put = await call(user.cookie, "PUT", job(user, jobId), { title: "DEPOIS DE SAIR" });
  const st = await call(user.cookie, "POST", `${job(user, jobId)}/status`, { action: "pause" });
  const del = await call(user.cookie, "DELETE", job(user, jobId));
  check(`${label}: ver, editar, mudar status e excluir -> 404`, [get, put, st, del].every((x) => x.status === 404), [get, put, st, del].map((x) => x.status).join(","));
  check(`${label}: a vaga não mudou`, titleOf(jobId) === before.title && statusOf(jobId) === before.status);
  check(`${label}: a vaga não aparece mais na lista dele`, !(await listIds(user)).includes(`employer-${jobId}`));
};
await leaveChecks("depois de sair", memA, jLeave.id, { title: "Zev vaga de quem vai sair", status: "Ativa" });
// Mesmo que o user_id ainda apontasse para ele, só a avulsa dá acesso por user_id:
sql(`UPDATE employer_jobs SET user_id=${memA.id} WHERE id=${jLeave.id}`);
await leaveChecks("mesmo com o user_id ainda apontando para quem saiu", memA, jLeave.id, { title: "Zev vaga de quem vai sair", status: "Ativa" });
sql(`UPDATE employer_jobs SET user_id=${ownerA.id} WHERE id=${jLeave.id}`);
check("a empresa continua gerenciando a vaga (dono abre e edita)", (await call(ownerA.cookie, "GET", job(ownerA, jLeave.id))).status === 200 && (await call(memA2.cookie, "PUT", job(memA2, jLeave.id), { title: "Zev vaga de quem saiu (editada pela empresa)" })).status === 200);
r = await call(memA.cookie, "POST", "/api/my-jobs", { title: "Zev nova depois de sair", company: "X", city: "Natal", state: "RN", work_mode: "remote", description: "d", url: "" });
check("depois de sair, vaga nova dele é avulsa", r.status === 201 && r.data.job.company_id === null && r.data.job.scope === "personal", JSON.stringify(r.data.job?.company_id));

// ---- Ser removido pelo dono: mesma regra
const jRemoved = await mk(memA2, "Zev vaga de quem será removido");
const jRemoved2 = await mk(memA2, "Zev outra vaga de quem será removido");
r = await call(ownerA.cookie, "DELETE", `/api/company/members/${memA2.id}`);
check("dono remove o recrutador -> 200", r.status === 200, r.status);
check("as vagas que ele respondia passaram ao dono", rowOf(jRemoved.id) === `${A}|${ownerA.id}` && rowOf(jRemoved2.id) === `${A}|${ownerA.id}`);
await leaveChecks("depois de removido (1ª vaga)", memA2, jRemoved.id, { title: "Zev vaga de quem será removido", status: "Ativa" });
sql(`UPDATE employer_jobs SET user_id=${memA2.id} WHERE id=${jRemoved2.id}`);
await leaveChecks("removido, com user_id ainda apontando para ele (2ª vaga)", memA2, jRemoved2.id, { title: "Zev outra vaga de quem será removido", status: "Ativa" });
sql(`UPDATE employer_jobs SET user_id=${ownerA.id} WHERE id=${jRemoved2.id}`);

// ---- Quem sai e entra em outra empresa não leva nada junto
await call(ownerB.cookie, "POST", "/api/company/members", { email: memA.email });
const jInB = await mk(memA, "Zev vaga criada já em B");
check("em B, a vaga nova vai para B", rowOf(jInB.id).startsWith(`${B}|`));
r = await call(memA.cookie, "GET", job(memA, jA.id));
check("quem trocou para B não vê vaga da A", r.status === 404, r.status);
check("...e a A não vê a vaga de B", (await call(ownerA.cookie, "GET", job(ownerA, jInB.id))).status === 404);

// ---- A vaga avulsa de quem saiu continua sendo dele
await call(memA3.cookie, "POST", "/api/company/leave", {});
r = await call(memA3.cookie, "GET", job(memA3, soloOfA3.id));
check("a avulsa de quem saiu continua dele", r.status === 200 && rowOf(soloOfA3.id) === `-|${memA3.id}`);

// ---- Corrida: remover enquanto o membro edita e muda status
const jRace = await mk(ownerA, "Zev corrida");
await call(ownerA.cookie, "POST", "/api/company/members", { email: memA2.email });
const results = await Promise.all([
  call(ownerA.cookie, "DELETE", `/api/company/members/${memA2.id}`),
  ...Array.from({ length: 4 }, () => call(memA2.cookie, "PUT", job(memA2, jRace.id), { title: "Zev corrida (editada)" })),
  ...Array.from({ length: 4 }, () => call(memA2.cookie, "POST", `${job(memA2, jRace.id)}/status`, { action: "pause" })),
]);
check("remoção simultânea com edições e mudanças de status: nenhum erro 500", results.every((x) => x.status !== 500), results.map((x) => x.status).join(","));
r = await call(memA2.cookie, "GET", job(memA2, jRace.id));
check("terminada a corrida, o removido não acessa mais a vaga", r.status === 404, r.status);
check("...e a vaga fica consistente (um estado válido, da empresa, responsável = dono)", ["Ativa", "Pausada"].includes(statusOf(jRace.id)) && rowOf(jRace.id).startsWith(`${A}|`), rowOf(jRace.id) + " " + statusOf(jRace.id));

for (const id of [A, B]) sql(`DELETE FROM companies WHERE id=${id}`);
sql("DELETE FROM employer_jobs WHERE title LIKE 'Zev%'");
summary();
