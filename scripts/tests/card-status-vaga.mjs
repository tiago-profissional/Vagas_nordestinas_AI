// Pausar e arquivar vaga de recrutador (Ativa / Pausada / Arquivada). Banco TEMPORÁRIO.
// Cobre: permissões, transições, registro de cada mudança, sumiço da busca/detalhe/link/comparação/
// recomendações, histórico de quem salvou ou se candidatou ("Vaga encerrada") e exclusão da conta.
import { call, check, signup, sql, summary, waitServer } from "./helpers.mjs";

await waitServer();
sql("DELETE FROM employer_jobs WHERE company LIKE 'Zstatus%'");

const become = (user, role) => sql(`UPDATE users SET role='${role}' WHERE id=${Number(user.id)}`);
const owner = await signup("status-dono"); become(owner, "recruiter");
const other = await signup("status-outro"); become(other, "recruiter");
const admin = await signup("status-admin"); become(admin, "admin");
const plain = await signup("status-candidato"); // role candidate
const cand = await signup("status-candidato2");

const create = async (title, user = owner) => {
  const r = await call(user.cookie, "POST", "/api/my-jobs", {
    title, company: "Zstatus Recrutadora", city: "Natal", state: "RN", work_mode: "remote", employment_type: "full_time",
    description: "Precisamos de React, Python e SQL.", url: "",
  });
  if (r.status !== 201) throw new Error(`criar vaga falhou: HTTP ${r.status}`);
  return Number(String(r.data.job.id).replace("employer-", ""));
};
const statusOf = (id) => sql(`SELECT status FROM employer_jobs WHERE id=${id}`);
const events = (id) => sql(`SELECT CONCAT_WS('|', action, from_status, to_status, actor_role, IFNULL(actor_user_id,'-')) FROM employer_job_status_events WHERE job_id=${id} ORDER BY id`).split(/\r?\n/).filter(Boolean);
const act = (user, id, action) => call(user.cookie, "POST", `/api/my-jobs/employer-${id}/status`, { action });

// ---- Visibilidade pública, conferida em todos os caminhos
const get = (q) => call(null, "GET", `/portal/api/database-jobs?${q}`);
const meta = (html, key) => html.match(new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)"`))?.[1] || "";
const page = (id) => call(null, "GET", `/portal/jobs/recruiter-${id}`, undefined, { Accept: "text/html", "User-Agent": "facebookexternalhit/1.1" });

const profile = JSON.stringify({
  name: "Teste", email: "", phone: "", location: "Recife", summary: "", totalExperience: "2 anos",
  skills: ["React", "Python", "SQL"], languages: [], experience: [], education: [], projects: [],
});
sql(`INSERT INTO portal_resumes (user_id, version, original_name, stored_name, file_kind, status, profile_json, confirmed_json, confirmed_at, confirmed_revision)
     VALUES (${cand.id}, 1, 'a.docx', 'x', 'docx', 'completed', '${profile}', '${profile}', NOW(), 1)`);
const resumeId = sql(`SELECT id FROM portal_resumes WHERE user_id = ${cand.id}`);

async function visibility(id) {
  const out = {};
  let r = await get("search=Zstatus"); out.lista = (r.data.jobs || []).some((j) => j.id === `recruiter-${id}`);
  out.contagemBate = r.data.totalCount === (r.data.jobs || []).length;
  r = await get(`id=recruiter-${id}`); out.detalhe = r.status === 200 && (r.data.jobs || []).length === 1;
  r = await page(id); out.compartilhado = meta(r.text, "og:title").startsWith("Zstatus");
  r = await call(cand.cookie, "GET", "/api/compare?q=Zstatus"); out.recomendacao = (r.data.jobs || []).some((j) => j.job.id === `recruiter-${id}`);
  r = await call(cand.cookie, "GET", `/api/compare/recruiter-${id}`); out.evidencias = r.status === 200;
  r = await call(cand.cookie, "POST", `/api/resumes/${resumeId}/compare/recruiter-${id}`, {}); out.comparacao = r.status === 200;
  return out;
}
const allOf = (v) => Object.entries(v).filter(([k]) => k !== "contagemBate").every(([, x]) => x === true);
const noneOf = (v) => Object.entries(v).filter(([k]) => k !== "contagemBate").every(([, x]) => x === false);

const id = await create("Zstatus Vaga principal");
let v = await visibility(id);
check("ativa: aparece na busca, detalhe, link compartilhado, evidências, comparação e recomendações", allOf(v), JSON.stringify(v));

// ---- Pausar
let r = await act(owner, id, "pause");
check("dono pausa -> 200 e status Pausada", r.status === 200 && r.data.job?.status === "Pausada" && statusOf(id) === "Pausada", r.status);
v = await visibility(id);
check("pausada: some da busca, detalhe, link, evidências, comparação e recomendações", noneOf(v), JSON.stringify(v));
check("pausada: a contagem da busca continua batendo com a lista", v.contagemBate);
r = await call(owner.cookie, "GET", "/api/my-jobs");
check("pausada: o dono continua vendo na lista dele, com o status", r.data.jobs.find((j) => j.id === `employer-${id}`)?.status === "Pausada");
r = await call(owner.cookie, "GET", `/api/my-jobs/employer-${id}`);
check("pausada: o dono abre o detalhe privado", r.status === 200 && r.data.job.status === "Pausada");

// ---- Reativar
r = await act(owner, id, "reactivate");
check("dono reativa -> 200 e status Ativa", r.status === 200 && r.data.job?.status === "Ativa" && statusOf(id) === "Ativa");
v = await visibility(id);
check("reativada: volta a aparecer em todos os caminhos", allOf(v), JSON.stringify(v));

// ---- Arquivar e restaurar
r = await act(owner, id, "archive");
check("dono arquiva -> 200 e status Arquivada", r.status === 200 && r.data.job?.status === "Arquivada" && statusOf(id) === "Arquivada");
v = await visibility(id);
check("arquivada: some de todos os caminhos", noneOf(v), JSON.stringify(v));
r = await act(owner, id, "restore");
check("restaurar volta como Pausada", r.status === 200 && r.data.job?.status === "Pausada" && statusOf(id) === "Pausada");
v = await visibility(id);
check("restaurada (Pausada): continua fora da busca", noneOf(v), JSON.stringify(v));
r = await act(owner, id, "reactivate");
check("restaurada e reativada: volta a aparecer", r.status === 200 && allOf(await visibility(id)));

// ---- Transições inválidas e entradas inválidas
r = await act(owner, id, "reactivate");
check("reativar vaga já ativa -> 409", r.status === 409 && /Ativa/.test(r.data.message), r.status);
r = await act(owner, id, "restore");
check("restaurar vaga ativa -> 409", r.status === 409, r.status);
await act(owner, id, "archive");
r = await act(owner, id, "pause");
check("pausar vaga arquivada -> 409", r.status === 409, r.status);
r = await act(owner, id, "archive");
check("arquivar vaga já arquivada -> 409", r.status === 409, r.status);
r = await act(owner, id, "reactivate");
check("reativar vaga arquivada (sem restaurar antes) -> 409", r.status === 409 && statusOf(id) === "Arquivada", r.status);
for (const [name, body] of [["ação desconhecida", { action: "delete" }], ["sem ação", {}], ["ação em maiúsculas", { action: "PAUSE" }], ["status em vez de ação", { status: "Ativa" }], ["ação numérica", { action: 1 }], ["lista", []]]) {
  r = await call(owner.cookie, "POST", `/api/my-jobs/employer-${id}/status`, body);
  check(`status: ${name} -> 422`, r.status === 422, r.status);
}
r = await call(owner.cookie, "POST", `/api/my-jobs/employer-${id}/status`, "não é json");
check("status: corpo que não é JSON -> 400", r.status === 400, r.status);
for (const bad of ["employer-0", "employer-abc", "recruiter-1", "1", "employer-99999999999", "employer-999999"]) {
  r = await call(owner.cookie, "POST", `/api/my-jobs/${bad}/status`, { action: "pause" });
  check(`status: id ${bad} -> 404`, r.status === 404, r.status);
}
check("nenhuma tentativa inválida mudou o status ou o registro", statusOf(id) === "Arquivada");
await act(owner, id, "restore");
await act(owner, id, "reactivate");

// ---- Permissões
const id2 = await create("Zstatus Vaga do dono");
r = await call(null, "POST", `/api/my-jobs/employer-${id2}/status`, { action: "pause" });
check("sem login -> 401", r.status === 401, r.status);
r = await act(plain, id2, "pause");
check("candidato (sem papel de recrutador) -> 403", r.status === 403 && statusOf(id2) === "Ativa", r.status);
r = await act(other, id2, "pause");
check("outro recrutador -> 404 e a vaga não muda", r.status === 404 && statusOf(id2) === "Ativa", r.status);
r = await call(other.cookie, "DELETE", `/api/my-jobs/employer-${id2}`);
check("outro recrutador não arquiva pelo Excluir -> 404", r.status === 404 && statusOf(id2) === "Ativa", r.status);
check("nenhuma tentativa negada deixou registro", events(id2).length === 0, events(id2).join(","));
r = await act(admin, id2, "pause");
check("admin pausa a vaga de outra pessoa -> 200", r.status === 200 && statusOf(id2) === "Pausada", r.status);
check("o registro mostra o admin como autor", events(id2).length === 1 && events(id2)[0] === `pause|Ativa|Pausada|admin|${admin.id}`, events(id2).join(","));
r = await act(owner, id2, "reactivate");
check("o dono reativa o que o admin pausou", r.status === 200 && statusOf(id2) === "Ativa");
r = await call(admin.cookie, "DELETE", `/api/my-jobs/employer-${id2}`);
check("admin também arquiva pelo Excluir", r.status === 200 && statusOf(id2) === "Arquivada", r.status);
await act(admin, id2, "restore");
r = await act(admin, 99999999, "pause");
check("admin em vaga que não existe -> 404", r.status === 404, r.status);

// ---- Registro de cada mudança
const expected = [
  `pause|Ativa|Pausada|recruiter|${owner.id}`, `reactivate|Pausada|Ativa|recruiter|${owner.id}`,
  `archive|Ativa|Arquivada|recruiter|${owner.id}`, `restore|Arquivada|Pausada|recruiter|${owner.id}`,
  `reactivate|Pausada|Ativa|recruiter|${owner.id}`,
  `archive|Ativa|Arquivada|recruiter|${owner.id}`, `restore|Arquivada|Pausada|recruiter|${owner.id}`,
  `reactivate|Pausada|Ativa|recruiter|${owner.id}`,
];
check("cada mudança bem-sucedida ficou registrada, na ordem, com autor", JSON.stringify(events(id)) === JSON.stringify(expected), `esperado: ${expected.join(" ; ")}  | veio: ${events(id).join(" ; ")}`);
check("o registro tem data", sql(`SELECT COUNT(*) FROM employer_job_status_events WHERE job_id=${id} AND created_at IS NOT NULL`) === String(expected.length));

// ---- Excluir arquiva (não apaga a linha)
const id3 = await create("Zstatus Vaga para excluir");
r = await call(owner.cookie, "DELETE", `/api/my-jobs/employer-${id3}`);
check("Excluir arquiva: 200 e a linha continua no banco como Arquivada", r.status === 200 && statusOf(id3) === "Arquivada" && r.data.job?.status === "Arquivada" && /arquivada/i.test(r.data.message), r.status);
check("Excluir registrou a mudança", events(id3).join() === `archive|Ativa|Arquivada|recruiter|${owner.id}`, events(id3).join());
r = await call(owner.cookie, "DELETE", `/api/my-jobs/employer-${id3}`);
check("Excluir de novo uma vaga já arquivada não dá erro e não duplica o registro", r.status === 200 && events(id3).length === 1, r.status);
check("vaga excluída (arquivada) some da busca", !(await get("search=Zstatus")).data.jobs.some((j) => j.id === `recruiter-${id3}`));
r = await call(owner.cookie, "PUT", `/api/my-jobs/employer-${id3}`, { title: "Zstatus Vaga para excluir (editada)" });
check("editar vaga arquivada não muda o status", r.status === 200 && statusOf(id3) === "Arquivada", r.status);

// ---- Quem salvou, abriu ou se candidatou continua vendo, marcado como "Vaga encerrada"
const idH = await create("Zstatus Vaga do histórico");
const snap = { job_id: `recruiter-${idH}`, job_source: "recruiter", job_title: "Zstatus Vaga do histórico", company: "Zstatus Recrutadora", location: "Natal, RN", apply_url: "" };
const idC = await create("Zstatus Vaga coletada-like"); // outra vaga ativa: não pode ser marcada
const snapOpen = { ...snap, job_id: `recruiter-${idC}`, job_title: "Zstatus Vaga que segue aberta" };
const snapCollected = { job_id: "mysql-1", job_source: "mysql", job_title: "Zstatus coletada", company: "X", location: "Recife", apply_url: "https://exemplo.test/x" };
await call(cand.cookie, "PUT", "/api/consents", { type: "history", granted: true });
for (const s of [snap, snapOpen, snapCollected]) {
  await call(cand.cookie, "POST", "/api/saved-jobs", s);
  await call(cand.cookie, "POST", "/api/applications", s);
  await call(cand.cookie, "POST", "/api/job-views", s);
}
const lists = async () => ({
  saved: (await call(cand.cookie, "GET", "/api/saved-jobs")).data.saved_jobs,
  apps: (await call(cand.cookie, "GET", "/api/applications")).data.applications,
  views: (await call(cand.cookie, "GET", "/api/job-views")).data.views,
});
const closedOf = (items, jobId) => items.find((x) => x.job_id === jobId)?.job_closed;
let L = await lists();
check("vaga ativa: salvos, candidaturas e histórico mostram job_closed=false", [L.saved, L.apps, L.views].every((l) => closedOf(l, snap.job_id) === false));
const checkClosed = async (when) => {
  L = await lists();
  check(`vaga ${when}: continua nos salvos, candidaturas e histórico, marcada como encerrada`, [L.saved, L.apps, L.views].every((l) => closedOf(l, snap.job_id) === true), JSON.stringify([L.saved.length, L.apps.length, L.views.length]));
  check(`vaga ${when}: outra vaga de recrutador ainda ativa NÃO é marcada`, [L.saved, L.apps, L.views].every((l) => closedOf(l, snapOpen.job_id) === false));
  check(`vaga ${when}: vaga coletada nunca é marcada por esta regra`, [L.saved, L.apps, L.views].every((l) => closedOf(l, snapCollected.job_id) === false));
  check(`vaga ${when}: o retrato (título, empresa) fica intacto`, L.saved.find((x) => x.job_id === snap.job_id)?.title === snap.job_title && L.apps.find((x) => x.job_id === snap.job_id)?.company === snap.company);
};
await act(owner, idH, "pause");
await checkClosed("pausada");
await act(owner, idH, "archive");
await checkClosed("arquivada");
const app = L.apps.find((x) => x.job_id === snap.job_id);
r = await call(cand.cookie, "GET", `/api/applications/${app.id}`);
check("detalhe da candidatura também informa job_closed", r.status === 200 && r.data.application.job_closed === true, r.status);
r = await call(cand.cookie, "PATCH", `/api/applications/${app.id}`, { note: "anotação depois que a vaga fechou" });
check("mudar a candidatura não apaga o aviso de vaga encerrada", r.status === 200 && r.data.application.job_closed === true, r.status);
r = await call(plain.cookie, "GET", "/api/saved-jobs");
check("o aviso não vaza para outro usuário (lista vazia)", r.status === 200 && r.data.saved_jobs.length === 0);
await act(owner, idH, "restore"); await act(owner, idH, "reactivate");
L = await lists();
check("vaga reativada: job_closed volta a false", [L.saved, L.apps, L.views].every((l) => closedOf(l, snap.job_id) === false));
sql(`DELETE FROM employer_jobs WHERE id=${idH}`);
L = await lists();
check("vaga apagada do banco: o registro continua e fica marcado como encerrado", [L.saved, L.apps, L.views].every((l) => closedOf(l, snap.job_id) === true));

// ---- Sem a tabela do registro, não muda sem registrar (503) e nada muda
sql("RENAME TABLE employer_job_status_events TO employer_job_status_events_off");
try {
  const idM = await create("Zstatus Vaga sem registro");
  r = await act(owner, idM, "pause");
  check("sem a tabela de registro: 503 e o status não muda", r.status === 503 && statusOf(idM) === "Ativa", r.status);
  r = await call(owner.cookie, "DELETE", `/api/my-jobs/employer-${idM}`);
  check("sem a tabela de registro: Excluir também recusa (503) e a vaga segue ativa", r.status === 503 && statusOf(idM) === "Ativa", r.status);
} finally {
  sql("RENAME TABLE employer_job_status_events_off TO employer_job_status_events");
}

// ---- Excluir a conta apaga tudo de verdade (vagas e registro)
const doomed = await signup("status-conta"); become(doomed, "recruiter");
const idD = await create("Zstatus Vaga de conta que será excluída", doomed);
await act(doomed, idD, "pause");
check("antes de excluir a conta há vaga e registro", sql(`SELECT COUNT(*) FROM employer_jobs WHERE id=${idD}`) === "1" && events(idD).length === 1);
r = await call(doomed.cookie, "DELETE", "/api/users/account");
check("excluir a conta -> 200", r.status === 200, r.status);
check("excluir a conta apaga as vagas de verdade (não só arquiva)", sql(`SELECT COUNT(*) FROM employer_jobs WHERE user_id=${Number(doomed.id)}`) === "0");
check("excluir a conta apaga o registro de status junto", sql(`SELECT COUNT(*) FROM employer_job_status_events WHERE job_id=${idD}`) === "0");
const idE = await create("Zstatus Vaga criada por quem some", owner);
await act(admin, idE, "pause");
const adminId = Number(admin.id);
sql(`DELETE FROM users WHERE id=${adminId}`);
check("se o admin que mudou o status for apagado, o registro fica sem autor (não some)", sql(`SELECT COUNT(*) FROM employer_job_status_events WHERE job_id=${idE} AND actor_user_id IS NULL`) === "1");

sql("DELETE FROM employer_jobs WHERE company LIKE 'Zstatus%'");
summary();
