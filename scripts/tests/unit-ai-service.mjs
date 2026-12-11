// Cliente do serviço de IA: configuração, cabeçalho, plano B e disjuntor. Sem banco e sem o serviço real.
import { createServer } from "node:http";

import "./ts-hooks.mjs";

const { aiServiceConfig, aiServiceReady, callAiService, resetAiServiceCircuit } = await import("../../app/lib/ai-service.ts");

let ok = 0, fail = 0;
const check = (n, c) => { c ? ok++ : fail++; console.log(`${c ? "PASSOU" : "FALHOU"}  ${n}`); };

check("sem endereço ou sem token: não configurado", aiServiceConfig({}) === null && aiServiceConfig({ AI_SERVICE_URL: "http://127.0.0.1:1" }) === null && aiServiceConfig({ AI_SERVICE_TOKEN: "x" }) === null);
check("endereço com usuário e senha é recusado", aiServiceConfig({ AI_SERVICE_URL: "http://a:b@127.0.0.1:1", AI_SERVICE_TOKEN: "x" }) === null);
check("protocolo estranho é recusado", aiServiceConfig({ AI_SERVICE_URL: "file:///etc/passwd", AI_SERVICE_TOKEN: "x" }) === null);
check("barra no fim é tirada", aiServiceConfig({ AI_SERVICE_URL: "http://127.0.0.1:8001/", AI_SERVICE_TOKEN: "x" })?.url === "http://127.0.0.1:8001");

let mode = "ok";
let seen = null;
const server = createServer((request, response) => {
  let body = "";
  request.on("data", (chunk) => (body += chunk));
  request.on("end", () => {
    seen = { url: request.url, token: request.headers["x-internal-token"], type: request.headers["content-type"], body };
    if (mode === "slow") return; // nunca responde
    if (mode === "500") return response.writeHead(503, { "Content-Type": "application/json" }).end('{"detail":"IA indisponível.","code":"timeout","eco":"CURRICULO-SECRETO"}');
    if (mode === "502") return response.writeHead(502, { "Content-Type": "application/json" }).end('{"code":"refused"}');
    if (mode === "html") return response.writeHead(200).end("<html>");
    response.writeHead(200, { "Content-Type": "application/json" }).end('{"answered":false}');
  });
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
process.env.AI_SERVICE_URL = `http://127.0.0.1:${server.address().port}`;
process.env.AI_SERVICE_TOKEN = "token-de-teste";

check("configurado quando há endereço e token", aiServiceReady());

let r = await callAiService("/ai/help/answer", { question: "oi" }, 2000);
check("resposta boa volta como ok", r.ok && r.data.answered === false);
check("manda token interno, JSON e o corpo", seen.token === "token-de-teste" && seen.type === "application/json" && seen.url === "/ai/help/answer" && JSON.parse(seen.body).question === "oi");

const logged = [];
const original = console.error;
console.error = (...args) => logged.push(args.join(" "));

mode = "500";
r = await callAiService("/x", {}, 2000);
check("erro 503 vira código com o código do serviço", !r.ok && r.code === "http_503:timeout");
check("o log não repete o corpo da resposta", logged.length === 1 && !logged[0].includes("CURRICULO-SECRETO"));

mode = "html";
r = await callAiService("/x", {}, 2000);
check("resposta que não é JSON vira bad_response", !r.ok && r.code === "bad_response");

mode = "slow";
const started = Date.now();
r = await callAiService("/x", {}, 300);
check("tempo esgotado vira timeout, sem esperar além do limite", !r.ok && r.code === "timeout" && Date.now() - started < 1500);

// Disjuntor: 3 falhas seguidas (já houve 3: 503, bad_response e timeout) deixam o serviço de fora.
r = await callAiService("/x", {}, 300);
check("depois de falhas seguidas o serviço fica de fora", !r.ok && r.code === "circuit_open");

resetAiServiceCircuit();
mode = "502";
for (let i = 0; i < 5; i++) await callAiService("/x", {}, 2000);
mode = "ok";
r = await callAiService("/x", {}, 2000);
check("resposta recusada (502) não conta como queda do serviço", r.ok);

server.close();
await new Promise((resolve) => setTimeout(resolve, 50));
resetAiServiceCircuit();
r = await callAiService("/x", {}, 500);
check("serviço fora do ar vira network", !r.ok && r.code === "network");

delete process.env.AI_SERVICE_URL;
resetAiServiceCircuit();
r = await callAiService("/x", {}, 500);
check("sem configuração nem tenta", !r.ok && r.code === "not_configured");
console.error = original;

console.log(`\n${ok} de ${ok + fail} passaram`);
process.exit(fail ? 1 : 0);
