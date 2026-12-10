// Empresa e membros (etapa 4): o que acontece com a empresa e as vagas quando alguém exclui a conta. Banco TEMPORÁRIO.
import { call, check, signup, sql, summary, waitServer } from "./helpers.mjs";

await waitServer();
const rec = async (tag, r = "recruiter") => { const u = await signup(tag); sql(`UPDATE users SET role='${r}' WHERE id=${Number(u.id)}`); return u; };
const mkCompany = async (owner, name) => { await call(owner.cookie, "POST", "/api/company", { name }); return Number(sql(`SELECT company_id FROM company_members WHERE user_id=${owner.id}`)); };
const addTo = (owner, u) => call(owner.cookie, "POST", "/api/company/members", { email: u.email });
const mk = async (u, title, text = "Nome Digitado") => {
  const r = await call(u.cookie, "POST", "/api/my-jobs", { title, company: text, city: "Natal", state: "RN", work_mode: "remote", employment_type: "full_time", description: "d", url: "" });
  return Number(String(r.data.job.id).replace("employer-", ""));
};
const count = (q) => Number(sql(q));
const rowOf = (id) => sql(`SELECT CONCAT_WS('|', IFNULL(company_id,'-'), user_id) FROM employer_jobs WHERE id=${id}`);
const del = (u) => call(u.cookie, "DELETE", "/api/users/account");
const exists = (u) => count(`SELECT COUNT(*) FROM users WHERE id=${u.id}`) === 1;
const ageMember = (companyId, u, daysAgo) => sql(`UPDATE company_members SET created_at = DATE_SUB(NOW(), INTERVAL ${daysAgo} DAY) WHERE company_id=${companyId} AND user_id=${u.id}`);

// ---------- 1) Recrutador MEMBRO exclui a conta
{
  const owner = await rec("ec1-dono"), m1 = await rec("ec1-membro"), m2 = await rec("ec1-membro2");
  const solo = await mk(m1, "Zec1 avulsa do membro (antes de entrar)");
  const C = await mkCompany(owner, "Zec1 Empresa");
  await addTo(owner, m1); await addTo(owner, m2);
  const j1 = await mk(m1, "Zec1 vaga da empresa criada pelo membro");
  const j2 = await mk(owner, "Zec1 vaga da empresa criada pelo dono");
  const cand = await signup("ec1-cand");
  await call(cand.cookie, "POST", "/api/saved-jobs", { job_id: `recruiter-${j1}`, job_source: "recruiter", job_title: "Zec1 vaga da empresa criada pelo membro", company: "x", location: "Natal", apply_url: "" });
  check("preparo: a vaga do membro é da empresa e a avulsa dele é avulsa", rowOf(j1) === `${C}|${m1.id}` && rowOf(solo) === `-|${m1.id}`);
  const r = await del(m1);
  check("membro exclui a conta -> 200", r.status === 200, r.status);
  check("a conta dele foi apagada de verdade", !exists(m1) && count(`SELECT COUNT(*) FROM company_members WHERE user_id=${m1.id}`) === 0);
  check("a empresa continua, com o dono e o outro membro", count(`SELECT COUNT(*) FROM companies WHERE id=${C}`) === 1 && count(`SELECT COUNT(*) FROM company_members WHERE company_id=${C}`) === 2 && count(`SELECT COUNT(*) FROM company_members WHERE company_id=${C} AND role='owner'`) === 1);
  check("as vagas da empresa continuam, agora com o dono como responsável", rowOf(j1) === `${C}|${owner.id}` && rowOf(j2) === `${C}|${owner.id}`, rowOf(j1));
  check("a vaga avulsa dele foi apagada de verdade junto com a conta", count(`SELECT COUNT(*) FROM employer_jobs WHERE id=${solo}`) === 0);
  const ids = ((await call(m2.cookie, "GET", "/api/my-jobs")).data.jobs || []).map((j) => j.id);
  check("o outro membro continua gerenciando as vagas da empresa", ids.includes(`employer-${j1}`) && ids.includes(`employer-${j2}`) && (await call(m2.cookie, "PUT", `/api/my-jobs/employer-${j1}`, { title: "Zec1 vaga editada" })).status === 200);
  check("o nome digitado na vaga continua", sql(`SELECT company FROM employer_jobs WHERE id=${j1}`) === "Nome Digitado");
  check("a conta apagada não entra mais", (await call(m1.cookie, "GET", "/api/my-jobs")).status === 401);
  check("o registro guarda a saída (sem apontar para a conta apagada)", count(`SELECT COUNT(*) FROM company_events WHERE company_id=${C} AND action='leave' AND actor_user_id IS NULL`) === 1);
  check("quem salvou a vaga da empresa continua vendo (vaga ativa, sem aviso)", (await call(cand.cookie, "GET", "/api/saved-jobs")).data.saved_jobs[0].job_closed === false);
  sql(`DELETE FROM companies WHERE id=${C}`);
}

// ---------- 2) DONO exclui a conta, com outros membros: o mais antigo vira dono
{
  const owner = await rec("ec2-dono"), old = await rec("ec2-antigo"), young = await rec("ec2-novo");
  const solo = await mk(owner, "Zec2 avulsa do dono (antes da empresa)");
  const C = await mkCompany(owner, "Zec2 Empresa");
  await addTo(owner, young); await addTo(owner, old);
  ageMember(C, old, 30); ageMember(C, young, 1);           // 'old' entrou depois no cadastro, mas é o mais antigo
  const j1 = await mk(owner, "Zec2 vaga da empresa do dono"), j2 = await mk(young, "Zec2 vaga do novo");
  await call(owner.cookie, "POST", `/api/my-jobs/employer-${j1}/status`, { action: "pause" });
  const r = await del(owner);
  check("dono (com outros membros) exclui a conta -> 200 (não é bloqueado)", r.status === 200 && !exists(owner), r.status);
  check("a empresa continua e o membro mais antigo virou dono", count(`SELECT COUNT(*) FROM companies WHERE id=${C}`) === 1 && sql(`SELECT user_id FROM company_members WHERE company_id=${C} AND role='owner'`) === String(old.id), sql(`SELECT user_id FROM company_members WHERE company_id=${C} AND role='owner'`));
  check("continua existindo exatamente um dono", count(`SELECT COUNT(*) FROM company_members WHERE company_id=${C} AND role='owner'`) === 1 && count(`SELECT COUNT(*) FROM company_members WHERE company_id=${C}`) === 2);
  check("as vagas do dono que saiu passaram ao novo dono; as do outro membro ficam com ele", rowOf(j1) === `${C}|${old.id}` && rowOf(j2) === `${C}|${young.id}`, `${rowOf(j1)} ${rowOf(j2)}`);
  check("o status das vagas foi preservado (a pausada continua pausada)", sql(`SELECT status FROM employer_jobs WHERE id=${j1}`) === "Pausada");
  check("a avulsa do dono foi apagada de verdade", count(`SELECT COUNT(*) FROM employer_jobs WHERE id=${solo}`) === 0);
  const view = await call(old.cookie, "GET", "/api/company");
  check("o novo dono vê o papel de dono, edita a empresa e vê os e-mails", view.data.role === "owner" && (await call(old.cookie, "PUT", "/api/company", { description: "nova gestão" })).status === 200 && view.data.members.every((m) => typeof m.email === "string"));
  check("o novo dono mexe nas vagas herdadas (reativa a pausada)", (await call(old.cookie, "POST", `/api/my-jobs/employer-${j1}/status`, { action: "reactivate" })).status === 200);
  check("o histórico de status dessa vaga foi mantido", count(`SELECT COUNT(*) FROM employer_job_status_events WHERE job_id=${j1}`) >= 2);
  sql(`DELETE FROM companies WHERE id=${C}`);
}

// ---------- 3) DONO SOZINHO exclui a conta: empresa e vagas apagadas de verdade
{
  const owner = await rec("ec3-dono");
  const C = await mkCompany(owner, "Zec3 Empresa");
  const j1 = await mk(owner, "Zec3 vaga 1"), j2 = await mk(owner, "Zec3 vaga 2");
  await call(owner.cookie, "POST", `/api/my-jobs/employer-${j2}/status`, { action: "pause" });
  const cand = await signup("ec3-cand");
  const snap = { job_id: `recruiter-${j1}`, job_source: "recruiter", job_title: "Zec3 vaga 1", company: "x", location: "Natal", apply_url: "" };
  await call(cand.cookie, "POST", "/api/saved-jobs", snap); await call(cand.cookie, "POST", "/api/applications", snap);
  check("preparo: há empresa, vagas e registro de status", count(`SELECT COUNT(*) FROM employer_jobs WHERE company_id=${C}`) === 2 && count(`SELECT COUNT(*) FROM employer_job_status_events WHERE job_id=${j2}`) === 1);
  const r = await del(owner);
  check("dono sozinho exclui a conta -> 200", r.status === 200 && !exists(owner), r.status);
  check("a empresa foi apagada de verdade, com membros e registros", count(`SELECT COUNT(*) FROM companies WHERE id=${C}`) === 0 && count(`SELECT COUNT(*) FROM company_members WHERE company_id=${C}`) === 0 && count(`SELECT COUNT(*) FROM company_events WHERE company_id=${C}`) === 0);
  check("as vagas da empresa e o registro de status delas foram apagados de verdade", count(`SELECT COUNT(*) FROM employer_jobs WHERE id IN (${j1},${j2})`) === 0 && count(`SELECT COUNT(*) FROM employer_job_status_events WHERE job_id IN (${j1},${j2})`) === 0);
  const saved = (await call(cand.cookie, "GET", "/api/saved-jobs")).data.saved_jobs, apps = (await call(cand.cookie, "GET", "/api/applications")).data.applications;
  check("quem salvou ou se candidatou continua vendo a vaga, como 'Vaga encerrada'", saved.length === 1 && saved[0].job_closed === true && apps.length === 1 && apps[0].job_closed === true);
  check("a busca pública não mostra mais essas vagas", !((await call(null, "GET", "/portal/api/database-jobs?search=Zec3")).data.jobs || []).some((j) => j.title?.startsWith("Zec3")));
}

// ---------- 4) Recrutador SEM empresa e candidato: como antes
{
  const solo = await rec("ec4-livre"), cand = await signup("ec4-cand");
  const j = await mk(solo, "Zec4 avulsa");
  check("preparo: vaga avulsa", rowOf(j) === `-|${solo.id}`);
  check("recrutador sem empresa exclui a conta e as vagas somem (como antes)", (await del(solo)).status === 200 && !exists(solo) && count(`SELECT COUNT(*) FROM employer_jobs WHERE id=${j}`) === 0);
  check("candidato exclui a conta normalmente", (await del(cand)).status === 200 && !exists(cand));
}

// ---------- 5) Outra empresa não é afetada
{
  const oa = await rec("ec5-a-dono"), ob = await rec("ec5-b-dono"), mb = await rec("ec5-b-membro");
  const A = await mkCompany(oa, "Zec5 A"), B = await mkCompany(ob, "Zec5 B");
  await addTo(ob, mb);
  const ja = await mk(oa, "Zec5 vaga A"), jb = await mk(mb, "Zec5 vaga B");
  await del(oa);
  check("apagar a empresa A não toca a B (empresa, membros e vagas)", count(`SELECT COUNT(*) FROM companies WHERE id=${B}`) === 1 && count(`SELECT COUNT(*) FROM company_members WHERE company_id=${B}`) === 2 && rowOf(jb) === `${B}|${mb.id}` && count(`SELECT COUNT(*) FROM employer_jobs WHERE id=${ja}`) === 0);
  await del(mb);
  check("membro de B sai: as vagas de B passam ao dono de B", rowOf(jb) === `${B}|${ob.id}`);
  sql(`DELETE FROM companies WHERE id IN (${A},${B})`);
}

// ---------- 6) Exclusões SIMULTÂNEAS
{
  const o = await rec("ec6-dono"), m1 = await rec("ec6-m1"), m2 = await rec("ec6-m2");
  const C = await mkCompany(o, "Zec6 Empresa");
  await addTo(o, m1); await addTo(o, m2);
  ageMember(C, m1, 10); ageMember(C, m2, 5);
  const jobs = [await mk(o, "Zec6 vaga do dono"), await mk(m1, "Zec6 vaga do m1"), await mk(m2, "Zec6 vaga do m2")];
  const rs = await Promise.all([del(o), del(m1)]);
  check("dono e um membro excluem a conta ao mesmo tempo: nenhum erro 500", rs.every((x) => x.status === 200), rs.map((x) => x.status).join(","));
  check("sobra só o outro membro, como dono, com todas as vagas", count(`SELECT COUNT(*) FROM company_members WHERE company_id=${C}`) === 1 && sql(`SELECT user_id FROM company_members WHERE company_id=${C} AND role='owner'`) === String(m2.id) && jobs.every((id) => rowOf(id) === `${C}|${m2.id}`), jobs.map(rowOf).join(" "));
  check("não há vaga órfã (de empresa sem dono) nem empresa sem dono", count(`SELECT COUNT(*) FROM employer_jobs j WHERE j.company_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM company_members m WHERE m.company_id=j.company_id AND m.role='owner')`) === 0 && count(`SELECT COUNT(*) FROM companies c WHERE NOT EXISTS (SELECT 1 FROM company_members m WHERE m.company_id=c.id AND m.role='owner')`) === 0);
  sql(`DELETE FROM companies WHERE id=${C}`);

  const a = await rec("ec6b-dono"), b = await rec("ec6b-m1"), c = await rec("ec6b-m2");
  const D = await mkCompany(a, "Zec6b Empresa");
  await addTo(a, b); await addTo(a, c);
  const jj = await mk(b, "Zec6b vaga");
  const rs2 = await Promise.all([del(a), del(b), del(c)]);
  check("os três excluem a conta ao mesmo tempo: nenhum erro 500 e as contas somem", rs2.every((x) => x.status === 200) && ![a, b, c].some(exists), rs2.map((x) => x.status).join(","));
  check("sem ninguém, a empresa e as vagas foram apagadas (nada ficou para trás)", count(`SELECT COUNT(*) FROM companies WHERE id=${D}`) === 0 && count(`SELECT COUNT(*) FROM employer_jobs WHERE id=${jj}`) === 0);
}

sql("DELETE FROM companies WHERE name LIKE 'Zec%'");
sql("DELETE FROM employer_jobs WHERE title LIKE 'Zec%'");
summary();
