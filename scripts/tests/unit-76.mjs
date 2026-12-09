// Card #76: leitura da URL, montagem do SQL e filtro local (sem servidor).
import { parseJobFilters, jobFiltersToQuery, buildJobsQuery, filterJobsLocally, likePattern, hasActiveJobFilters, EMPTY_JOB_FILTERS } from "../../app/lib/job-filters.ts";

let ok = 0, fail = 0;
const check = (n, c) => { c ? ok++ : fail++; console.log(`${c ? "PASSOU" : "FALHOU"}  ${n}`); };
const parse = (q) => parseJobFilters(new URLSearchParams(q));
const sql = (q, salary = true, category = true) => buildJobsQuery(parse(q), { salary, category });
const count = (s) => (s.match(/\?/g) || []).length;
const EVIL = "' OR 1=1; DROP TABLE jobs; --";

check("vazio vira padrão", JSON.stringify(parse("")) === JSON.stringify(EMPTY_JOB_FILTERS));
check("valores válidos", parse("state=pe&mode=hybrid&seniority=pleno&sort=salary&page=3&period=7").state === "PE");
const bad = parse("state=XX&mode=x&seniority=ninja&sort=id;DROP&page=-1&period=2&employmentType=zzz&minSalary=abc&salary=maybe&source=<x>");
check("inválidos são ignorados sem erro", bad.state === "" && bad.mode === "" && bad.seniority === "" && bad.sort === "recent" && bad.page === 1 && bad.period === "" && bad.employmentType === "" && bad.minSalary === "" && bad.salary === "" && bad.source === "");
check("parâmetro antigo remote=true vira modalidade remota", parse("remote=true").mode === "remote");
check("texto muito longo é cortado", parse(`search=${"a".repeat(500)}`).search.length === 100);
check("ida e volta pela URL", parse(jobFiltersToQuery(parse("search=react&state=CE&page=2&sort=relevance")).toString()).state === "CE");
check("URL limpa quando tudo é padrão", jobFiltersToQuery(EMPTY_JOB_FILTERS).toString() === "");
check("ordenar não conta como filtro", !hasActiveJobFilters(parse("sort=salary&page=2")) && hasActiveJobFilters(parse("area=Vendas")));
const BS = String.fromCharCode(92);
check("curingas do LIKE são escapados", likePattern("100%_" + BS) === ["%100", "%", "_", BS + "%"].join(BS));

for (const key of ["search", "location", "city"]) {
  const q = sql(new URLSearchParams({ [key]: EVIL, sort: "relevance" }).toString());
  check(`injeção em ${key}: texto nunca entra no SQL`, !q.where.includes("DROP") && !q.orderBy.includes("DROP") && q.params.some((p) => String(p).includes("DROP")));
}
const q2 = sql(new URLSearchParams({ sort: EVIL, source: EVIL, state: EVIL, mode: EVIL }).toString());
check("injeção em listas fechadas é descartada", !JSON.stringify(q2).includes("DROP"));
const full = sql("search=dev&location=recife&state=PE&city=Recife&mode=remote&seniority=junior&employmentType=clt&period=30&source=Adzuna&area=Tecnologia&minSalary=3000&salary=with&sort=relevance");
check("nº de ? bate com nº de parâmetros (where)", count(full.where) === full.params.length);
check("nº de ? bate com nº de parâmetros (order)", count(full.orderBy) === full.orderParams.length);
check("filtros combinados usam AND", full.where.split(" AND ").length >= 12);
check("ordem padrão: mais recentes", sql("").orderBy.startsWith("COALESCE(published_at, fetched_at) DESC"));
check("relevância sem termo cai em recentes", sql("sort=relevance").orderBy === sql("").orderBy);
check("ordem por salário", sql("sort=salary").orderBy.startsWith("COALESCE(salary_max"));
const noSalary = sql("minSalary=3000&salary=with&sort=salary", false);
check("sem colunas de salário no banco, nada de salário no SQL", !noSalary.where.includes("salary") && !noSalary.orderBy.includes("salary"));
check("área vira condição na coluna category", sql("area=Saúde").where.includes("category = ?") && sql("area=Saúde").params.join() === "Saúde");
check("sem a coluna category, área não entra no SQL", !sql("area=Saúde", true, false).where.includes("category"));
check("área inválida é ignorada", parse(new URLSearchParams({ area: EVIL }).toString()).area === "");
check("filtro antigo de tecnologias é ignorado", !hasActiveJobFilters(parse("tech=react")));

const jobs = [
  { id: 1, title: "Dev React Júnior", company: "A", city: "Recife", state: "PE", work_mode: "Remoto", employment_type: "CLT", posted_at: "2026-12-04", description: "react", area: "Tecnologia" },
  { id: 2, title: "Analista Sênior", company: "React Co", city: "Natal", state: "RN", work_mode: "Presencial", employment_type: "PJ", posted_at: "2026-10-01", salary_max: 9000 },
];
const now = new Date("2026-12-05T00:00:00Z");
const local = (q) => filterJobsLocally(jobs.map((j) => ({ ...j })), parse(q), now).map((j) => j.id).join(",");
check("local: por UF", local("state=RN") === "2");
check("local: senioridade ignora acento", local("seniority=junior") === "1" && local("seniority=senior") === "2");
check("local: período", local("period=7") === "1");
check("local: área", local("area=tecnologia") === "1" && local("area=Vendas") === "");
check("local: salário", local("salary=with") === "2" && local("minSalary=10000") === "");
check("local: ordem recente", local("") === "1,2");
check("local: relevância prioriza título", local("search=react&sort=relevance") === "1,2");

// Vagas do scraper: estado por extenso e senioridade "mid_level".
const scraped = [{ id: 7, title: "Enfermeiro", state: "Rio Grande do Norte", seniority: "mid_level" }, { id: 8, title: "Vendedor", state: "Paraiba" }];
const found = (q) => filterJobsLocally(scraped.map((j) => ({ ...j })), parse(q), now).map((j) => j.id).join(",");
check("local: sigla acha estado por extenso", found("state=RN") === "7" && found("state=PB") === "8");
check("local: pleno acha mid_level", found("seniority=pleno") === "7");
check("SQL do estado recebe sigla e nome", sql("state=PI").params.join(",") === "PI,PIAUÍ");
console.log(`\n${ok} de ${ok + fail} passaram`);
process.exitCode = fail ? 1 : 0;
