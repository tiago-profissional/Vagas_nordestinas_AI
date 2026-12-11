// Candidatura pelo portal (etapa 6): exclusão de conta (candidato e recrutador), membro que sai ou é removido,
// e a separação entre o que a empresa recebe e as anotações privadas do candidato. Banco TEMPORÁRIO.
import { call, check, signup, sql, summary, waitServer } from "./helpers.mjs";

await waitServer();
const q = (s) => sql(s).replace(/\r/g, "");
const rec = async (tag) => { const u = await signup(tag); sql(`UPDATE users SET role='recruiter' WHERE id=${Number(u.id)}`); return u; };
const mkCompany = async (owner, name) => { await call(owner.cookie, "POST", "/api/company", { name }); return Number(q(`SELECT company_id FROM company_members WHERE user_id=${owner.id}`)); };
const mk = async (u, title, extra = {}) => {
  const r = await call(u.cookie, "POST", "/api/my-jobs", { title, company: "ZC Texto", city: "Natal", state: "RN", work_mode: "remote", employment_type: "full_time", description: "d", url: "", ...extra });
  return Number(String(r.data.job?.id ?? "").replace("employer-", ""));
};
const cv = (u, name) => sql(`INSERT INTO portal_resumes (user_id, version, original_name, stored_name, file_kind, size_bytes, status, confirmed_json, confirmed_at, confirmed_revision)
  VALUES (${u.id}, 1, 'cv.docx', 'zc${u.id}', 'docx', 10, 'completed', '${JSON.stringify({ name, email: `${name.toLowerCase().replace(/\W+/g, ".")}@example.com`, phone: "", location: "Natal", summary: "Resumo " + name, skills: ["SQL"], languages: [], experience: [], education: [] })}', NOW(), 1)`);
const send = async (u, jobId) => {
  const p = await call(u.cookie, "GET", `/api/portal-apply/recruiter-${jobId}`);
  return call(u.cookie, "POST", `/api/portal-apply/recruiter-${jobId}`, { accept: true, consent_version: p.data.consent?.version, preview_hash: p.data.preview_hash, include_phone: false, message: "" });
};
const shares = (jobId) => Number(q(`SELECT COUNT(*) FROM employer_job_applications WHERE job_id=${jobId}`));
const liveShares = (jobId) => Number(q(`SELECT COUNT(*) FROM employer_job_applications WHERE job_id=${jobId} AND snapshot_json IS NOT NULL`));
const del = (u) => call(u.cookie, "DELETE", "/api/users/account");
const exists = (u) => q(`SELECT COUNT(*) FROM users WHERE id=${u.id}`) === "1";

// ---------- 1) O candidato exclui a conta
{
  const owner = await rec("cc1-dono"); await mkCompany(owner, "ZC Empresa 1");
  const job = await mk(owner, "ZC vaga 1", { accepts_applications: true });
  const a = await signup("cc1-a"); cv(a, "Ana Um");
  const b = await signup("cc1-b"); cv(b, "Beto Dois");
  check("preparo: dois candidatos enviam", (await send(a, job)).status === 201 && (await send(b, job)).status === 201 && liveShares(job) === 2);
  const appA = Number(q(`SELECT id FROM portal_job_applications WHERE user_id=${a.id}`));
  const r = await del(a);
  check("candidato exclui a conta: 200", r.status === 200 && !exists(a), r.status);
  check("o registro e o envio dele somem (a empresa perde a cópia)", q(`SELECT COUNT(*) FROM portal_job_applications WHERE user_id=${a.id}`) === "0" && q(`SELECT COUNT(*) FROM employer_job_applications WHERE application_id=${appA}`) === "0");
  check("o envio do outro candidato continua intacto", liveShares(job) === 1 && q(`SELECT snapshot_json FROM employer_job_applications e JOIN portal_job_applications p ON p.id=e.application_id WHERE p.user_id=${b.id}`).includes("Beto Dois"));
  check("a vaga e a empresa não são afetadas", q(`SELECT COUNT(*) FROM employer_jobs WHERE id=${job}`) === "1");
  // quem já tinha retirado: a linha de retirada também some com a conta
  const c = await signup("cc1-c"); cv(c, "Cida Tres"); await send(c, job);
  const appC = Number(q(`SELECT id FROM portal_job_applications WHERE user_id=${c.id}`));
  await call(c.cookie, "PATCH", `/api/applications/${appC}`, { status: "withdrawn" });
  check("preparo: retirada deixa só a data", q(`SELECT snapshot_json IS NULL FROM employer_job_applications WHERE application_id=${appC}`) === "1");
  await del(c);
  check("excluir a conta depois de retirar: nada sobra", q(`SELECT COUNT(*) FROM employer_job_applications WHERE application_id=${appC}`) === "0");
}

// ---------- 2) Recrutador MEMBRO exclui a conta ou sai/é removido: as candidaturas ficam com a empresa
{
  const owner = await rec("cc2-dono"), m = await rec("cc2-membro"), m2 = await rec("cc2-membro2");
  const C = await mkCompany(owner, "ZC Empresa 2");
  await call(owner.cookie, "POST", "/api/company/members", { email: m.email });
  await call(owner.cookie, "POST", "/api/company/members", { email: m2.email });
  const jm = await mk(m, "ZC vaga do membro", { accepts_applications: true });
  const jo = await mk(owner, "ZC vaga do dono", { accepts_applications: true });
  const cand = await signup("cc2-cand"); cv(cand, "Dani Candidata");
  await send(cand, jm); await send(cand, jo);
  check("preparo: as vagas são da empresa e receberam", q(`SELECT company_id FROM employer_jobs WHERE id=${jm}`) === String(C) && liveShares(jm) === 1 && liveShares(jo) === 1);
  // sai
  const leave = await call(m2.cookie, "POST", "/api/company/leave", {});
  check("membro sai da empresa: 200", leave.status === 200, leave.status);
  check("quem saiu não gerencia mais as vagas (404) e as candidaturas continuam com a empresa", (await call(m2.cookie, "GET", `/api/my-jobs/employer-${jm}`)).status === 404 && liveShares(jm) === 1 && liveShares(jo) === 1);
  // removido
  const m3 = await rec("cc2-membro3");
  await call(owner.cookie, "POST", "/api/company/members", { email: m3.email });
  const rem = await call(owner.cookie, "DELETE", `/api/company/members/${m3.id}`);
  check("membro removido perde o acesso na hora", rem.status === 200 && (await call(m3.cookie, "GET", `/api/my-jobs/employer-${jo}`)).status === 404 && (await call(m3.cookie, "PUT", `/api/my-jobs/employer-${jo}`, { accepts_applications: false })).status === 404);
  check("e não consegue desligar a opção da vaga (continua ligada)", q(`SELECT accepts_applications FROM employer_jobs WHERE id=${jo}`) === "1");
  // membro que criou a vaga exclui a conta: a vaga passa ao dono e as candidaturas ficam
  const r = await del(m);
  check("membro exclui a conta: 200", r.status === 200 && !exists(m));
  check("a vaga dele fica com o dono e as candidaturas dela permanecem", q(`SELECT user_id FROM employer_jobs WHERE id=${jm}`) === String(owner.id) && liveShares(jm) === 1);
  const mine = await call(cand.cookie, "GET", "/api/applications");
  check("o candidato continua vendo o envio no caderno", mine.data.applications.filter((x) => x.shared && !x.shared.withdrawn_at).length === 2);
}

// ---------- 3) Dono com outros membros exclui a conta: a empresa continua e as candidaturas ficam
{
  const owner = await rec("cc3-dono"), m = await rec("cc3-membro");
  await mkCompany(owner, "ZC Empresa 3");
  await call(owner.cookie, "POST", "/api/company/members", { email: m.email });
  const job = await mk(owner, "ZC vaga dono-membro", { accepts_applications: true });
  const cand = await signup("cc3-cand"); cv(cand, "Eva Candidata"); await send(cand, job);
  await del(owner);
  check("dono sai com outro membro: vaga e candidaturas continuam", q(`SELECT COUNT(*) FROM employer_jobs WHERE id=${job}`) === "1" && liveShares(job) === 1 && q(`SELECT role FROM company_members WHERE user_id=${m.id}`) === "owner");
  check("o novo dono gerencia a vaga", (await call(m.cookie, "GET", `/api/my-jobs/employer-${job}`)).status === 200);
}

// ---------- 4) Dono sozinho exclui a conta: empresa, vagas e candidaturas somem; o candidato mantém o caderno
{
  const owner = await rec("cc4-dono"); await mkCompany(owner, "ZC Empresa 4");
  const job = await mk(owner, "ZC vaga que some", { accepts_applications: true });
  const cand = await signup("cc4-cand"); cv(cand, "Fabi Candidata"); await send(cand, job);
  const app = Number(q(`SELECT id FROM portal_job_applications WHERE user_id=${cand.id}`));
  await del(owner);
  check("dono sozinho exclui: vaga e candidaturas somem de verdade", q(`SELECT COUNT(*) FROM employer_jobs WHERE id=${job}`) === "0" && shares(job) === 0);
  const mine = await call(cand.cookie, "GET", "/api/applications");
  const item = mine.data.applications.find((x) => x.id === app);
  check("o caderno do candidato fica, marcado 'Vaga encerrada' e sem cópia na empresa", item && item.job_closed === true && item.shared === null, JSON.stringify(item).slice(0, 160));
  check("e dá para excluir esse registro (sem dados a apagar)", (await call(cand.cookie, "DELETE", `/api/applications/${app}`)).data.shared_data_deleted === false);
}

// ---------- 5) Candidato e recrutador exclusivos: acesso cruzado e separação do privado
{
  const owner = await rec("cc5-dono"); await mkCompany(owner, "ZC Empresa 5");
  const job = await mk(owner, "ZC vaga separação", { accepts_applications: true });
  const intruso = await rec("cc5-intruso"); await mkCompany(intruso, "ZC Empresa Intrusa");
  const cand = await signup("cc5-cand"); cv(cand, "Gabi Candidata");
  sql(`INSERT INTO portal_job_applications (user_id, job_id, job_source, job_title, company, personal_note) VALUES (${cand.id}, 'recruiter-${job}', 'recruiter', 'x', 'y', 'ANOTACAO-PRIVADA-XYZ')`);
  const s = await send(cand, job);
  check("envio com anotação privada já existente no caderno: 201", s.status === 201, JSON.stringify(s.data).slice(0, 100));
  const appId = s.data.application.id;
  check("a anotação privada continua só do candidato", q(`SELECT personal_note FROM portal_job_applications WHERE id=${appId}`) === "ANOTACAO-PRIVADA-XYZ");
  check("a anotação NÃO foi copiada para o envio (snapshot, mensagem)", !q(`SELECT CONCAT(IFNULL(snapshot_json,''), message) FROM employer_job_applications WHERE application_id=${appId}`).includes("ANOTACAO-PRIVADA-XYZ"));
  const lists = JSON.stringify([
    (await call(owner.cookie, "GET", "/api/my-jobs")).data,
    (await call(owner.cookie, "GET", `/api/my-jobs/employer-${job}`)).data,
    (await call(owner.cookie, "GET", "/api/company")).data,
    (await call(null, "GET", `/portal/api/database-jobs?id=recruiter-${job}`)).data,
    (await call(null, "GET", "/portal/api/database-jobs?search=ZC")).data,
  ]);
  check("nenhuma resposta do lado do recrutador ou público traz anotação, cópia ou nome do candidato", !/ANOTACAO-PRIVADA|Gabi|gabi\.candidata|snapshot|personal_note/.test(lists), lists.slice(0, 120));
  check("recrutador de outra empresa não vê nem a vaga (404)", (await call(intruso.cookie, "GET", `/api/my-jobs/employer-${job}`)).status === 404);
  check("recrutador usando as rotas de candidato só vê o que é dele", (await call(owner.cookie, "GET", `/api/applications/${appId}`)).status === 404 && (await call(intruso.cookie, "PATCH", `/api/applications/${appId}`, { status: "withdrawn" })).status === 404 && (await call(intruso.cookie, "DELETE", `/api/applications/${appId}`)).status === 404 && liveShares(job) === 1);
  check("a candidata continua vendo a própria anotação no caderno dela", (await call(cand.cookie, "GET", `/api/applications/${appId}`)).data.application.personal_note === "ANOTACAO-PRIVADA-XYZ");
  // dono tenta mexer no envio pela rota de vagas: nada muda
  await call(owner.cookie, "PUT", `/api/my-jobs/employer-${job}`, { title: "ZC vaga separação (editada)" });
  check("editar a vaga não toca nas candidaturas", liveShares(job) === 1);
  // arquivar a vaga e excluir a empresa
  await call(owner.cookie, "DELETE", `/api/my-jobs/employer-${job}`);
  check("arquivar a vaga (Excluir do painel) mantém as candidaturas", liveShares(job) === 1);
}

summary();
