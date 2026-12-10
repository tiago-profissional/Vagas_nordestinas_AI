// Fase 5: o portal só mostra vagas ativas (45 dias em UTC, URL http/https). Banco TEMPORÁRIO.
// Obs.: as fontes dos filtros ficam em cache por 5 minutos no servidor; a checagem delas é condicional.
import { call, check, signup, sql, summary, waitServer } from "./helpers.mjs";

await waitServer();
sql("DELETE FROM jobs WHERE source LIKE 'Zativa%'");
const URL_OK = "https://exemplo.test/vaga";
const seed = (name, { source = "ZativaOK", url = `'${URL_OK}/${name}'`, fetched = "UTC_TIMESTAMP()", published = "NULL" } = {}) =>
  sql(`INSERT INTO jobs (source,source_url,title,company,description,work_mode,city,state,published_at,fetched_at)
       VALUES ('${source}',${url},'Zativa ${name}','Empresa Zativa','Precisamos de React, Python e SQL.','remote','Recife','PE',${published},${fetched}); SELECT LAST_INSERT_ID();`);
const days = (n) => `DATE_SUB(UTC_TIMESTAMP(), INTERVAL ${n} DAY)`;
const hours = (n) => `DATE_SUB(UTC_TIMESTAMP(), INTERVAL ${n} HOUR)`;

const live = seed("recente");
const edge = seed("dia44", { fetched: days(44) });
const justInside = seed("44d23h", { fetched: hours(44 * 24 + 23) });
const justOutside = seed("45d1h", { source: "ZativaExp", fetched: hours(45 * 24 + 1) }); // a borda é em UTC, não no fuso do servidor
const reseen = seed("publicada-antiga-vista-hoje", { published: days(200) });
const upper = seed("http-maiusculo", { url: `'HTTP://EXEMPLO.TEST/up'` });
const expired = seed("dia46", { source: "ZativaExp", fetched: days(46) });
const expiredPublishedRecent = seed("fetch-antigo-publicada-recente", { fetched: days(60), published: days(2) });
const noUrl = seed("sem-url", { url: "NULL" });
const emptyUrl = seed("url-vazia", { url: "''" });
const ftp = seed("ftp", { url: "'ftp://exemplo.test/x'" });
const js = seed("javascript", { url: "'javascript:alert(1)'" });
const noFetch = seed("sem-fetched-at", { fetched: "NULL" });

const get = (q) => call(null, "GET", `/portal/api/database-jobs?${q}`);
const ids = (r) => (r.data.jobs || []).map((j) => j.id).sort();
const mysql = (...list) => list.map((id) => `mysql-${id}`).sort();
const visible = mysql(live, edge, justInside, reseen, upper, expiredPublishedRecent);

// Listagem, contagem e filtros
let r = await get("search=Zativa");
check("listagem: só as ativas", r.status === 200 && JSON.stringify(ids(r)) === JSON.stringify(visible), ids(r).join(","));
check("contagem bate com a listagem", r.data.totalCount === visible.length, r.data.totalCount);
for (const [name, query] of [["estado", "state=PE"], ["modalidade", "mode=remote"], ["período", "period=30"], ["ordem por relevância", "sort=relevance"], ["cidade", "city=Recife"]]) {
  r = await get(`search=Zativa&${query}`);
  const shown = ids(r);
  check(`filtro de ${name} não traz expiradas nem sem URL`, r.status === 200 && ![expired, justOutside, noUrl, emptyUrl, ftp, js, noFetch].some((id) => shown.includes(`mysql-${id}`)), shown.join(","));
}
r = await get("search=Zativa&period=1");
check("período de 24 h continua valendo sobre as ativas", r.status === 200 && ids(r).includes(`mysql-${live}`) && !ids(r).includes(`mysql-${edge}`) === true);

// Busca por ID
for (const [name, id] of [["recente", live], ["44 dias", edge], ["vista hoje, publicada há muito", reseen]]) {
  r = await get(`id=${id}`);
  check(`id: ${name} é encontrada`, r.status === 200 && r.data.jobs.length === 1 && r.data.jobs[0].id === `mysql-${id}`);
}
for (const [name, id] of [["46 dias", expired], ["45 dias e 1 hora", justOutside], ["sem URL", noUrl], ["URL vazia", emptyUrl], ["URL ftp", ftp], ["URL javascript", js], ["sem fetched_at", noFetch]]) {
  r = await get(`id=${id}`);
  check(`id: ${name} não é encontrada`, r.status === 200 && r.data.jobs.length === 0, JSON.stringify(r.data).slice(0, 80));
}

// Fontes dos filtros (cache de 5 min: só confere se o cache já refletiu o seed)
r = await get("search=Zativa");
if (r.data.facets?.sources?.includes("ZativaOK")) {
  check("fontes: só de vagas ativas", !r.data.facets.sources.includes("ZativaExp"));
}

// Compartilhamento (metadados Open Graph)
const meta = (html, key) => html.match(new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)"`))?.[1] || "";
const page = (id) => call(null, "GET", `/portal/jobs/mysql-${id}`, undefined, { Accept: "text/html", "User-Agent": "facebookexternalhit/1.1" });
r = await page(live);
check("compartilhar: vaga ativa mostra o título", meta(r.text, "og:title").startsWith("Zativa recente"), meta(r.text, "og:title"));
for (const [name, id] of [["expirada", expired], ["sem URL", noUrl], ["sem fetched_at", noFetch]]) {
  r = await page(id);
  check(`compartilhar: ${name} cai nos dados do portal`, r.status === 200 && meta(r.text, "og:title") === "Vagas Nordestinas", meta(r.text, "og:title"));
}

// Recomendações e comparação (exigem currículo confirmado)
const A = await signup("ativas");
const profile = JSON.stringify({
  name: "Teste", email: "", phone: "", location: "Recife", summary: "", totalExperience: "2 anos",
  skills: ["React", "Python", "SQL"], languages: [], experience: [], education: [], projects: [],
});
sql(`INSERT INTO portal_resumes (user_id, version, original_name, stored_name, file_kind, status, profile_json, confirmed_json, confirmed_at, confirmed_revision)
     VALUES (${A.id}, 1, 'a.docx', 'x', 'docx', 'completed', '${profile}', '${profile}', NOW(), 1)`);
const resumeId = sql(`SELECT id FROM portal_resumes WHERE user_id = ${A.id}`);
r = await call(A.cookie, "GET", "/api/compare?q=Zativa");
const ranked = (r.data.jobs || []).map((j) => j.job.id);
check("recomendações: só vagas ativas (até 5)", r.status === 200 && ranked.length > 0 && ranked.every((id) => visible.includes(id)), ranked.join(","));
r = await call(A.cookie, "GET", `/api/compare/mysql-${live}`);
check("evidências: vaga ativa", r.status === 200, r.status);
for (const [name, id] of [["expirada", expired], ["sem URL", noUrl], ["sem fetched_at", noFetch]]) {
  r = await call(A.cookie, "GET", `/api/compare/mysql-${id}`);
  check(`evidências: vaga ${name} -> 404`, r.status === 404, r.status);
  r = await call(A.cookie, "POST", `/api/resumes/${resumeId}/compare/mysql-${id}`, {});
  check(`comparar currículo: vaga ${name} -> 404`, r.status === 404, r.status);
}
r = await call(A.cookie, "POST", `/api/resumes/${resumeId}/compare/mysql-${live}`, {});
check("comparar currículo: vaga ativa -> 200", r.status === 200, r.status);

sql("DELETE FROM jobs WHERE source LIKE 'Zativa%'");
summary();
