// Migration de candidatura pelo portal: preserva dados, roda duas vezes sem mudar nada, cascatas e reversão.
// Usa o banco TEMPORÁRIO (tmp_vn_teste) direto, sem o servidor.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { sql } from "./helpers.mjs";

const MYSQL = process.env.MYSQL_BIN || "C:/xampp/mysql/bin/mysql.exe";
const DB = process.env.TEST_DB || "tmp_vn_teste";
const FILE = fileURLToPath(new URL("../../database/migrations/2026-12-12-portal-applications.sql", import.meta.url)).replace(/\\/g, "/");
const runMigration = () => execFileSync(MYSQL, ["-uroot", DB, "-e", `source ${FILE}`]).toString();
const snapshot = () => ["employer_job_applications", "employer_jobs"].map((t) => sql(`SHOW CREATE TABLE ${t}`).replace(/AUTO_INCREMENT=\d+ /g, "")).join("\n");
const hasColumn = () => sql("SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME='employer_jobs' AND COLUMN_NAME='accepts_applications'") === "1";
const hasTable = () => sql("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME='employer_job_applications'") === "1";

let ok = 0, fail = 0;
const check = (n, c, extra = "") => { if (c) ok++; else fail++; console.log(`${c ? "PASSOU" : "FALHOU"}  ${n}${c ? "" : `  (${extra})`}`); };

sql("DELETE FROM employer_jobs WHERE company LIKE 'Zmp%'");
sql("DROP TABLE IF EXISTS employer_job_applications");
if (hasColumn()) sql("ALTER TABLE employer_jobs DROP COLUMN accepts_applications");
check("a reversão documentada remove a tabela e a coluna", !hasTable() && !hasColumn());

sql("INSERT IGNORE INTO users (id, name, email, password, role) VALUES (990011,'Zmp A','zmp-a@example.com','x','recruiter'),(990012,'Zmp B','zmp-b@example.com','x','user')");
for (const t of ["Zmp vaga 1", "Zmp vaga 2"]) sql(`INSERT INTO employer_jobs (user_id,title,company,city,state,description) VALUES (990011,'${t}','Zmp Empresa','Natal','RN','d')`);
const before = sql("SELECT CONCAT_WS('|',id,user_id,title,company,status) FROM employer_jobs WHERE company LIKE 'Zmp%' ORDER BY id").replace(/\r/g, "");

runMigration();
check("a migration cria a tabela e a coluna", hasTable() && hasColumn());
check("os dados antigos ficam intactos", sql("SELECT CONCAT_WS('|',id,user_id,title,company,status) FROM employer_jobs WHERE company LIKE 'Zmp%' ORDER BY id").replace(/\r/g, "") === before);
check("as vagas existentes NÃO passam a receber candidatura (padrão 0)", sql("SELECT COUNT(*) FROM employer_jobs WHERE company LIKE 'Zmp%' AND accepts_applications = 0") === "2");
check("nenhuma candidatura é criada", sql("SELECT COUNT(*) FROM employer_job_applications") === "0");

const first = snapshot();
runMigration();
check("rodar de novo não muda nada (esquema idêntico)", snapshot() === first);
check("rodar de novo não mexe nos dados", sql("SELECT CONCAT_WS('|',id,user_id,title,company,status) FROM employer_jobs WHERE company LIKE 'Zmp%' ORDER BY id").replace(/\r/g, "") === before);
check("a tabela de envios não tem user_id nem anotação privada", sql("SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME='employer_job_applications' AND COLUMN_NAME IN ('user_id','personal_note','note')") === "0");

// Cascatas e unicidade
const jobId = sql("SELECT MIN(id) FROM employer_jobs WHERE title='Zmp vaga 1'");
const job2 = sql("SELECT MIN(id) FROM employer_jobs WHERE title='Zmp vaga 2'");
const mkApp = (job) => { sql(`INSERT INTO portal_job_applications (user_id,job_id,job_source,job_title,company) VALUES (990012,'recruiter-${job}','recruiter','t','c')`); return sql("SELECT MAX(id) FROM portal_job_applications"); };
const app1 = mkApp(jobId), app2 = mkApp(job2);
const mkShare = (app, job) => sql(`INSERT INTO employer_job_applications (application_id,job_id,snapshot_json,consent_version,consent_text_sha256,consented_at) VALUES (${app},${job},'{}','v1','${"a".repeat(64)}',NOW())`);
mkShare(app1, jobId); mkShare(app2, job2);
let dup = false; try { mkShare(app1, jobId); } catch { dup = true; }
check("uma candidatura só tem um envio (UNIQUE em application_id)", dup);
let orphan = false; try { mkShare(999999999, jobId); } catch { orphan = true; }
check("não existe envio sem candidatura (chave estrangeira)", orphan);
sql(`DELETE FROM portal_job_applications WHERE id=${app1}`);
check("excluir o registro do candidato apaga o envio", sql(`SELECT COUNT(*) FROM employer_job_applications WHERE application_id=${app1}`) === "0");
sql(`DELETE FROM employer_jobs WHERE id=${job2}`);
check("excluir a vaga apaga o envio, mas o registro do candidato fica", sql(`SELECT COUNT(*) FROM employer_job_applications WHERE job_id=${job2}`) === "0" && sql(`SELECT COUNT(*) FROM portal_job_applications WHERE id=${app2}`) === "1");
mkShare(mkApp(jobId), jobId);
sql("DELETE FROM users WHERE id=990012");
check("excluir a conta do candidato apaga registro e envio", sql(`SELECT COUNT(*) FROM employer_job_applications WHERE job_id=${jobId}`) === "0");

sql("DELETE FROM employer_jobs WHERE company LIKE 'Zmp%'");
sql("DELETE FROM users WHERE id IN (990011,990012)");
console.log(`\n${ok} de ${ok + fail} passaram`);
process.exitCode = fail ? 1 : 0;
