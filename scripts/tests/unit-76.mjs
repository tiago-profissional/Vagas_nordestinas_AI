// Card #76: leitura da URL, montagem do SQL e filtro local (sem servidor).
import "./ts-hooks.mjs";
const { parseJobFilters, jobFiltersToQuery, buildJobsQuery, filterJobsLocally, likePattern, hasActiveJobFilters, hasUnknownGroup, EMPTY_JOB_FILTERS } = await import("../../app/lib/job-filters.ts");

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
check("local: pleno acha mid_level", found("seniority=pleno&seniorityUnknown=0") === "7" && found("seniority=pleno") === "7,8");
check("SQL do estado recebe sigla e nome", sql("state=PI").params.join(",") === "PI,PIAUÍ");
// "Incluir vagas que não informam": ligado por padrão, sem supor valor nenhum.
check("incluir não informadas começa ligado", parse("").modeUnknown && parse("").seniorityUnknown && parse("").contractUnknown);
check("desligar vai para a URL e volta", jobFiltersToQuery(parse("mode=remote&modeUnknown=0")).toString() === "mode=remote&modeUnknown=0" && !parse("mode=remote&modeUnknown=0").modeUnknown);
check("sem o filtro escolhido, a opção não suja a URL nem conta como filtro", jobFiltersToQuery(parse("modeUnknown=0&seniorityUnknown=0&contractUnknown=0")).toString() === "" && !hasActiveJobFilters(parse("modeUnknown=0")));
check("valor estranho na opção fica ligado", parse(`mode=remote&modeUnknown=${EVIL}`).modeUnknown);
for (const flags of ["", "&modeUnknown=0&seniorityUnknown=0&contractUnknown=0"]) {
  const q = sql(`mode=onsite&seniority=especialista&employmentType=clt${flags}`);
  check(`nº de ? bate (não informadas ${flags ? "fora" : "dentro"})`, count(q.where) === q.params.length);
}
check("sem filtro, nada de modalidade, nível ou contrato no SQL", !/work_mode|seniority|employment_type/.test(sql("").where));

const mixed = [
  { id: 1, title: "Vendedor", work_mode: "remote", employment_type: "CLT", seniority: "junior" },
  { id: 2, title: "Vendedor", work_mode: "onsite", employment_type: "PJ", seniority: "senior" },
  { id: 3, title: "Motorista" },
  { id: 4, title: "Cozinheiro", work_mode: "Não informado", employment_type: "Não informado", seniority: "unknown" },
];
const mix = (q) => filterJobsLocally(mixed.map((j) => ({ ...j })), parse(q), now).map((j) => j.id).sort().join(",");
check("modalidade com e sem as não informadas", mix("mode=remote") === "1,3,4" && mix("mode=remote&modeUnknown=0") === "1");
check("contrato com e sem as não informadas", mix("employmentType=clt") === "1,3,4" && mix("employmentType=clt&contractUnknown=0") === "1");
check("nível com e sem as não informadas", mix("seniority=junior") === "1,3,4" && mix("seniority=junior&seniorityUnknown=0") === "1");
check("três filtros juntos", mix("mode=onsite&seniority=senior&employmentType=pj") === "2,3,4");

// Quem confirma o filtro vem primeiro, em qualquer ordenação.
const level = [
  { id: 1, title: "Auxiliar", work_mode: "", posted_at: "2026-12-04", salary_max: 9000 },
  { id: 2, title: "Auxiliar", work_mode: "remote", posted_at: "2026-11-01", salary_max: 1000 },
  { id: 3, title: "Auxiliar", posted_at: "2026-12-03", salary_max: 5000 },
  { id: 4, title: "Auxiliar", work_mode: "onsite", posted_at: "2026-12-05" },
];
const order = (q) => filterJobsLocally(level.map((j) => ({ ...j })), parse(q), now).map((j) => j.id).join(",");
check("local: confirmado primeiro, mesmo mais antigo", order("mode=remote") === "2,1,3");
check("local: confirmado primeiro também por salário", order("mode=remote&sort=salary") === "2,1,3");
check("local: sem aceitar não informadas, só o confirmado", order("mode=remote&modeUnknown=0") === "2");
check("local: sem filtro a ordem é a de sempre", order("") === "4,1,3,2");
const withOrder = sql("mode=remote&employmentType=clt&search=x&sort=relevance");
check("SQL: confirmados na frente, com os parâmetros certos",
  withOrder.orderBy.startsWith(withOrder.confirmed + " DESC") && count(withOrder.orderBy) === withOrder.orderParams.length
  && count(withOrder.confirmed) === withOrder.confirmedParams.length && count(withOrder.sortBy) === withOrder.sortParams.length);
check("SQL: sem filtro que aceite não informada, a ordem não muda", sql("mode=remote&modeUnknown=0").orderBy === sql("").orderBy && sql("").confirmed === "0");
check("aviso de dois grupos só quando algum filtro aceita não informadas",
  hasUnknownGroup(parse("mode=remote")) && !hasUnknownGroup(parse("mode=remote&modeUnknown=0")) && !hasUnknownGroup(parse("")));

const words = [
  { id: 1, title: "Enfermeiro de Internação" }, { id: 2, title: "Instalador de Internet" }, { id: 3, title: "Cozinheiro Principal" },
  { id: 4, title: "Estagiária de Pedagogia" }, { id: 5, title: "Auxiliar Jr." }, { id: 6, title: "Software Intern" },
];
const word = (q) => filterJobsLocally(words.map((j) => ({ ...j })), parse(q), now).map((j) => j.id).sort().join(",");
check("estágio só por palavra inteira", word("seniority=estagio&seniorityUnknown=0") === "4,6");
check("principal no título não vira especialista", word("seniority=especialista&seniorityUnknown=0") === "");
check("nível escrito no título não entra como não informado", word("seniority=senior") === "1,2,3");

console.log(`\n${ok} de ${ok + fail} passaram`);
process.exitCode = fail ? 1 : 0;
