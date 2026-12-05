// Card #78: currículo salvo, estados de processamento e segurança do envio.
// O ambiente de teste não tem chave de IA: DOCX é lido por regras e PDF falha
// com mensagem amigável.
import { existsSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { call, check, summary, signup, sql, waitServer, SQLI, B } from "./helpers.mjs";
import { makeDocx, SAMPLE_CV, formWith, waitResume } from "./docx.mjs";

await waitServer();
const storage = resolve(process.env.TEST_STORAGE_DIR || "../.wt-teste-storage");
const a = await signup("cv-a");
const b = await signup("cv-b");
const upload = (cookie, bytes, name) => call(cookie, "POST", "/api/resumes", formWith(bytes, name));
const good = await makeDocx(SAMPLE_CV);

for (const [method, path] of [["GET", "/api/resumes"], ["POST", "/api/resumes"], ["GET", "/api/resumes/1/status"], ["GET", "/api/resumes/1/profile"], ["POST", "/api/resumes/1/retry"]]) {
  check(`sem login: 401 em ${method} ${path}`, (await call(null, method, path)).status === 401);
}

let r = await upload(a.cookie, good, "..\\..\\cur<script>.docx");
const id = r.data?.resume?.id;
check("envio aceito, entra na fila", r.status === 202 && ["queued", "processing", "completed"].includes(r.data.resume.status), r.status);
check("nome exibido sem caminho nem <>", !/[\\/<>]/.test(r.data.resume.fileName));
let done = await waitResume(call, a.cookie, id);
check("processamento conclui", done?.status === "completed", done?.errorCode);
r = await call(a.cookie, "GET", `/api/resumes/${id}/profile`);
check("perfil extraído", r.status === 200 && r.data.profile.email === "maria@example.com" && r.data.profile.skills.includes("React"));
check("resposta sem cache", r.headers.get("cache-control") === "no-store");
const stored = sql(`SELECT stored_name FROM portal_resumes WHERE id = ${Number(id)}`);
check("arquivo com nome aleatório, fora da pasta pública", /^[a-f0-9]{48}\.docx$/.test(stored) && existsSync(join(storage, stored)) && !storage.includes("public"));
check("arquivo não é servido direto", (await fetch(`${B}/storage/resumes/${stored}`)).status === 404);
check("continua depois de pedir de novo", (await call(a.cookie, "GET", "/api/resumes")).data.resumes[0].id === id);

for (const path of [`/api/resumes/${id}/status`, `/api/resumes/${id}/profile`]) {
  check(`outra conta recebe 404 em ${path}`, (await call(b.cookie, "GET", path)).status === 404);
}
check("outra conta não repete o processamento", (await call(b.cookie, "POST", `/api/resumes/${id}/retry`)).status === 404);
check("lista da outra conta está vazia", (await call(b.cookie, "GET", "/api/resumes")).data.resumes.length === 0);
for (const bad of ["abc", "-1", "0", "1.5", encodeURIComponent(SQLI)]) {
  check(`ID inválido (${bad.slice(0, 12)}) dá 404`, (await call(a.cookie, "GET", `/api/resumes/${bad}/status`)).status === 404);
}

const c = await signup("cv-c");
const rejects = [
  ["extensão errada", Buffer.from("oi"), "a.txt", 400],
  ["arquivo de 0 byte", Buffer.alloc(0), "a.pdf", 400],
  ["PDF falso", Buffer.from("MZ executavel"), "a.pdf", 400],
  ["DOCX falso", Buffer.from("texto"), "a.docx", 400],
  ["ZIP que não é DOCX", Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(60)]), "a.docx", 400],
  ["maior que 5 MB", Buffer.concat([Buffer.from("%PDF-"), Buffer.alloc(5 * 1024 * 1024 + 100)]), "a.pdf", 413],
];
for (const [name, bytes, file, status] of rejects) {
  const x = await upload(c.cookie, bytes, file);
  check(`recusa ${name}`, x.status === status, x.status);
}
check("recusa envio sem arquivo", (await call(c.cookie, "POST", "/api/resumes", new FormData())).status === 400);
check("recusa corpo que não é formulário", (await call(c.cookie, "POST", "/api/resumes", { a: 1 })).status === 400);
check("nada ficou gravado nos envios recusados", sql(`SELECT COUNT(*) FROM portal_resumes WHERE user_id = ${Number(c.id)}`) === "0");

const d = await signup("cv-d");
async function failing(text, name) {
  const x = await upload(d.cookie, typeof text === "string" ? await makeDocx(text) : text, name);
  return waitResume(call, d.cookie, x.data.resume.id);
}
const empty = await failing("", "vazio.docx");
check("documento vazio falha com aviso claro", empty?.status === "failed" && empty.errorCode === "empty" && empty.errorMessage.includes("vazio"));
const messy = await failing("#### 1234 @@@@ 5678 !!!! 9999 %%%% 0000 &&&& 1111 **** 2222 ((((", "ruim.docx");
check("documento ilegível falha com aviso claro", messy?.status === "failed" && messy.errorCode === "unreadable");
const pdf = await failing(Buffer.from("%PDF-1.4\n%%EOF"), "a.pdf");
check("PDF sem chave de IA falha com orientação", pdf?.errorCode === "pdf_needs_ai", pdf?.errorCode);
check("perfil de currículo com falha dá 409", (await call(d.cookie, "GET", `/api/resumes/${empty.id}/profile`)).status === 409);
check("repetir currículo concluído dá 409", (await call(a.cookie, "POST", `/api/resumes/${id}/retry`)).status === 409);
let last = empty;
for (let i = 0; i < 6 && last.canRetry; i++) {
  await call(d.cookie, "POST", `/api/resumes/${empty.id}/retry`);
  last = await waitResume(call, d.cookie, empty.id);
}
check("tentar de novo tem número máximo", last.canRetry === false && (await call(d.cookie, "POST", `/api/resumes/${empty.id}/retry`)).status === 409);
check("versões numeradas em ordem", (await call(d.cookie, "GET", "/api/resumes")).data.resumes.map((x) => x.version).join() === "3,2,1");

const e = await signup("cv-e");
let status = 0;
for (let i = 0; i < 11; i++) status = (await upload(e.cookie, good, "x.docx")).status;
check("limite diário de envios (429)", status === 429, status);

const files = sql(`SELECT stored_name FROM portal_resumes WHERE user_id = ${Number(a.id)}`).split(/\r?\n/);
r = await call(a.cookie, "DELETE", "/api/users/account");
check("excluir a conta apaga os arquivos", r.status === 200 && files.every((f) => !existsSync(join(storage, f))));
check("e as linhas do banco", sql(`SELECT COUNT(*) FROM portal_resumes WHERE user_id = ${Number(a.id)}`) === "0");
check("tela do currículo abre", (await call(null, "GET", "/dashboard", undefined, { Accept: "text/html" })).status === 200);
check("pasta de arquivos existe só no teste", readdirSync(storage).every((f) => /\.(pdf|docx)$/.test(f)));
summary();
