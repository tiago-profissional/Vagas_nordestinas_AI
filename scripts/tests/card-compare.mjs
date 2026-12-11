// Página /dashboard/compare: teste de API no ambiente isolado.
import { call, check, signup, sql, summary, waitServer, SQLI, XSS } from "./helpers.mjs";

await waitServer();
let r = await call(null, "GET", "/api/compare");
check("sem login: lista -> 401", r.status === 401, r.status);
r = await call(null, "GET", "/api/compare/mysql-1");
check("sem login: evidências -> 401", r.status === 401, r.status);

const A = await signup("cmpa");
const B = await signup("cmpb");
r = await call(A.cookie, "GET", "/api/compare");
check("sem currículo: resume null e nenhuma vaga", r.status === 200 && r.data.resume === null && r.data.jobs.length === 0, r.status);

sql("DELETE FROM jobs WHERE title LIKE 'Zcmp%'"); // pode rodar de novo no mesmo banco
const seed = (title, description, mode) => sql(`INSERT INTO jobs (source,source_url,title,company,description,work_mode,city,state,published_at)
  VALUES ('t','https://exemplo.test/${encodeURIComponent(title)}','${title}','Empresa','${description}','${mode}','Recife','PE',NOW()); SELECT LAST_INSERT_ID();`);
const good = seed("Zcmp Dev React", "Precisamos de React, Python e SQL.", "remote");
seed("Zcmp Dev Java", "Precisamos de Java e Spring.", "onsite");

const profile = JSON.stringify({
  name: "Teste", email: "", phone: "", location: "Recife", summary: "", totalExperience: "2 anos",
  skills: ["React", "Python", "SQL"], languages: [], experience: [], education: [], projects: [],
});
sql(`INSERT INTO portal_resumes (user_id, version, original_name, stored_name, file_kind, status, profile_json)
  VALUES (${A.id}, 1, 'a.docx', 'x', 'docx', 'completed', '${profile}')`);
r = await call(A.cookie, "GET", "/api/compare");
check("currículo não confirmado não é usado", r.status === 200 && r.data.resume === null, r.status);
sql(`UPDATE portal_resumes SET confirmed_json = profile_json, confirmed_at = NOW(), confirmed_revision = 1 WHERE user_id = ${A.id}`);

r = await call(A.cookie, "GET", "/api/compare?q=Zcmp");
check("confirmado: a vaga certa vem primeiro", r.status === 200 && r.data.jobs[0]?.job.id === `mysql-${good}`, r.status);
// Com o serviço de IA ligado a nota mistura termos e semelhança de texto (engine "python"): alta, mas não precisa ser 100.
const python = r.data.engine === "python";
const top = r.data.jobs[0];
check("nota alta e termos encontrados", (python ? top?.score >= 70 && top.score <= 100 : top?.score === 100) && top.matched.length === 3, JSON.stringify(top?.score));
check("a outra vaga fica com nota 0", r.data.jobs[1]?.score === 0);
r = await call(A.cookie, "GET", "/api/compare?q=Zcmp&mode=presencial");
check("filtro de modalidade", r.data.jobs.length === 1 && r.data.jobs[0].job.mode === "presencial");
// Área profissional e "incluir vagas que não informam".
const hex = (text) => `CONVERT(0x${Buffer.from(text).toString("hex")} USING utf8mb4)`;
sql(`UPDATE jobs SET category=${hex("Tecnologia")} WHERE title='Zcmp Dev React'`);
sql(`UPDATE jobs SET category=${hex("Compras & Logística")} WHERE title='Zcmp Dev Java'`);
sql("INSERT INTO jobs (source,source_url,title,company,description,published_at) VALUES ('t','https://exemplo.test/zcmp-sd','Zcmp Sem Dados','Empresa','Texto.',NOW())");
const names = (res) => res.data.jobs.map(({ job }) => job.title).sort().join("|");
r = await call(A.cookie, "GET", "/api/compare?q=Zcmp");
check("as áreas existentes vêm para o filtro", ["Tecnologia", "Compras & Logística"].every((a) => r.data.areas.includes(a)), r.data.areas);
check("a vaga leva a sua área; sem área fica vazia",
  r.data.jobs.find(({ job }) => job.title === "Zcmp Dev React")?.job.area === "Tecnologia" && r.data.jobs.find(({ job }) => job.title === "Zcmp Sem Dados")?.job.area === "");
r = await call(A.cookie, "GET", "/api/compare?q=Zcmp&area=Tecnologia");
check("filtro de área", names(r) === "Zcmp Dev React", names(r));
r = await call(A.cookie, "GET", `/api/compare?q=Zcmp&area=${encodeURIComponent("Compras & Logística")}`);
check("área com & e acento", names(r) === "Zcmp Dev Java", names(r));
r = await call(A.cookie, "GET", "/api/compare?q=Zcmp&mode=presencial");
check("modalidade inclui a vaga que não informa", names(r) === "Zcmp Dev Java|Zcmp Sem Dados", names(r));
check("quem confirma a modalidade vem antes de quem não informa", r.data.jobs[0]?.job.title === "Zcmp Dev Java", r.data.jobs.map(({ job }) => job.title).join("|"));
r = await call(A.cookie, "GET", "/api/compare?q=Zcmp&mode=presencial&modeUnknown=0");
check("desligado, só quem informa", names(r) === "Zcmp Dev Java", names(r));
r = await call(B.cookie, "GET", "/api/compare");
check("B não recebe o currículo de A", r.status === 200 && r.data.resume === null);

for (const bad of [SQLI, XSS, "%", "_"]) {
  r = await call(A.cookie, "GET", `/api/compare?q=${encodeURIComponent(bad)}&location=${encodeURIComponent(bad)}&mode=x&sort=x`);
  check(`entrada hostil ${JSON.stringify(bad.slice(0, 8))} -> 200 sem vagas`, r.status === 200 && r.data.jobs.length === 0, r.status);
}
check("tabela users intacta", Number(sql("SELECT COUNT(*) FROM users")) >= 2);

r = await call(A.cookie, "GET", `/api/compare/mysql-${good}`);
check("evidências com trecho da vaga", r.status === 200 && (python ? r.data.score >= 70 && r.data.score <= 100 : r.data.score === 100) && r.data.matched_skills.some((e) => /Python/.test(e.job_excerpt)), r.status);
check("a explicação diz de onde veio a nota", r.data.engine === (python ? "python" : "rules"), r.data.engine);
r = await call(B.cookie, "GET", `/api/compare/mysql-${good}`);
check("B sem currículo -> 409", r.status === 409, r.status);
r = await call(A.cookie, "GET", "/api/compare/mysql-999999");
check("vaga inexistente -> 404", r.status === 404, r.status);
r = await call(A.cookie, "GET", "/api/compare/abc");
check("id inválido -> 404", r.status === 404, r.status);
summary();
