// Crédito com link das fontes que o exigem e nomes legíveis no filtro (sem servidor).
import { readdirSync, readFileSync } from "node:fs";
import { getSourceCredit, requiresCredit, sourceLabel } from "../../app/lib/source-credit.ts";

let ok = 0, fail = 0;
const check = (n, c) => { if (c) ok++; else fail++; console.log(`${c ? "PASSOU" : "FALHOU"}  ${n}`); };

const pages = {
  jobicy: ["Jobicy", "https://jobicy.com/jobs/1-dev"],
  himalayas: ["Himalayas", "https://himalayas.app/companies/x/jobs/dev"],
  remoteok: ["Remote OK", "https://remoteok.com/remote-jobs/1"],
  weworkremotely: ["We Work Remotely", "https://weworkremotely.com/remote-jobs/dev"],
};
for (const [source, [name, page]] of Object.entries(pages)) {
  const bySource = getSourceCredit({ source, sourceUrl: page, url: `${page}?utm_source=api` });
  check(`${source}: nome e link da página original`, bySource?.name === name && bySource.href === page);
  const byLink = getSourceCredit({ url: `${page}?utm_source=api` });
  check(`${source}: pelo link, quando não há fonte`, byLink?.name === name && byLink.href === `${page}?utm_source=api`);
  check(`${source}: nome no filtro`, sourceLabel(source) === name && requiresCredit(source));
}
check("fonte com maiúscula e espaço", getSourceCredit({ source: " Jobicy ", sourceUrl: pages.jobicy[1] })?.name === "Jobicy");
check("sem link da própria fonte, usa a página inicial dela", getSourceCredit({ source: "remoteok", url: "https://empresa.test/vaga" })?.href === "https://remoteok.com");
check("link perigoso nunca vira href", getSourceCredit({ source: "jobicy", sourceUrl: "javascript:alert(1)" })?.href === "https://jobicy.com");
check("domínio parecido não conta", getSourceCredit({ url: "https://jobicy.com.exemplo.com/1" }) === null && getSourceCredit({ url: "https://naojobicy.com/1" }) === null);
check("outras fontes não recebem este crédito", ["adzuna", "github_vagas", "quickin", "Recrutador"].every((source) => getSourceCredit({ source, url: pages.jobicy[1] }) === null));
check("nada informado não quebra", getSourceCredit({}) === null && getSourceCredit({ source: null, url: "x" }) === null);
check("GitHub e Quickin no filtro; desconhecida fica como está", sourceLabel("github_vagas") === "GitHub" && sourceLabel("quickin") === "Quickin" && sourceLabel("adzuna") === "adzuna" && sourceLabel("constructor") === "constructor");

// Regras dos termos que valem para o código todo.
const appDir = new URL("../../app/", import.meta.url);
const code = readdirSync(appDir, { recursive: true })
  .filter((file) => /\.(tsx?|jsx?)$/.test(file))
  .map((file) => readFileSync(new URL(file.replaceAll("\\", "/").split("/").map(encodeURIComponent).join("/"), appDir), "utf8"));
check("nenhum link com nofollow", !code.some((text) => /rel=[^>\n]*nofollow/i.test(text)));
check("nenhum JSON-LD de vaga", !code.some((text) => /application\/ld\+json|["']JobPosting["']/i.test(text)));

console.log(`\n${ok} de ${ok + fail} passaram`);
process.exitCode = fail ? 1 : 0;
