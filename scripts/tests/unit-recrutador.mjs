// Vagas de recrutadores na busca: ids, montagem do SQL e collations diferentes.
// Usa o banco TEMPORÁRIO (tmp_vn_teste) direto, sem o servidor; devolve a collation como estava.
import "./ts-hooks.mjs"; // os módulos .ts importam uns aos outros sem extensão
import { sql } from "./helpers.mjs";
const { jobsFrom, parsePublicJobId, publicJobId, getPublicSetup, resetPublicSetup, originSelect } = await import("../../app/lib/public-jobs.ts");
const { buildJobsQuery, parseJobFilters } = await import("../../app/lib/job-filters.ts");
const { ACTIVE_JOB_CONDITION } = await import("../../app/lib/job-active.ts");

let ok = 0, fail = 0;
const check = (n, c, extra = "") => { c ? ok++ : fail++; console.log(`${c ? "PASSOU" : "FALHOU"}  ${n}${c ? "" : `  (${extra})`}`); };
const all = { salary: true, category: true, description: true };

check("id coletada", JSON.stringify(parsePublicJobId("mysql-12")) === '{"origin":"mysql","id":12}');
check("id de recrutador", JSON.stringify(parsePublicJobId("recruiter-3")) === '{"origin":"recruiter","id":3}');
check("só número é vaga coletada", JSON.stringify(parsePublicJobId("12")) === '{"origin":"mysql","id":12}');
for (const bad of ["", "0", "-1", "employer-1", "recruiter-", "recruiter-0", "recruiter-01", "mysql-1;DROP", "1 OR 1=1", "recruiter-12345678901", "RECRUITER-1", " 1"]) {
  check(`id inválido "${bad}"`, parsePublicJobId(bad) === null);
}
check("publicJobId", publicJobId("recruiter", 5) === "recruiter-5" && publicJobId("mysql", "7") === "mysql-7");

const plain = { recruiter: false, convert: null };
check("sem a tabela de recrutadores é só a tabela jobs", jobsFrom(plain, all) === "jobs" && originSelect(false) === "'mysql' AS origin");
const union = jobsFrom({ recruiter: true, convert: null }, all);
check("união só com vagas ativas", /FROM employer_jobs WHERE status = 'Ativa'/.test(union) && /UNION ALL/.test(union));
check("união nunca lê o dono nem o e-mail", !/user_id|email/i.test(union));
check("a união tem apelido jobs e coluna origin", /\) AS jobs$/.test(union) && /'mysql' AS origin/.test(union) && originSelect(true) === "origin");
check("sem descrição, a união não carrega o texto grande", !/description/.test(jobsFrom({ recruiter: true, convert: null }, { ...all, description: false })));
check("sem salário/área na tabela jobs, entram como NULL", /NULL AS salary_min/.test(jobsFrom({ recruiter: true, convert: null }, { salary: false, category: false, description: false })));
// Duas noções de "ativa": coletada (link + 45 dias) e de recrutador (só status "Ativa").
const [collectedBranch, recruiterBranch] = union.split("UNION ALL");
check("união: a vaga coletada só entra se for ativa (45 dias, link)", collectedBranch.includes(ACTIVE_JOB_CONDITION));
check("união: a vaga de recrutador não tem prazo de 45 dias nem exige link", !/source_url|INTERVAL|fetched_at|apply_url/.test(recruiterBranch), recruiterBranch.slice(0, 200));
check("união: recrutador só pelo status Ativa", /status = 'Ativa'/.test(recruiterBranch) && !/ACTIVE|45/.test(recruiterBranch));
const filters = parseJobFilters(new URLSearchParams("search=x"));
check("sem a união, o WHERE da lista tem a regra de ativa", buildJobsQuery(filters, { salary: true }).where.includes(ACTIVE_JOB_CONDITION));
check("com a união, o WHERE não repete a regra (ela está no ramo jobs)", !buildJobsQuery(filters, { salary: true, origin: true }).where.includes("source_url"));
const converted = jobsFrom({ recruiter: true, convert: { charset: "utf8mb4", collation: "utf8mb4_unicode_ci" } }, all);
check("collation diferente: texto do recrutador é convertido", /CONVERT\(title USING utf8mb4\) COLLATE utf8mb4_unicode_ci/.test(converted));

// Contra o banco temporário.
const run = (from) => { try { return { out: sql(`SELECT COUNT(*) FROM ${from} WHERE title IS NOT NULL AND LOWER(TRIM(COALESCE(work_mode,''))) IN ('remote')`) }; } catch (e) { return { error: String(e.stderr || e.message) }; } };
const info = () => sql("SELECT table_name, character_set_name, collation_name FROM information_schema.columns WHERE table_schema = DATABASE() AND column_name = 'title' AND table_name IN ('jobs','employer_jobs') ORDER BY table_name");
const fakePool = () => ({ query: async () => [info().split("\n").map((line) => { const [table_name, charset, collation] = line.trim().split("\t"); return { table_name, charset, collation }; })] });
const original = sql("SELECT collation_name FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name='jobs' AND column_name='title'");
try {
  sql("ALTER TABLE jobs CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci");
  resetPublicSetup();
  let setup = await getPublicSetup(fakePool());
  check("mesma collation: nada é convertido", setup.recruiter && setup.convert === null, JSON.stringify(setup));
  check("mesma collation: a união roda", run(jobsFrom(setup, all)).out !== undefined, run(jobsFrom(setup, all)).error);

  sql("ALTER TABLE jobs CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
  resetPublicSetup();
  setup = await getPublicSetup(fakePool());
  check("collation diferente é detectada", setup.recruiter && setup.convert?.collation === "utf8mb4_unicode_ci", JSON.stringify(setup));
  const bad = run(jobsFrom({ recruiter: true, convert: null }, all));
  check("sem a conversão o MariaDB recusa a união (é o problema que a conversão evita)", bad.error !== undefined && /collation/i.test(bad.error), bad.out);
  const good = run(jobsFrom(setup, all));
  check("com a conversão a união roda", good.out !== undefined, good.error);
  check("e o resultado confere com as duas tabelas",
    Number(good.out) === Number(sql("SELECT COUNT(*) FROM jobs WHERE title IS NOT NULL AND LOWER(TRIM(COALESCE(work_mode,''))) IN ('remote')")) + Number(sql("SELECT COUNT(*) FROM employer_jobs WHERE status='Ativa' AND LOWER(TRIM(COALESCE(work_mode,''))) IN ('remote')")), good.out);
  check("sem descrição também roda", run(jobsFrom(setup, { ...all, description: false })).out !== undefined);
} finally {
  sql(`ALTER TABLE jobs CONVERT TO CHARACTER SET utf8mb4 COLLATE ${original.replace(/[^a-z0-9_]/gi, "")}`);
  resetPublicSetup();
}
check("collation da tabela jobs restaurada", sql("SELECT collation_name FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name='jobs' AND column_name='title'") === original);

console.log(`${ok} de ${ok + fail} passaram`);
process.exit(fail ? 1 : 0);
