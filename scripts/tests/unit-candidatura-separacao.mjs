// Separação em código: o lado do recrutador nunca lê o caderno privado do candidato, e a cópia enviada
// só é lida por um arquivo (portal-apply.ts). Varre o código-fonte; falha se alguém ligar os dois lados.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, relative } from "node:path";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
let ok = 0, fail = 0;
const check = (n, c, extra = "") => { if (c) ok++; else fail++; console.log(`${c ? "PASSOU" : "FALHOU"}  ${n}${c ? "" : `  (${extra})`}`); };
const walk = (dir) => readdirSync(dir).flatMap((name) => {
  const p = join(dir, name);
  if (name === "node_modules" || name === ".next") return [];
  return statSync(p).isDirectory() ? walk(p) : [p];
});
const rel = (p) => relative(ROOT, p).replace(/\\/g, "/");
const files = walk(join(ROOT, "app")).filter((p) => /\.(ts|tsx|js|jsx)$/.test(p));
const read = (p) => readFileSync(p, "utf8");

const PRIVATE = /portal_job_applications|portal_job_application_events|personal_note/;
// Lado do recrutador e da vaga pública: vagas, empresa, busca.
const recruiterSide = files.filter((p) => /^app\/(api\/(my-jobs|company)\/|lib\/(my-jobs|company|company-rules|public-jobs|job-status)\.ts|portal\/api\/database-jobs\/)/.test(rel(p)));
check("há arquivos do lado do recrutador para varrer", recruiterSide.length >= 8, String(recruiterSide.length));
const leaks = recruiterSide.filter((p) => PRIVATE.test(read(p))).map(rel);
check("o lado do recrutador não menciona o caderno privado nem a anotação", leaks.length === 0, leaks.join(", "));

// Quem lê a cópia enviada (snapshot_json) ou a tabela de envios.
const readers = files.filter((p) => /employer_job_applications|snapshot_json/.test(read(p))).map(rel);
check("só portal-apply.ts lê a tabela de envios e a cópia", readers.length === 1 && readers[0] === "app/lib/portal-apply.ts", readers.join(", "));

// Nenhuma rota devolve a cópia: o campo snapshot só sai pela prévia do próprio candidato.
const routes = files.filter((p) => /\/route\.ts$/.test(rel(p)));
const snapshotRoutes = routes.filter((p) => /snapshot/.test(read(p))).map(rel);
check("nenhuma rota fala em 'snapshot' (a prévia vem de portal-apply.ts)", snapshotRoutes.length === 0, snapshotRoutes.join(", "));

// portal-apply.ts nunca devolve dados de OUTRA pessoa: toda leitura do caderno filtra por user_id.
const apply = read(join(ROOT, "app/lib/portal-apply.ts"));
const selects = apply.split(/execute|query/).filter((s) => /FROM portal_job_applications/.test(s) || /JOIN portal_job_applications/.test(s));
check("toda consulta ao caderno em portal-apply.ts filtra por user_id", selects.length >= 1 && selects.every((s) => /user_id\s*=\s*\?/.test(s)), String(selects.length));
check("a tela do candidato recebe só datas do envio (loadSharedInfo não seleciona a cópia)", !/SELECT[^;]*snapshot_json[^;]*application_id IN/.test(apply.replace(/\n/g, " ")));

// A migration não dá um jeito de ligar a cópia a uma pessoa sem passar pelo caderno.
const mig = read(join(ROOT, "database/migrations/2026-12-12-portal-applications.sql"));
check("a tabela de envios não tem user_id, anotação nem e-mail", !/user_id|personal_note|email/i.test(mig.split("CREATE TABLE")[1].split("ENGINE")[0].replace(/--.*$/gm, "")));

console.log(`\n${ok} de ${ok + fail} passaram`);
process.exitCode = fail ? 1 : 0;
