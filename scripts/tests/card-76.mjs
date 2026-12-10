// Card #76: busca de vagas com filtros (leitura). Semeia vagas no banco TEMPORÁRIO.
import { call, check, summary, sql, waitServer, XSS, SQLI } from "./helpers.mjs";

await waitServer();
sql("DELETE FROM jobs WHERE source IN ('TesteA','TesteB')");
const seed = (title, extra = {}) => {
  const j = { source: "TesteA", company: "Empresa Z76", work_mode: "remote", seniority: "", employment_type: "CLT", city: "Recife", state: "PE", min: "NULL", max: "NULL", days: 0, description: "", category: "Outros", ...extra };
  sql(`INSERT INTO jobs (source,source_url,title,company,description,work_mode,seniority,employment_type,city,state,salary_min,salary_max,published_at,category)
       VALUES ('${j.source}','https://exemplo.test/${encodeURIComponent(title)}','${title}','${j.company}','${j.description}','${j.work_mode}','${j.seniority}','${j.employment_type}','${j.city}','${j.state}',${j.min},${j.max},NOW() - INTERVAL ${j.days} DAY,'${j.category}')`);
};
seed("Z76 Dev React Junior", { min: 3000, max: 4000, description: "react e node", category: "Tecnologia" });
seed("Z76 Analista Senior", { source: "TesteB", work_mode: "onsite", employment_type: "PJ", city: "Natal", state: "RN", min: 9000, max: 12000, days: 20, category: "Vendas" });
seed("Z76 Dados Pleno", { work_mode: "hybrid", city: "Fortaleza", state: "CE", days: 3, description: "python z76", category: "Tecnologia" });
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
check("senioridade", only(await get("search=Z76&seniority=senior&seniorityUnknown=0"), "Z76 Analista Senior"));
check("contrato", only(await get("search=Z76&employmentType=pj"), "Z76 Analista Senior"));
check("período 7 dias", only(await get("search=Z76&period=7"), "Z76 Dev React Junior", "Z76 Dados Pleno"));
check("fonte", only(await get("search=Z76&source=TesteB"), "Z76 Analista Senior"));
check("área", only(await get("search=Z76&area=Tecnologia"), "Z76 Dev React Junior", "Z76 Dados Pleno"));
r = await get("search=Z76&area=Vendas");
check("área chega na lista", r.data.jobs[0]?.area === "Vendas");
check("áreas existentes viram opções do filtro", ["Outros", "Tecnologia", "Vendas"].every((a) => r.data.facets.areas.includes(a)));
check("área chega no detalhe", (await get(`id=${r.data.jobs[0].id.replace("mysql-", "")}`)).data.jobs[0]?.area === "Vendas");
check("salário mínimo", only(await get("search=Z76&minSalary=5000"), "Z76 Analista Senior"));
check("com salário", (await get("search=Z76&salary=with")).data.totalCount === 2);
check("sem salário", (await get("search=Z76&salary=without")).data.totalCount === 34);
check("ordenar por salário", titles(await get("search=Z76&sort=salary"))[0] === "Z76 Analista Senior");
check("ordenar por relevância", titles(await get("search=Z76&sort=relevance"))[0] === "Z76 Dados Pleno");
check("filtros combinados", only(await get("search=Z76&state=PE&seniority=junior&area=Tecnologia&mode=remote"), "Z76 Dev React Junior"));
r = await get("search=Z76&state=CE&mode=onsite");
check("sem resultado devolve lista vazia", r.status === 200 && r.data.totalCount === 0 && r.data.jobs.length === 0);
check("% é texto, não curinga", only(await get(`search=${encodeURIComponent("Z76 100%")}`), "Z76 100% remoto"));
r = await get("search=Z76&state=XX&mode=zzz&seniority=ninja&sort=drop&page=-3&period=999&minSalary=abc");
check("valores inválidos são ignorados", r.status === 200 && r.data.totalCount === 36 && r.data.page === 1);
check("página gigante não quebra", (await get("page=999999")).status === 200);

const before = sql("SELECT COUNT(*) FROM jobs");
for (const key of ["search", "location", "city", "area", "source", "state", "sort", "mode", "seniority", "employmentType", "period", "minSalary", "salary", "page"]) {
  r = await get(`${key}=${encodeURIComponent(SQLI)}`);
  check(`injeção SQL em ${key}`, r.status === 200 && Array.isArray(r.data.jobs));
}
check("banco intacto", sql("SELECT COUNT(*) FROM jobs") === before && Number(sql("SELECT COUNT(*) FROM users")) >= 0);
r = await get(`search=${encodeURIComponent(XSS)}`);
check("script na busca não volta na resposta", r.status === 200 && !r.text.includes("<script>"));
check("texto enorme é cortado sem erro", (await get(`search=${"a".repeat(5000)}&area=${"b".repeat(5000)}`)).status === 200);
check("ID inválido continua 400", (await get("id=abc")).status === 400);
for (const path of ["/portal?state=PE&sort=recent", "/portal/jobs?area=Tecnologia&page=2"]) {
  check(`tela abre com filtros na URL ${path}`, (await call(null, "GET", path, undefined, { Accept: "text/html" })).status === 200);
}
// Como o scraper grava: estado por extenso e "mid_level". Os acentos vão em hexadecimal.
const utf8 = (text) => `CONVERT(0x${Buffer.from(text).toString("hex")} USING utf8mb4)`;
for (const [title, state, area] of [["Y76 Enfermeiro", "Paraíba", "Saúde"], ["Y76 Pedreiro", "Rio Grande do Norte", "Construção"]]) {
  sql(`INSERT INTO jobs (source,source_url,title,company,state,seniority,category,published_at)
       VALUES ('TesteA','https://exemplo.test/y76','${title}','Y76',${utf8(state)},'mid_level',${utf8(area)},NOW())`);
}
check("sigla acha estado por extenso", only(await get("search=Y76&state=PB"), "Y76 Enfermeiro") && only(await get("search=Y76&state=RN"), "Y76 Pedreiro"));
check("área com acento", only(await get(`search=Y76&area=${encodeURIComponent("Saúde")}`), "Y76 Enfermeiro"));
check("pleno acha mid_level", (await get("search=Y76&seniority=pleno")).data.totalCount === 2);

// "Incluir vagas que não informam": vazio, NULL e título com palavras parecidas.
const plain = (title, extra = {}) => {
  const j = { work_mode: "NULL", seniority: "NULL", employment_type: "NULL", ...extra };
  sql(`INSERT INTO jobs (source,source_url,title,company,work_mode,seniority,employment_type,published_at)
       VALUES ('TesteA','https://exemplo.test/x76',${utf8(title)},'X76',${j.work_mode},${j.seniority},${j.employment_type},NOW())`);
};
plain("X76 Remoto CLT Junior", { work_mode: "'remote'", seniority: "'junior'", employment_type: "'clt'" });
plain("X76 Presencial PJ Senior", { work_mode: "'onsite'", seniority: "'senior'", employment_type: "'pj'" });
plain("X76 Sem nada");
plain("X76 Vazios", { work_mode: "''", seniority: "'  '", employment_type: "''" });
plain("X76 Enfermeiro de Internação");
plain("X76 Estagiária de Pedagogia");
plain("X76 Cozinheiro Principal");
// Ordem: quem confirma o filtro vem antes, mesmo sendo mais antigo.
const ordered = (title, extra) => sql(`INSERT INTO jobs (source,source_url,title,company,work_mode,employment_type,published_at)
  VALUES ('TesteA','https://exemplo.test/o76','${title}','O76',${extra.mode},${extra.contract},NOW() - INTERVAL ${extra.days} DAY)`);
ordered("O76 Confirma dois", { mode: "'remote'", contract: "'clt'", days: 40 });
ordered("O76 Confirma um", { mode: "'remote'", contract: "NULL", days: 20 });
ordered("O76 Nao informa recente", { mode: "NULL", contract: "NULL", days: 0 });
ordered("O76 Nao informa antiga", { mode: "NULL", contract: "NULL", days: 30 });
const seq = async (q) => titles(await get(`search=O76&${q}`)).join("|");
check("confirmados primeiro, depois os que não informam por data",
  (await seq("mode=remote&employmentType=clt")) === "O76 Confirma dois|O76 Confirma um|O76 Nao informa recente|O76 Nao informa antiga", await seq("mode=remote&employmentType=clt"));
check("a ordenação escolhida vale dentro de cada grupo",
  (await seq("mode=remote")) === "O76 Confirma um|O76 Confirma dois|O76 Nao informa recente|O76 Nao informa antiga" && (await seq("mode=remote&sort=salary")).startsWith("O76 Confirma um|O76 Confirma dois|"));
check("sem filtro a ordem continua por data", (await seq("")) === "O76 Nao informa recente|O76 Confirma um|O76 Nao informa antiga|O76 Confirma dois");
check("desligada a opção, só os confirmados", (await seq("mode=remote&modeUnknown=0")) === "O76 Confirma um|O76 Confirma dois");
const x = async (q) => titles(await get(`search=X76&${q}`)).map((t) => t.slice(4)).sort().join("|");
const SILENT = ["Cozinheiro Principal", "Enfermeiro de Internação", "Sem nada", "Vazios"];
const list = (...names) => names.sort().join("|");
check("modalidade inclui quem não informa", (await x("mode=remote")) === list("Remoto CLT Junior", "Estagiária de Pedagogia", ...SILENT));
check("modalidade só quem informa", (await x("mode=remote&modeUnknown=0")) === "Remoto CLT Junior");
check("contrato inclui quem não informa", (await x("employmentType=pj")) === list("Presencial PJ Senior", "Estagiária de Pedagogia", ...SILENT));
check("contrato só quem informa", (await x("employmentType=pj&contractUnknown=0")) === "Presencial PJ Senior");
check("nível inclui só quem não diz nível nenhum", (await x("seniority=junior")) === list("Remoto CLT Junior", ...SILENT));
check("estágio não pega Internação", (await x("seniority=estagio&seniorityUnknown=0")) === "Estagiária de Pedagogia");
check("principal no título não vira especialista", (await x("seniority=especialista&seniorityUnknown=0")) === "");
check("a vaga sem dado volta vazia, sem valor suposto", (await get("search=X76 Sem")).data.jobs.every((j) => j.work_mode === "" && j.seniority === "" && j.employment_type === ""));
sql("DELETE FROM jobs WHERE source IN ('TesteA','TesteB')");
summary();
