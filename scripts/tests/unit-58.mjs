// Card #58: regras do login social, sem servidor e sem rede (provedor simulado).
import { createFlow, sealFlow, openFlow, safeNextPath, getProviderConfig, buildAuthorizeUrl, fetchIdentity, decideAccount, DEFAULT_NEXT_PATH } from "../../app/lib/oauth.ts";

let ok = 0, fail = 0;
const check = (n, c) => { c ? ok++ : fail++; console.log(`${c ? "PASSOU" : "FALHOU"}  ${n}`); };
const SECRET = "x".repeat(40);
const env = { APP_URL: "http://localhost:3000", AUTH_SESSION_SECRET: SECRET, GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "sec", GITHUB_CLIENT_ID: "gid", GITHUB_CLIENT_SECRET: "gsec" };

check("sem variáveis, provedor desligado", getProviderConfig("google", { APP_URL: env.APP_URL, AUTH_SESSION_SECRET: SECRET }) === null);
check("só o ID não liga", getProviderConfig("google", { ...env, GOOGLE_CLIENT_SECRET: " " }) === null);
check("APP_URL inválida desliga", getProviderConfig("google", { ...env, APP_URL: "javascript:alert(1)" }) === null);
const google = getProviderConfig("google", env);
check("com variáveis, liga com retorno em APP_URL", google.redirectUri === "http://localhost:3000/api/oauth/google/callback");

for (const bad of ["https://evil.com", "//evil.com", "/\\evil.com", "/portal/../..//evil.com", "/portal//evil.com", "/portalx", "javascript:alert(1)", "/api/oauth", "/portal/a\r\nSet-Cookie:x", 5]) {
  check(`destino recusado: ${JSON.stringify(bad)}`, safeNextPath(bad) === DEFAULT_NEXT_PATH);
}
check("destino interno aceito", safeNextPath("/portal/jobs/mysql-3?state=PE") === "/portal/jobs/mysql-3?state=PE");

const flow = createFlow("google", "/portal", null);
const cookie = sealFlow(flow, SECRET);
check("state confere", openFlow(cookie, SECRET, "google", flow.state)?.next === "/portal");
check("state errado", openFlow(cookie, SECRET, "google", "outro") === null);
check("state ausente", openFlow(cookie, SECRET, "google", null) === null);
check("sem cookie", openFlow(undefined, SECRET, "google", flow.state) === null);
check("provedor trocado", openFlow(cookie, SECRET, "github", flow.state) === null);
check("assinatura de outra chave", openFlow(cookie, "y".repeat(40), "google", flow.state) === null);
const forged = Buffer.from(JSON.stringify({ ...flow, linkUserId: 1 })).toString("base64url") + "." + cookie.split(".")[1];
check("cookie adulterado", openFlow(forged, SECRET, "google", flow.state) === null);
check("expirado", openFlow(cookie, SECRET, "google", flow.state, Date.now() + 11 * 60 * 1000) === null);

const url = new URL(buildAuthorizeUrl(google, flow));
check("pede PKCE S256 e state", url.searchParams.get("code_challenge_method") === "S256" && url.searchParams.get("state") === flow.state && url.searchParams.get("code_challenge") !== flow.verifier);
check("segredo e verificador não vão na URL", !url.toString().includes("sec") && !url.toString().includes(flow.verifier));

const fake = (routes, seen = []) => async (u, init) => { seen.push([u, init]); const key = Object.keys(routes).find((k) => u.endsWith(k)); return new Response(JSON.stringify(routes[key] ?? {}), { status: key ? 200 : 404 }); };
const seen = [];
const g = await fetchIdentity(google, "codigo", flow.verifier, fake({ "/token": { access_token: "t" }, "/userinfo": { sub: "123", email: "A@X.com", email_verified: true, name: "Ana" } }, seen));
check("Google: identidade verificada", g.providerUserId === "123" && g.email === "a@x.com" && g.emailVerified);
check("troca do código envia o verificador PKCE", seen[0][1].body.includes(`code_verifier=${flow.verifier}`));
const g2 = await fetchIdentity(google, "c", "v", fake({ "/token": { access_token: "t" }, "/userinfo": { sub: "1", email: "a@x.com", email_verified: false } }));
check("Google: e-mail não verificado", !g2.emailVerified);
const github = getProviderConfig("github", env);
const h = await fetchIdentity(github, "c", "v", fake({ "access_token": { access_token: "t" }, "/user": { id: 9, login: "zé" }, "/user/emails": [{ email: "no@x.com", primary: true, verified: false }, { email: "alt@x.com", primary: false, verified: true }] }));
check("GitHub: só vale o e-mail principal verificado", !h.emailVerified);
const h2 = await fetchIdentity(github, "c", "v", fake({ "access_token": { access_token: "t" }, "/user": { id: 9, login: "ze" }, "/user/emails": [{ email: "ok@x.com", primary: true, verified: true }] }));
check("GitHub: identidade verificada", h2.emailVerified && h2.providerUserId === "9" && h2.name === "ze");
let message = "";
try { await fetchIdentity(google, "c", "v", fake({})); } catch (e) { message = e.message; }
check("erro do provedor não carrega segredo", message === "provider_status_404");

const base = { identity: { email: "a@x.com", emailVerified: true }, linkUserId: null, session: null, linkedUserId: null, emailTaken: false, sessionHasProvider: false };
const d = (extra) => { const r = decideAccount({ ...base, ...extra }); return r.reason ?? r.action; };
check("e-mail novo cria conta", d({}) === "create");
check("já conectado entra", d({ linkedUserId: 7 }) === "login");
check("e-mail já cadastrado NÃO entra sozinho", d({ emailTaken: true }) === "existing");
check("não verificado é recusado, mesmo conectado", d({ identity: { email: "a@x.com", emailVerified: false }, linkedUserId: 7 }) === "unverified");
const logged = { linkUserId: 3, session: { id: 3, email: "A@x.com" } };
check("logado conecta com mesmo e-mail", d(logged) === "link");
check("e-mail diferente não conecta", d({ ...logged, session: { id: 3, email: "b@x.com" } }) === "email_mismatch");
check("sessão trocada no meio", d({ ...logged, session: { id: 4, email: "a@x.com" } }) === "session");
check("identidade de outro usuário", d({ ...logged, linkedUserId: 8 }) === "in_use");
check("já tem esse provedor", d({ ...logged, sessionHasProvider: true }) === "already_linked");
console.log(`\n${ok} de ${ok + fail} passaram`);
process.exitCode = fail ? 1 : 0;
