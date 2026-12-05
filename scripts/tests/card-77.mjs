// Card #77 (perfil: idioma, senioridade, pretensão): API e segurança.
import { call, check, signup, sql, summary, waitServer, SQLI } from "./helpers.mjs";

await waitServer();
const put = (cookie, professional) => call(cookie, "PUT", "/api/auth/profile", { professional_preferences: professional });
const prefs = (r) => r.data?.data?.professional_preferences;

let r = await put(null, { seniority: "pleno" });
check("sem login -> 401", r.status === 401, r.status);
const A = await signup("77a");
const Bu = await signup("77b");
r = await put(A.cookie, { seniority: "pleno", languages: [{ code: "pt", level: "nativo" }, { code: "en", level: "avancado" }], salary_min: 5000, salary_max: 8000, salary_currency: "BRL" });
check("salvar os 3 campos -> 200", r.status === 200 && prefs(r).seniority === "pleno" && prefs(r).languages.length === 2 && prefs(r).salary_max === 8000, r.status);
r = await call(A.cookie, "GET", "/api/auth/session");
check("campos persistem depois de recarregar", JSON.stringify(r.data).includes('"salary_min":5000'));
r = await put(A.cookie, { desired_role: "Dev" });
check("atualizar outro campo não apaga os novos", prefs(r).seniority === "pleno" && prefs(r).salary_min === 5000);

for (const [label, body] of [
  ["senioridade fora da lista", { seniority: "ninja" }], ["senioridade com SQL", { seniority: SQLI }],
  ["idioma fora da lista", { languages: [{ code: "xx", level: "nativo" }] }], ["idiomas como texto", { languages: "pt" }],
  ["idioma repetido", { languages: [{ code: "pt", level: "nativo" }, { code: "pt", level: "basico" }] }],
  ["mínimo > máximo", { salary_min: 9000, salary_max: 1000 }], ["salário negativo", { salary_min: -1 }],
  ["salário texto", { salary_min: "muito" }], ["moeda inválida", { salary_min: 10, salary_currency: "BTC" }],
]) {
  r = await put(A.cookie, body);
  check(`${label} -> 422`, r.status === 422, r.status);
}
check("nada inválido foi gravado", sql(`SELECT CONCAT(seniority,'|',salary_expectation,'|',salary_expectation_max) FROM users WHERE id=${A.id}`) === "pleno|5000|8000");

r = await call(Bu.cookie, "GET", "/api/auth/session");
check("B não vê os dados de A", !JSON.stringify(r.data).includes("8000") && !JSON.stringify(r.data).includes(A.email));
await call(Bu.cookie, "PUT", "/api/auth/profile", { personal_data: { id: A.id }, id: A.id, professional_preferences: { seniority: "junior" } });
check("id enviado pelo cliente é ignorado (A intacto)", sql(`SELECT seniority FROM users WHERE id=${A.id}`) === "pleno");
check("objeto público do usuário não expõe salário", !JSON.stringify((await call(A.cookie, "GET", "/api/auth/session")).data.user || {}).includes("salary"));

r = await put(A.cookie, { seniority: "", languages: [], salary_min: null, salary_max: null });
check("limpar os campos", r.status === 200 && prefs(r).seniority === "" && prefs(r).languages.length === 0 && prefs(r).salary_min === null, r.status);
summary();
