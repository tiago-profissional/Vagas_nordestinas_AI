#!/usr/bin/env node
// Sonda de segurança: simula um usuário mexendo na URL / requisição e confere
// como o sistema responde. SÓ roda contra localhost (o seu próprio ambiente).
//
// Uso:   npm run security:probe            (padrão http://127.0.0.1:3000)
//        npm run security:probe -- http://localhost:3000
//
// Termina com código 1 se algum teste falhar.
import http from "node:http";

const target = new URL(process.argv[2] || "http://127.0.0.1:3000");
if (!["localhost", "127.0.0.1", "[::1]", "::1"].includes(target.hostname)) {
  console.error("Recusado: esta sonda só testa localhost (seu próprio ambiente).");
  process.exit(2);
}

// Usa node:http (e não fetch) para enviar o caminho CRU, sem normalizar "../".
function send(method, path, { headers = {}, body } = {}) {
  return new Promise((resolve) => {
    const req = http.request(
      {
        host: target.hostname.replace(/^\[|\]$/g, ""),
        port: target.port || 80,
        method,
        path,
        headers: { Connection: "close", ...headers },
        timeout: 8000,
      },
      (res) => {
        const chunks = [];
        let size = 0;
        res.on("data", (c) => {
          size += c.length;
          if (size < 200_000) chunks.push(c);
        });
        res.on("end", () =>
          resolve({
            status: res.statusCode,
            headers: res.headers,
            body: Buffer.concat(chunks).toString("utf8"),
          }),
        );
      },
    );
    req.on("timeout", () => {
      req.destroy();
      resolve({ status: 0, headers: {}, body: "", error: "timeout" });
    });
    req.on("error", (e) => resolve({ status: 0, headers: {}, body: "", error: e.code }));
    if (body) req.write(body);
    req.end();
  });
}

const results = [];
function check(group, name, ok, detail = "") {
  results.push({ group, name, ok, detail });
}

// Sinais de vazamento de detalhe interno (stack trace, erro de banco, caminho do servidor).
// Sem maiúsculas/minúsculas: marcadores que não aparecem em texto comum.
const LEAK_I = /("stack"\s*:|\bat (?:async )?[\w$.<>]+ \(|at Object\.|node_modules|SQLSTATE|sqlMessage|ECONNREFUSED|error in your SQL syntax|\/home\/|\/Users\/|Cannot read prop)/i;
// Com maiúsculas: códigos do MySQL (ER_PARSE_ERROR) e caminhos do Windows (C:\…).
// Antes, com /i, "ER_" casava com classes CSS como "vne-header__logo" e "stack"/"mysql"
// com o texto das vagas ("Full Stack", skill "MySQL"), gerando falso positivo.
const LEAK_CS = /(\bER_[A-Z][A-Z_]+\b|\b[A-Z]:\\{1,2}[A-Za-z])/;
const LEAK = { test: (body) => LEAK_I.test(body) || LEAK_CS.test(body) };
const SECRET_FILES = [
  "/.env", "/.env.local", "/.git/config", "/.git/HEAD", "/package.json",
  "/next.config.ts", "/tsconfig.json", "/db.json", "/.gitignore",
  "/node_modules/next/package.json", "/.next/server/app-paths-manifest.json",
  "/app/lib/auth.ts", "/database/migrations/2026-12-01-create-employer-jobs.sql",
  "/yarn.lock", "/package-lock.json",
];
const TRAVERSAL = [
  "/%2e%2e/%2e%2e/etc/passwd",
  "/..%2f..%2f..%2fetc%2fpasswd",
  "/%252e%252e/%252e%252e/etc/passwd",
  "/_next/static/..%2f..%2f..%2f.env.local",
  "/_next/static/%2e%2e/%2e%2e/.env.local",
  "/api/auth/..%2f..%2f..%2f.env.local",
  "/portal/..%2f..%2f.env.local",
  "/..\\..\\..\\windows\\win.ini",
  "/%00",
  "/api/auth/session%00.json",
];

async function run() {
  // 1. Arquivos sensíveis por URL direta
  for (const p of SECRET_FILES) {
    const r = await send("GET", p);
    const leaked = r.status === 200 && !/<html/i.test(r.body.slice(0, 500));
    check("Arquivos sensíveis", `GET ${p}`, !leaked, `status ${r.status}`);
  }

  // 2. Path traversal / encoding
  for (const p of TRAVERSAL) {
    const r = await send("GET", p);
    const leaked = /root:.*:0:0:|\[fonts\]|AUTH_SESSION_SECRET|DB_PASSWORD/i.test(r.body);
    check("Path traversal", `GET ${p}`, !leaked && r.status !== 500, `status ${r.status}`);
  }

  // 3. Rotas protegidas sem login (devem dar 401/403/404, nunca 200/500)
  const protectedRoutes = [
    ["GET", "/api/users/admin/all"], ["GET", "/api/my-jobs"], ["POST", "/api/my-jobs"],
    ["GET", "/api/applications"], ["GET", "/api/tickets"], ["POST", "/api/tickets"],
    ["POST", "/api/upload-cv"], ["GET", "/api/users/account"],
    ["PUT", "/api/users/admin/role/1"], ["POST", "/api/users/profile/avatar"],
    ["PUT", "/api/auth/profile"],
  ];
  for (const [m, p] of protectedRoutes) {
    const r = await send(m, p, { headers: { "Content-Type": "application/json" }, body: m === "GET" ? undefined : "{}" });
    check("Sem login", `${m} ${p}`, [401, 403, 404, 405].includes(r.status), `status ${r.status}`);
  }

  // 4. IDs adulterados (IDOR / validação): nunca 200 com dados nem 500
  const ids = ["1", "0", "-1", "abc", "1e9", "99999999999999999999", "1%27%20OR%201=1--", "%00", "../1", "1/../../2"];
  for (const id of ids) {
    for (const base of ["/api/my-jobs/", "/api/applications/", "/api/users/admin/role/"]) {
      const r = await send("GET", base + id);
      check("IDs adulterados", `GET ${base}${id}`,
        r.status !== 200 && r.status !== 500 && !LEAK.test(r.body), `status ${r.status}`);
    }
    const j = await send("GET", `/jobs/${id}`);
    check("IDs adulterados", `GET /jobs/${id}`, j.status !== 500 && !LEAK.test(j.body), `status ${j.status}`);
  }

  // 5. Parâmetros hostis na busca pública (injeção, limites)
  const hostile = [
    "q=%27%20OR%201%3D1--", "q=%22%3E%3Cscript%3Ealert(1)%3C%2Fscript%3E",
    "q=%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E", "q=" + "A".repeat(5000),
    "page=-1", "page=999999999999", "page=abc", "limit=100000", "limit=-5",
    "limit[]=1&limit[]=2", "__proto__[x]=1", "constructor[prototype][x]=1",
  ];
  for (const qs of hostile) {
    const r = await send("GET", `/portal/api/database-jobs?${qs}`);
    const reflected = /<script>alert|onerror=alert/i.test(r.body);
    check("Parâmetros hostis", `database-jobs?${qs.slice(0, 40)}`,
      r.status !== 500 && !LEAK.test(r.body) && !reflected, `status ${r.status}`);
    const c = await send("GET", `/api/collect-jobs?${qs}`);
    check("Parâmetros hostis", `collect-jobs?${qs.slice(0, 40)}`,
      !LEAK.test(c.body) && !/\bGitHub respondeu\b/.test(c.body), `status ${c.status}`);
  }

  // 6. Troca de método HTTP
  for (const m of ["DELETE", "PUT", "PATCH", "TRACE", "OPTIONS", "PROPFIND"]) {
    for (const p of ["/api/auth/session", "/api/auth/login", "/api/tickets", "/api/upload-cv"]) {
      const r = await send(m, p, { headers: { "X-Probe-Secret": "canary-123" } });
      // TRACE: o Next.js responde 500 genérico (o undici não aceita o método),
      // sem processar nada. O que importa é NÃO ecoar a requisição (XST).
      const echoed = /canary-123|TRACE \//.test(r.body);
      const okStatus = m === "TRACE" ? r.status !== 200 : r.status !== 200 && r.status !== 500;
      check("Método HTTP", `${m} ${p}`, okStatus && !echoed && !LEAK.test(r.body), `status ${r.status}`);
    }
  }

  // 7. Host header / proxy headers (envenenamento de link e cache)
  const hosts = [
    { Host: "evil.example" }, { "X-Forwarded-Host": "evil.example" },
    { "X-Forwarded-Proto": "https", "X-Forwarded-Host": "evil.example" },
    { "X-Original-URL": "/api/users/admin/all" }, { "X-Rewrite-URL": "/api/users/admin/all" },
    { "X-Middleware-Subrequest": "middleware:middleware:middleware:middleware:middleware" },
  ];
  for (const h of hosts) {
    for (const p of ["/", "/portal", "/api/auth/session"]) {
      const r = await send("GET", p, { headers: h });
      const echoed = /evil\.example/i.test(r.body) || /evil\.example/i.test(String(r.headers.location || ""));
      const bypass = r.status === 200 && p === "/api/auth/session";
      check("Host / headers falsos", `${Object.keys(h).join("+")} ${p}`, !echoed && !bypass, `status ${r.status}`);
    }
  }

  // 8. Redirect aberto
  for (const q of ["next=https://evil.example", "redirect=//evil.example", "returnTo=https://evil.example", "callback=https://evil.example"]) {
    for (const p of ["/portal/login", "/login", "/api/auth/login"]) {
      const r = await send("GET", `${p}?${q}`);
      check("Redirect aberto", `GET ${p}?${q}`, !/evil\.example/i.test(String(r.headers.location || "")), `status ${r.status}`);
    }
  }

  // 9. Caixa e barras diferentes (bypass de rota)
  for (const p of ["/API/auth/session", "/api//auth/session", "/api/auth/session/", "/api/auth/./session", "/api/auth/session;.css", "/api/AUTH/users/admin/all", "/api/users//admin/all"]) {
    const r = await send("GET", p);
    check("Variações de rota", `GET ${p}`, r.status !== 200 && r.status !== 500, `status ${r.status}`);
  }

  // 10. Cabeçalhos de segurança
  const home = await send("GET", "/portal");
  const h = home.headers;
  check("Headers", "X-Frame-Options", /deny|sameorigin/i.test(h["x-frame-options"] || ""));
  check("Headers", "X-Content-Type-Options nosniff", /nosniff/i.test(h["x-content-type-options"] || ""));
  check("Headers", "Referrer-Policy", Boolean(h["referrer-policy"]));
  check("Headers", "Content-Security-Policy (frame-ancestors)", /frame-ancestors/i.test(h["content-security-policy"] || ""));
  check("Headers", "Sem X-Powered-By", !h["x-powered-by"]);
  check("Headers", "Sem Access-Control-Allow-Origin aberto", !/^\*$|evil/.test(h["access-control-allow-origin"] || ""));

  // 11. CORS com origem hostil
  const cors = await send("GET", "/api/auth/session", { headers: { Origin: "https://evil.example" } });
  check("CORS", "origem hostil não é refletida",
    !/evil\.example|^\*$/.test(String(cors.headers["access-control-allow-origin"] || "")));

  // 12. Corpo malformado / gigante / tipos errados
  const bad = [
    ["/api/auth/login", "{"], ["/api/auth/login", "null"], ["/api/auth/login", "[]"],
    ["/api/auth/login", JSON.stringify({ email: { $ne: 1 }, password: { $ne: 1 } })],
    ["/api/auth/register", JSON.stringify({ name: "x".repeat(10000), email: "a@b.co", password: "12345678", confirmPassword: "12345678" })],
    ["/api/auth/login", JSON.stringify({ email: "a@b.co", password: "x".repeat(2_000_000) })],
  ];
  for (const [p, body] of bad) {
    const r = await send("POST", p, { headers: { "Content-Type": "application/json", "Content-Length": String(Buffer.byteLength(body)) }, body });
    check("Corpo malformado", `POST ${p} (${body.slice(0, 24)}…)`, r.status !== 500 && r.status !== 200 && !LEAK.test(r.body), `status ${r.status}`);
  }

  // 13. Upload falso: executável com extensão .pdf, sem login deve cair em 401
  const boundary = "----probe";
  const multipart =
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="x.pdf"\r\nContent-Type: application/pdf\r\n\r\nMZ\x90\x00fake\r\n--${boundary}--\r\n`;
  const up = await send("POST", "/api/upload-cv", {
    headers: { "Content-Type": `multipart/form-data; boundary=${boundary}`, "Content-Length": String(Buffer.byteLength(multipart)) },
    body: multipart,
  });
  check("Upload", "executável disfarçado de PDF sem login", up.status === 401, `status ${up.status}`);

  // 14. Força bruta: deve aparecer 429
  let got429 = false;
  for (let i = 0; i < 12 && !got429; i += 1) {
    const r = await send("POST", "/api/auth/login", {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "probe@example.com", password: "wrong-" + i }),
    });
    if (r.status === 429) got429 = true;
  }
  check("Força bruta", "login devolve 429 após várias tentativas", got429);
}

await run();

const groups = [...new Set(results.map((r) => r.group))];
let failed = 0;
for (const g of groups) {
  const items = results.filter((r) => r.group === g);
  const bad = items.filter((i) => !i.ok);
  failed += bad.length;
  console.log(`\n${bad.length ? "FALHOU" : "OK    "}  ${g}  (${items.length - bad.length}/${items.length})`);
  for (const b of bad) console.log(`   ✗ ${b.name}  ${b.detail}`);
}
console.log(`\n${results.length - failed}/${results.length} testes passaram, ${failed} falharam.`);
process.exit(failed ? 1 : 0);
