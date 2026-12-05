// Apoio comum aos testes de API (scripts/tests/card-*.mjs).
// Rodam SÓ contra o servidor isolado (porta 3155, banco temporário do XAMPP),
// nunca contra a porta 3000, que grava no banco de produção.
import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";

export const B = process.env.TEST_BASE_URL || "http://127.0.0.1:3155";
if (!/^http:\/\/(127\.0\.0\.1|localhost):3155$/.test(B)) {
  console.error("Recusado: os testes de API só rodam contra http://127.0.0.1:3155 (ambiente isolado).");
  process.exit(2);
}
const MYSQL = process.env.MYSQL_BIN || "C:/xampp/mysql/bin/mysql.exe";
const DB = process.env.TEST_DB || "tmp_vn_teste";

let ok = 0;
let fail = 0;
const failures = [];

export function check(name, cond, extra = "") {
  if (cond) ok++;
  else { fail++; failures.push(name); }
  console.log(`${cond ? "PASSOU" : "FALHOU"}  ${name}${extra !== "" ? `  (${extra})` : ""}`);
}

export function summary() {
  console.log(`\n${ok} de ${ok + fail} passaram${fail ? ` | falharam: ${failures.join("; ")}` : ""}`);
  process.exitCode = fail ? 1 : 0;
}

// O servidor de teste roda com TRUST_PROXY=true: cada conta usa um IP próprio,
// para os limites por IP (ex.: 5 cadastros/hora) não misturarem os casos.
const ipOf = new Map();
function ipFor(key) {
  if (!ipOf.has(key)) {
    ipOf.set(key, `10.${(ipOf.size % 250) + 1}.${randomBytes(1)[0]}.${randomBytes(1)[0]}`);
  }
  return ipOf.get(key);
}

export async function call(cookie, method, path, body, extraHeaders = {}) {
  const isForm = body instanceof FormData;
  const response = await fetch(B + path, {
    method,
    redirect: "manual",
    headers: {
      Accept: "application/json",
      "X-Forwarded-For": ipFor(cookie || `anon-${Math.random()}`),
      ...(cookie ? { Cookie: cookie } : {}),
      ...(body !== undefined && !isForm && typeof body !== "string" ? { "Content-Type": "application/json" } : {}),
      ...(typeof body === "string" ? { "Content-Type": "application/json" } : {}),
      ...extraHeaders,
    },
    body: body === undefined ? undefined : isForm || typeof body === "string" ? body : JSON.stringify(body),
  });
  const text = await response.text();
  let data = text;
  try { data = JSON.parse(text); } catch { /* resposta não JSON */ }
  return { status: response.status, data, text, headers: response.headers, setCookie: response.headers.getSetCookie?.() || [] };
}

/** Cria uma conta descartável (e-mail @example.com) e devolve o cookie de sessão. */
export async function signup(tag) {
  const password = randomBytes(18).toString("base64url");
  const email = `teste-${tag}-${Date.now()}-${randomBytes(3).toString("hex")}@example.com`;
  const r = await call(null, "POST", "/api/auth/register", { name: `Teste ${tag}`, email, password, confirmPassword: password });
  const cookie = r.setCookie.map((c) => c.split(";")[0]).filter((c) => !c.endsWith("=")).join("; ");
  if (r.status !== 201 || !cookie) throw new Error(`cadastro falhou: HTTP ${r.status}`);
  return { cookie, email, id: r.data?.user?.id };
}

/** Consulta direta ao banco TEMPORÁRIO (para conferir o que foi gravado). */
export function sql(query) {
  return execFileSync(MYSQL, ["-uroot", "-N", "--default-character-set=utf8mb4", DB, "-e", query]).toString().trim();
}

export async function waitServer() {
  for (let i = 0; i < 120; i++) {
    try { await fetch(`${B}/api/auth/session`); return true; } catch { /* ainda subindo */ }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  console.error("O servidor 3155 não respondeu. Rode scripts/tests/env-up.sh e env-run.sh antes.");
  process.exit(2);
}

export const XSS = `<script>alert(1)</script><img src=x onerror=alert(2)>`;
export const SQLI = `' OR 1=1; DROP TABLE users; --`;
