// Candidatura pelo portal SEM a migration aplicada: o site funciona como antes, as rotas novas respondem 503,
// e ao aplicar a migration tudo passa a funcionar. Mexe no esquema do banco TEMPORÁRIO: rode isolado (nunca
// junto de outros testes de API). Espera o cache de "pronto" expirar (até ~70 s).
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";
import { call, check, signup, sql, summary, waitServer } from "./helpers.mjs";

await waitServer();
const MYSQL = process.env.MYSQL_BIN || "C:/xampp/mysql/bin/mysql.exe";
const DB = process.env.TEST_DB || "tmp_vn_teste";
const FILE = fileURLToPath(new URL("../../database/migrations/2026-12-12-portal-applications.sql", import.meta.url)).replace(/\\/g, "/");
const q = (s) => sql(s).replace(/\r/g, "");
const rec = async (tag) => { const u = await signup(tag); sql(`UPDATE users SET role='recruiter' WHERE id=${Number(u.id)}`); return u; };
const cv = (u) => sql(`INSERT INTO portal_resumes (user_id, version, original_name, stored_name, file_kind, size_bytes, status, confirmed_json, confirmed_at, confirmed_revision)
  VALUES (${u.id}, 1, 'cv.docx', 'zs${u.id}', 'docx', 10, 'completed', '{"name":"Sem Migration","email":"sem@example.com","phone":"","location":"","summary":"s","skills":[],"languages":[],"experience":[],"education":[]}', NOW(), 1)`);
const hasTable = () => q("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME='employer_job_applications'") === "1";
const hasColumn = () => q("SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME='employer_jobs' AND COLUMN_NAME='accepts_applications'") === "1";
const waitFor = async (fn, ms) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await sleep(2500); } return false; };

const owner = await rec("sm-dono");
await call(owner.cookie, "POST", "/api/company", { name: "ZS Empresa" });
const mkJob = async (extra = {}) => call(owner.cookie, "POST", "/api/my-jobs", { title: "ZS vaga", company: "ZS Texto", city: "Natal", state: "RN", work_mode: "remote", employment_type: "full_time", description: "d", url: "", ...extra });
const jobR = await mkJob({ accepts_applications: true });
const jobId = Number(String(jobR.data.job.id).replace("employer-", ""));
const cand = await signup("sm-cand"); cv(cand);
const p0 = await call(cand.cookie, "GET", `/api/portal-apply/recruiter-${jobId}`);
const s0 = await call(cand.cookie, "POST", `/api/portal-apply/recruiter-${jobId}`, { accept: true, consent_version: p0.data.consent.version, preview_hash: p0.data.preview_hash, include_phone: false, message: "" });
check("preparo (com a migration): a candidatura é enviada", s0.status === 201);
const appId = s0.data.application.id;
const cand2 = await signup("sm-cand2");
const old = await call(cand2.cookie, "POST", "/api/applications", { job_id: "mysql-1", job_source: "mysql", job_title: "Vaga antiga", company: "Y", location: "Z", apply_url: null });
check("preparo: um registro comum do caderno", old.status === 201);

try {
  // ---------- Remove a migration
  sql("DROP TABLE employer_job_applications");
  sql("ALTER TABLE employer_jobs DROP COLUMN accepts_applications");
  check("esquema sem a migration", !hasTable() && !hasColumn());
  const gone = await waitFor(async () => (await call(cand.cookie, "GET", `/api/portal-apply/recruiter-${jobId}`)).status === 503, 75_000);
  check("as rotas de candidatura pelo portal passam a responder 503", gone);
  const g = await call(cand.cookie, "GET", `/api/portal-apply/recruiter-${jobId}`);
  check("a mensagem é amigável e sem detalhe técnico", g.status === 503 && /não está disponível/.test(g.data.message) && !/ER_|table|SQL/i.test(JSON.stringify(g.data)), JSON.stringify(g.data));
  const post = await call(cand.cookie, "POST", `/api/portal-apply/recruiter-${jobId}`, { accept: true, consent_version: "x", preview_hash: "a".repeat(64) });
  check("enviar também responde 503", post.status === 503);

  // O resto do site funciona como antes
  const list = await call(cand.cookie, "GET", "/api/applications");
  check("o caderno do candidato lista como antes, sem aviso de envio", list.status === 200 && list.data.applications.length === 1 && list.data.applications[0].shared === null);
  check("o caderno detalha como antes", (await call(cand.cookie, "GET", `/api/applications/${appId}`)).status === 200);
  const wd = await call(cand.cookie, "PATCH", `/api/applications/${appId}`, { status: "withdrawn" });
  check("retirar a candidatura funciona (não há cópia a apagar)", wd.status === 200 && wd.data.shared_data_erased === false, JSON.stringify(wd.data).slice(0, 100));
  const del = await call(cand.cookie, "DELETE", `/api/applications/${appId}`);
  check("excluir o registro funciona", del.status === 200 && del.data.shared_data_deleted === false);
  check("registrar uma candidatura comum funciona", (await call(cand2.cookie, "POST", "/api/applications", { job_id: "mysql-2", job_source: "mysql", job_title: "V2", company: "Y", location: "Z", apply_url: null })).status === 201);

  const antes = Number(q("SELECT COUNT(*) FROM employer_jobs WHERE title='ZS vaga'"));
  const mk1 = await mkJob({});
  check("criar vaga sem a opção funciona e a vaga vem 'sem receber'", mk1.status === 201 && mk1.data.job.accepts_applications === false, JSON.stringify(mk1.data).slice(0, 100));
  const mk2 = await mkJob({ accepts_applications: true });
  check("criar vaga ligando a opção: 503 e nada é criado", mk2.status === 503 && Number(q("SELECT COUNT(*) FROM employer_jobs WHERE title='ZS vaga'")) === antes + 1, String(mk2.status));
  const id1 = String(mk1.data.job.id);
  check("editar a vaga funciona; ligar a opção responde 503; desligar passa", (await call(owner.cookie, "PUT", `/api/my-jobs/${id1}`, { title: "ZS vaga editada" })).status === 200 && (await call(owner.cookie, "PUT", `/api/my-jobs/${id1}`, { accepts_applications: true })).status === 503 && (await call(owner.cookie, "PUT", `/api/my-jobs/${id1}`, { accepts_applications: false })).status === 200);
  check("o painel lista as vagas normalmente", (await call(owner.cookie, "GET", "/api/my-jobs")).status === 200);
  check("pausar e reativar funcionam", (await call(owner.cookie, "POST", `/api/my-jobs/${id1}/status`, { action: "pause" })).status === 200 && (await call(owner.cookie, "POST", `/api/my-jobs/${id1}/status`, { action: "reactivate" })).status === 200);
  const co = await call(owner.cookie, "GET", "/api/company");
  check("a tela da empresa carrega e avisa que a candidatura pelo portal não está disponível", co.status === 200 && co.data.portal_apply_available === false);
  const det = await call(null, "GET", `/portal/api/database-jobs?id=recruiter-${jobId}`);
  check("a vaga pública abre e não oferece o botão do portal", det.status === 200 && det.data.jobs?.[0]?.accepts_portal_applications === false);
  check("a busca pública continua funcionando", (await call(null, "GET", "/portal/api/database-jobs?search=ZS")).status === 200);
  const del2 = await call(cand2.cookie, "DELETE", "/api/users/account");
  check("excluir a conta de um candidato funciona", del2.status === 200);

  // ---------- Aplica a migration de novo
  execFileSync(MYSQL, ["-uroot", DB, "-e", `source ${FILE}`]);
  check("migration aplicada de novo", hasTable() && hasColumn());
  const back = await waitFor(async () => (await call(owner.cookie, "GET", "/api/company")).data.portal_apply_available === true, 20_000);
  check("o sistema percebe a migration sem reiniciar", back);
  check("as vagas antigas continuam sem receber (padrão 0)", q("SELECT COUNT(*) FROM employer_jobs WHERE title LIKE 'ZS vaga%' AND accepts_applications=1") === "0");
  const on = await call(owner.cookie, "PUT", `/api/my-jobs/${id1}`, { accepts_applications: true });
  check("agora dá para ligar a opção", on.status === 200 && on.data.job.accepts_applications === true);
  const jid = Number(id1.replace("employer-", ""));
  const p1 = await call(cand.cookie, "GET", `/api/portal-apply/recruiter-${jid}`);
  const s1 = await call(cand.cookie, "POST", `/api/portal-apply/recruiter-${jid}`, { accept: true, consent_version: p1.data.consent.version, preview_hash: p1.data.preview_hash, include_phone: false, message: "" });
  check("e a candidatura pelo portal volta a funcionar (201)", s1.status === 201);
} finally {
  if (!hasTable() || !hasColumn()) execFileSync(MYSQL, ["-uroot", DB, "-e", `source ${FILE}`]);
}
summary();
