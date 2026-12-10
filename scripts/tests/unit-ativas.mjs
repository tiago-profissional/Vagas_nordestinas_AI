// Fase 5: regra de vaga ativa (SQL) aplicada pelo montador de consultas. Sem servidor.
import "./ts-hooks.mjs";
const { ACTIVE_JOB_CONDITION, ACTIVE_JOB_BY_ID, ACTIVE_WINDOW_DAYS } = await import("../../app/lib/job-active.ts");
const { buildJobsQuery, parseJobFilters, EMPTY_JOB_FILTERS } = await import("../../app/lib/job-filters.ts");

let ok = 0, fail = 0;
const check = (n, c) => { c ? ok++ : fail++; console.log(`${c ? "PASSOU" : "FALHOU"}  ${n}`); };
const count = (s) => (s.match(/\?/g) || []).length;
const where = (q = "", salary = true) => buildJobsQuery(parseJobFilters(new URLSearchParams(q)), { salary });

check("janela de 45 dias", ACTIVE_WINDOW_DAYS === 45 && ACTIVE_JOB_CONDITION.includes("INTERVAL 45 DAY"));
check("medida em UTC, não no relógio do servidor", ACTIVE_JOB_CONDITION.includes("UTC_TIMESTAMP()") && !/\bNOW\(\)/.test(ACTIVE_JOB_CONDITION));
check("exige URL preenchida http ou https", /TRIM\(source_url\) <> ''/.test(ACTIVE_JOB_CONDITION) && ACTIVE_JOB_CONDITION.includes("'http://%'") && ACTIVE_JOB_CONDITION.includes("'https://%'"));
check("vale a data mais recente entre coleta e publicação", ACTIVE_JOB_CONDITION.includes("GREATEST(fetched_at, COALESCE(published_at, fetched_at))"));
check("sem parâmetros e entre parênteses", count(ACTIVE_JOB_CONDITION) === 0 && ACTIVE_JOB_CONDITION.startsWith("(") && ACTIVE_JOB_CONDITION.endsWith(")"));
check("busca por ID: um só ? e a regra", count(ACTIVE_JOB_BY_ID) === 1 && ACTIVE_JOB_BY_ID.startsWith("id = ? AND ") && ACTIVE_JOB_BY_ID.includes(ACTIVE_JOB_CONDITION));

for (const q of ["", "search=dev", "state=CE&mode=remote&period=7&sort=relevance&tech=react", "minSalary=3000&salary=with&sort=salary"]) {
  const built = where(q);
  check(`listagem/contagem/recomendações (${q || "sem filtro"}): regra presente`, built.where.includes(ACTIVE_JOB_CONDITION));
  check(`  e os ? continuam batendo com os parâmetros`, count(built.where) === built.params.length);
}
check("filtro de período usa UTC", where("period=7").where.includes("DATE_SUB(UTC_TIMESTAMP(), INTERVAL ? DAY)") && !where("period=7").where.includes("NOW()"));
check("regra continua com injeção descartada", !where(new URLSearchParams({ search: "' OR 1=1 --" }).toString()).where.includes("OR 1=1"));
check("a regra é a primeira a valer (AND, não OR)", where("search=x").where.startsWith("WHERE title IS NOT NULL AND TRIM(title) <> '' AND (\n  source_url"));
check("filtros vazios seguem iguais", JSON.stringify(parseJobFilters(new URLSearchParams(""))) === JSON.stringify(EMPTY_JOB_FILTERS));
console.log(`\n${ok} de ${ok + fail} passaram`);
process.exitCode = fail ? 1 : 0;
