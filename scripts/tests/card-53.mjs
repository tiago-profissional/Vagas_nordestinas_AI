// #53 compartilhar vaga: link canônico e metadados, no ambiente isolado.
import { call, check, sql, summary, waitServer, XSS } from "./helpers.mjs";

await waitServer();
sql("DELETE FROM jobs WHERE source='T53'"); // pode rodar de novo no mesmo banco
const id = sql(`INSERT INTO jobs (source,source_url,title,company,description,city,state) VALUES ('T53','https://exemplo.test/vaga-53','Dev Zshare','Acme Share',
  '<p>Vaga <b>remota</b> de React.</p><script>alert(53)</script>','Natal','RN'); SELECT LAST_INSERT_ID();`);
// Robôs de prévia (WhatsApp, Facebook) recebem os metadados já dentro do <head>.
const page = (path, headers = {}) => call(null, "GET", path, undefined, { Accept: "text/html", "User-Agent": "facebookexternalhit/1.1", ...headers });
const meta = (html, key) => html.match(new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)"`))?.[1] || "";
const canonical = (html) => html.match(/<link rel="canonical" href="([^"]*)"/)?.[1] || "";

let r = await page(`/portal/jobs/mysql-${id}`);
check("a página da vaga abre", r.status === 200, r.status);
check("título da prévia é o da vaga", meta(r.text, "og:title") === "Dev Zshare · Acme Share", meta(r.text, "og:title"));
const description = meta(r.text, "og:description");
check("descrição em texto puro, com o local", description.includes("Natal, RN") && description.includes("Vaga remota de React."), description);
check("script da descrição não entra na prévia", !description.includes("alert") && !description.includes("&lt;"));
check("link canônico usa o endereço do site", canonical(r.text) === `https://vagasnordestinas.com/portal/jobs/mysql-${id}`, canonical(r.text));
check("imagem de prévia presente", meta(r.text, "og:image").endsWith("/logo-vagas-nordestinas.png"));
check("cartão do Twitter", meta(r.text, "twitter:card") === "summary_large_image");

r = await page(`/portal/jobs/mysql-${id}?ref=x`, { "X-Forwarded-Host": "malicioso.example" });
check("Host forjado não muda o canônico", canonical(r.text) === `https://vagasnordestinas.com/portal/jobs/mysql-${id}`, canonical(r.text));
r = await page("/portal/jobs/mysql-999999");
check("vaga inexistente usa os dados do portal", r.status === 200 && meta(r.text, "og:title") === "Vagas Nordestinas", meta(r.text, "og:title"));
r = await page("/portal/jobs/employer-1");
check("vaga de empregador não expõe dados no link", meta(r.text, "og:title") === "Vagas Nordestinas");
r = await page(`/portal/jobs/${encodeURIComponent(XSS)}`);
check("id malicioso não vira HTML", !r.text.includes("<img src=x onerror=alert(2)>"), r.status);
summary();
