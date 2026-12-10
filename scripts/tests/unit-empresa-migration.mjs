// Migration de empresas: preserva dados antigos, roda duas vezes sem mudar nada e a reversão documentada funciona.
// Usa o banco TEMPORÁRIO (tmp_vn_teste) direto, sem o servidor.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { sql } from "./helpers.mjs";

const MYSQL = process.env.MYSQL_BIN || "C:/xampp/mysql/bin/mysql.exe";
const DB = process.env.TEST_DB || "tmp_vn_teste";
const FILE = fileURLToPath(new URL("../../database/migrations/2026-12-11-companies.sql", import.meta.url)).replace(/\\/g, "/");
const runMigration = () => execFileSync(MYSQL, ["-uroot", DB, "-e", `source ${FILE}`]).toString();
const snapshot = () => ["companies", "company_members", "company_events", "employer_jobs"]
  .map((t) => sql(`SHOW CREATE TABLE ${t}`).replace(/AUTO_INCREMENT=\d+ /g, "")).join("\n");

let ok = 0, fail = 0;
const check = (n, c, extra = "") => { if (c) ok++; else fail++; console.log(`${c ? "PASSOU" : "FALHOU"}  ${n}${c ? "" : `  (${extra})`}`); };

// Estado "antes": sem as tabelas e sem a coluna (reversão documentada no cabeçalho da migration)
sql("DELETE FROM employer_jobs WHERE company LIKE 'Zmig%'");
const hasColumn = () => sql("SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME='employer_jobs' AND COLUMN_NAME='company_id'") === "1";
sql("ALTER TABLE employer_jobs DROP FOREIGN KEY employer_jobs_company_fk, DROP INDEX employer_jobs_company_idx, DROP COLUMN company_id");
sql("DROP TABLE company_events, company_members, companies");
check("a reversão documentada remove a coluna e as três tabelas", !hasColumn() && sql("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('companies','company_members','company_events')") === "0");

// Dados antigos: duas pessoas, o mesmo nome de empresa digitado em vagas de pessoas diferentes
sql("INSERT IGNORE INTO users (id, name, email, password, role) VALUES (990001,'Zmig A','zmig-a@example.com','x','recruiter'),(990002,'Zmig B','zmig-b@example.com','x','recruiter')");
for (const [user, title] of [[990001, "Zmig vaga 1"], [990001, "Zmig vaga 2"], [990002, "Zmig vaga 3"]]) {
  sql(`INSERT INTO employer_jobs (user_id,title,company,city,state,description) VALUES (${user},'${title}','Zmig Mesma Empresa','Natal','RN','d')`);
}
const before = sql("SELECT CONCAT_WS('|',id,user_id,title,company,status) FROM employer_jobs WHERE company LIKE 'Zmig%' ORDER BY id").replace(/\r/g, "");

runMigration();
check("a migration cria a coluna company_id", hasColumn());
check("os dados antigos ficam intactos (mesmas linhas, mesmo nome de empresa, mesmo status)", sql("SELECT CONCAT_WS('|',id,user_id,title,company,status) FROM employer_jobs WHERE company LIKE 'Zmig%' ORDER BY id").replace(/\r/g, "") === before);
check("vagas antigas ficam avulsas (company_id vazio)", sql("SELECT COUNT(*) FROM employer_jobs WHERE company LIKE 'Zmig%' AND company_id IS NULL") === "3");
check("nenhuma empresa é criada a partir de nomes", sql("SELECT COUNT(*) FROM companies") === "0" && sql("SELECT COUNT(*) FROM company_members") === "0");

const first = snapshot();
runMigration();
check("rodar de novo não muda nada (esquema idêntico)", snapshot() === first);
check("rodar de novo não mexe nos dados", sql("SELECT CONCAT_WS('|',id,user_id,title,company,status) FROM employer_jobs WHERE company LIKE 'Zmig%' ORDER BY id").replace(/\r/g, "") === before);

// Chaves e cascatas
sql("INSERT INTO companies (name) VALUES ('Zmig Empresa')");
const cid = sql("SELECT MAX(id) FROM companies");
sql(`INSERT INTO company_members (company_id,user_id,role) VALUES (${cid},990001,'owner')`);
let duplicate = false;
try { sql(`INSERT INTO company_members (company_id,user_id,role) VALUES (${cid},990001,'recruiter')`); } catch { duplicate = true; }
check("uma pessoa não entra duas vezes (UNIQUE em user_id)", duplicate);
sql(`UPDATE employer_jobs SET company_id=${cid} WHERE title='Zmig vaga 1'`);
sql(`INSERT INTO company_events (company_id,actor_user_id,action) VALUES (${cid},990001,'create')`);
sql(`DELETE FROM users WHERE id=990001`);
check("apagar o usuário apaga o vínculo, mas a vaga da empresa é tratada pela aplicação (aqui o CASCADE do user_id apaga as dele)", sql("SELECT COUNT(*) FROM company_members WHERE user_id=990001") === "0");
sql(`DELETE FROM companies WHERE id=${cid}`);
check("apagar a empresa apaga membros e registros", sql(`SELECT COUNT(*) FROM company_members WHERE company_id=${cid}`) === "0" && sql(`SELECT COUNT(*) FROM company_events WHERE company_id=${cid}`) === "0");
sql("DELETE FROM employer_jobs WHERE company LIKE 'Zmig%'");
sql("DELETE FROM users WHERE id IN (990001,990002)");

console.log(`\n${ok} de ${ok + fail} passaram`);
process.exitCode = fail ? 1 : 0;
