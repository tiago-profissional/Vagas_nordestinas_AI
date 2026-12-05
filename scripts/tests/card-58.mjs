// Card #58: rotas do login social no ambiente isolado. O Google usa valores
// fictícios (env-up.sh) e o GitHub fica sem variáveis. Nenhum caso chega a
// chamar o provedor.
import { call, check, summary, signup, sql, waitServer } from "./helpers.mjs";

await waitServer();
const ip = (n) => ({ "X-Forwarded-For": `10.200.0.${n}` });
const location = (r) => r.headers.get("location") || "";
const hasSession = (r) => r.setCookie.some((c) => /^vn_next_session=[^;]+\./.test(c));
const flowOf = (r) => r.setCookie.find((c) => c.startsWith("vn_oauth="))?.split(";")[0] ?? "";
const decode = (cookie) => JSON.parse(Buffer.from(cookie.split("=")[1].split(".")[0], "base64url").toString());

let r = await call(null, "GET", "/api/oauth");
check("só o provedor configurado aparece", r.status === 200 && JSON.stringify(r.data.providers) === '["google"]');
check("lista não expõe segredo", !r.text.includes("ficticio"));
for (const path of ["/api/oauth/github/start", "/api/oauth/github/callback?state=a&code=b", "/api/oauth/facebook/start", "/api/oauth/google/outro"]) {
  check(`404 em ${path}`, (await call(null, "GET", path, undefined, ip(1))).status === 404);
}

r = await call(null, "GET", "/api/oauth/google/start?next=/portal/jobs", undefined, ip(2));
const target = new URL(location(r));
const cookie = flowOf(r);
const rawCookie = r.setCookie.find((c) => c.startsWith("vn_oauth=")) ?? "";
check("redireciona ao Google com state e PKCE", r.status === 303 && target.host === "accounts.google.com" && target.searchParams.get("code_challenge_method") === "S256" && target.searchParams.get("state")?.length > 20);
check("cookie da tentativa é httpOnly e restrito", /HttpOnly/i.test(rawCookie) && /Path=\/api\/oauth/i.test(rawCookie) && /SameSite=lax/i.test(rawCookie));
check("segredo não vai na URL", !location(r).includes("valor-ficticio"));
for (const evil of ["https://evil.com", "//evil.com", "/\\evil.com", "/portal//evil.com"]) {
  const x = await call(null, "GET", `/api/oauth/google/start?next=${encodeURIComponent(evil)}`, undefined, ip(3));
  check(`redirect aberto bloqueado (${evil})`, decode(flowOf(x)).next === "/portal/profile");
}
r = await call(null, "GET", "/api/oauth/google/start?link=1", undefined, ip(4));
check("conectar sem login é recusado", location(r).includes("/portal/login?oauth=session"));

const state = target.searchParams.get("state");
r = await call(null, "GET", `/api/oauth/google/callback?state=${state}&code=x`, undefined, ip(5));
check("retorno sem cookie: state inválido, sem sessão", location(r).includes("oauth=state") && !hasSession(r));
r = await call(cookie, "GET", "/api/oauth/google/callback?state=errado&code=x", undefined, ip(5));
check("state errado é recusado", location(r).includes("oauth=state") && !hasSession(r));
r = await call(`${cookie}x`, "GET", `/api/oauth/google/callback?state=${state}&code=x`, undefined, ip(5));
check("cookie adulterado é recusado", location(r).includes("oauth=state"));
r = await call(cookie, "GET", `/api/oauth/google/callback?state=${state}&error=access_denied`, undefined, ip(5));
check("cancelamento no provedor volta ao login", location(r).includes("oauth=denied") && !hasSession(r));
check("destino do erro é o próprio site", new URL(location(r)).pathname === "/portal/login" && !location(r).includes("google.com"));

const a = await signup("oauth");
const row = `INSERT INTO portal_oauth_accounts (user_id, provider, provider_user_id, email) VALUES (${Number(a.id)}, 'google', 'abc-${Number(a.id)}', 'a@example.com')`;
sql(row);
let duplicated = false;
try { sql(row); } catch { duplicated = true; }
check("banco impede conexão duplicada", duplicated);
r = await call(a.cookie, "GET", "/api/oauth");
check("usuário vê o que já conectou", JSON.stringify(r.data.linked) === '["google"]');
const b = await signup("oauth2");
check("outro usuário não vê a conexão", JSON.stringify((await call(b.cookie, "GET", "/api/oauth")).data.linked) === "[]");
r = await call(a.cookie, "DELETE", "/api/users/account");
check("excluir a conta apaga as conexões", r.status === 200 && sql(`SELECT COUNT(*) FROM portal_oauth_accounts WHERE user_id = ${Number(a.id)}`) === "0");

let last = 0;
for (let i = 0; i < 21; i++) last = (await call(null, "GET", "/api/oauth/google/start", undefined, ip(9))).status;
check("limite de tentativas (429)", last === 429, last);
for (const path of ["/portal/login", "/portal/signup", "/portal/login?oauth=%3Cscript%3E"]) {
  check(`tela abre ${path}`, (await call(null, "GET", path, undefined, { Accept: "text/html" })).status === 200);
}
summary();
