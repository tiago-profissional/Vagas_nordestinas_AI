// Card #76: busca de vagas com filtros (leitura). Semeia vagas no banco TEMPORÁRIO.
import { call, check, summary, sql, waitServer, XSS, SQLI } from "./helpers.mjs";

await waitServer();
sql("DELETE FROM jobs WHERE source IN ('TesteA','TesteB')");
const seed = (title, extra = {}) => {
  const j = { source: "TesteA", company: "Empresa Z76", work_mode: "remote", seniority: "", employment_type: "CLT", city: "Recife", state: "PE", min: "NULL", max: "NULL", days: 0, description: "", ...extra };
  sql(`INSERT INTO jobs (source,source_url,title,company,description,work_mode,seniority,employment_type,city,state,salary_min,salary_max,published_at)
       VALUES ('${j.source}','https://exemplo.test/${encodeURIComponent(title)}','${title}','${j.company}','${j.description}','${j.work_mode}','${j.seniority}','${j.employment_type}','${j.city}','${j.state}',${j.min},${j.max},NOW() - INTERVAL ${j.days} DAY)`);
};
seed("Z76 Dev React Junior", { min: 3000, max: 4000, description: "react e node" });
seed("Z76 Analista Senior", { source: "TesteB", work_mode: "onsite", employment_type: "PJ", city: "Natal", state: "RN", min: 9000, max: 12000, days: 20 });
seed("Z76 Dados Pleno", { work_mode: "hybrid", city: "Fortaleza", state: "CE", days: 3, description: "python" });
seed("Z76 100% remoto", { days: 60 });
for (let i = 0; i < 32; i++) seed(`Z76 Lote ${i}`, { company: "Z76 Lote Co", days: 90 });

const get = (q) => call(null, "GET", `/portal/api/database-jobs?${q}`);
const titles = (r) => (r.data.jobs || []).map((j) => j.title);
const only = (r, ...expected) => r.status === 200 && r.data.totalCount === expected.length && expected.every((t) => titles(r).includes(t));

let r = await get("search=Z76");
check("busca por texto, 30 por página", r.status === 200 && r.data.totalCount === 36 && r.data.jobs.length === 30 && r.data.totalPages === 2);
r = await get("search=Z76&page=2");
check("segunda página", r.data.jobs.length === 6 && r.data.page === 2);
check("ordem padrão: mais recente primeiro", titles(await get("search=Z76"))[0] === "Z76 Dev React Junior");
check("modalidade", only(await get("search=Z76&mode=hybrid"), "Z76 Dados Pleno"));
check("estado", only(await get("search=Z76&state=RN"), "Z76 Analista Senior"));
check("cidade", only(await get("search=Z76&city=Fortaleza"), "Z76 Dados Pleno"));
check("senioridade", only(await get("search=Z76&seniority=senior"), "Z76 Analista Senior"));
check("contrato", only(await get("search=Z76&employmentType=pj"), "Z76 Analista Senior"));
check("período 7 dias", only(await get("search=Z76&period=7"), "Z76 Dev React Junior", "Z76 Dados Pleno"));
check("fonte", only(await get("search=Z76&source=TesteB"), "Z76 Analista Senior"));
check("tecnologias (ou)", only(await get("search=Z76&tech=node,python"), "Z76 Dev React Junior", "Z76 Dados Pleno"));
check("salário mínimo", only(await get("search=Z76&minSalary=5000"), "Z76 Analista Senior"));
check("com salário", (await get("search=Z76&salary=with")).data.totalCount === 2);
check("sem salário", (await get("search=Z76&salary=without")).data.totalCount === 34);
check("ordenar por salário", titles(await get("search=Z76&sort=salary"))[0] === "Z76 Analista Senior");
check("ordenar por relevância", titles(await get("search=Z76&tech=python&sort=relevance"))[0] === "Z76 Dados Pleno");
check("filtros combinados", only(await get("search=Z76&state=PE&seniority=junior&tech=react&mode=remote"), "Z76 Dev React Junior"));
r = await get("search=Z76&state=CE&mode=onsite");
check("sem resultado devolve lista vazia", r.status === 200 && r.data.totalCount === 0 && r.data.jobs.length === 0);
check("% é texto, não curinga", only(await get(`search=${encodeURIComponent("Z76 100%")}`), "Z76 100% remoto"));
r = await get("search=Z76&state=XX&mode=zzz&seniority=ninja&sort=drop&page=-3&period=999&minSalary=abc");
check("valores inválidos são ignorados", r.status === 200 && r.data.totalCount === 36 && r.data.page === 1);
check("página gigante não quebra", (await get("page=999999")).status === 200);

const before = sql("SELECT COUNT(*) FROM jobs");
for (const key of ["search", "location", "city", "tech", "source", "state", "sort", "mode", "seniority", "employmentType", "period", "minSalary", "salary", "page"]) {
  r = await get(`${key}=${encodeURIComponent(SQLI)}`);
  check(`injeção SQL em ${key}`, r.status === 200 && Array.isArray(r.data.jobs));
}
check("banco intacto", sql("SELECT COUNT(*) FROM jobs") === before && Number(sql("SELECT COUNT(*) FROM users")) >= 0);
r = await get(`search=${encodeURIComponent(XSS)}`);
check("script na busca não volta na resposta", r.status === 200 && !r.text.includes("<script>"));
check("texto enorme é cortado sem erro", (await get(`search=${"a".repeat(5000)}&tech=${"b,".repeat(500)}`)).status === 200);
check("ID inválido continua 400", (await get("id=abc")).status === 400);
for (const path of ["/portal?state=PE&sort=recent", "/portal/jobs?tech=react&page=2"]) {
  check(`tela abre com filtros na URL ${path}`, (await call(null, "GET", path, undefined, { Accept: "text/html" })).status === 200);
}
sql("DELETE FROM jobs WHERE source IN ('TesteA','TesteB')");
summary();
