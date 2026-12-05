// Card #81: versões, restaurar, baixar e excluir de verdade.
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { call, check, summary, signup, sql, waitServer } from "./helpers.mjs";
import { makeDocx, SAMPLE_CV, formWith, waitResume } from "./docx.mjs";

await waitServer();
const storage = resolve(process.env.TEST_STORAGE_DIR || "../.wt-teste-storage");
const a = await signup("ger-a");
const b = await signup("ger-b");
const uid = Number(a.id);
const send = async (text) => {
  const up = await call(a.cookie, "POST", "/api/resumes", formWith(await makeDocx(text), "cv.docx"));
  await waitResume(call, a.cookie, up.data.resume.id);
  return up.data.resume.id;
};
const v1 = await send(SAMPLE_CV);
const v2 = await send(SAMPLE_CV.replace("React, SQL, Git", "Excel"));
const file = (id) => sql(`SELECT stored_name FROM portal_resumes WHERE id = ${Number(id)}`);
const confirm = { confirm: "EXCLUIR" };

for (const [method, path] of [["DELETE", `/api/resumes/${v1}`], ["DELETE", "/api/resumes"], ["POST", `/api/resumes/${v1}/restore`], ["GET", `/api/resumes/${v1}/file`]]) {
  check(`sem login: 401 em ${method} ${path}`, (await call(null, method, path, method === "DELETE" ? confirm : undefined)).status === 401);
}
for (const [method, path] of [["DELETE", `/api/resumes/${v1}`], ["POST", `/api/resumes/${v1}/restore`], ["GET", `/api/resumes/${v1}/file`]]) {
  check(`outra conta: 404 em ${method} ${path}`, (await call(b.cookie, method, path, method === "DELETE" ? confirm : undefined)).status === 404);
}
await call(b.cookie, "DELETE", "/api/resumes", confirm);
check("excluir tudo de outra conta não afeta", sql(`SELECT COUNT(*) FROM portal_resumes WHERE user_id = ${uid}`) === "2");

let r = await call(a.cookie, "GET", `/api/resumes/${v1}/file`);
check("dono baixa como anexo", r.status === 200 && r.headers.get("content-disposition").startsWith("attachment") && r.headers.get("x-content-type-options") === "nosniff" && r.text.startsWith("PK"));
r = await call(a.cookie, "POST", `/api/resumes/${v1}/restore`);
const v3 = r.data.resume?.id;
check("restaurar cria a versão 3", r.status === 201 && r.data.resume.version === 3 && r.data.resume.status === "completed", r.status);
const restored = await call(a.cookie, "GET", `/api/resumes/${v3}/profile`);
check("com o perfil da versão antiga", restored.data.profile.skills.includes("React"));
check("arquivo próprio para a versão restaurada", file(v3) !== file(v1));

check("excluir sem confirmação: 422", (await call(a.cookie, "DELETE", `/api/resumes/${v2}`, {})).status === 422);
check("excluir tudo com palavra errada: 422", (await call(a.cookie, "DELETE", "/api/resumes", { confirm: "sim" })).status === 422);
const gone = file(v3);
r = await call(a.cookie, "DELETE", `/api/resumes/${v3}`, confirm);
check("exclui uma versão: linha e arquivo somem", r.status === 200 && !existsSync(join(storage, gone)) && sql(`SELECT COUNT(*) FROM portal_resumes WHERE id = ${Number(v3)}`) === "0");
check("versão excluída dá 404", (await call(a.cookie, "GET", `/api/resumes/${v3}/profile`)).status === 404);
check("excluir de novo dá 404", (await call(a.cookie, "DELETE", `/api/resumes/${v3}`, confirm)).status === 404);
check("número excluído não é reutilizado", (await call(a.cookie, "GET", `/api/resumes/${await send(SAMPLE_CV)}/status`)).data.resume.version === 4);

const files = sql(`SELECT stored_name FROM portal_resumes WHERE user_id = ${uid}`).split(/\r?\n/);
r = await call(a.cookie, "DELETE", "/api/resumes", confirm);
check("exclui tudo", r.status === 200 && r.data.deleted === 3 && files.every((f) => !existsSync(join(storage, f))));
check("banco sem texto nem perfil", sql(`SELECT COUNT(*) FROM portal_resumes WHERE user_id = ${uid}`) === "0");
check("registro de auditoria", Number(sql(`SELECT COUNT(*) FROM portal_resume_audit WHERE user_id = ${uid} AND action = 'deleted'`)) === 4);
const keep = await send(SAMPLE_CV);
const kept = file(keep);
await call(a.cookie, "DELETE", "/api/users/account");
check("excluir a conta apaga o arquivo", !existsSync(join(storage, kept)));
check("e registra a exclusão", sql(`SELECT COUNT(*) FROM portal_resume_audit WHERE user_id = ${uid} AND action = 'account_deleted'`) === "1");
check("tela abre", (await call(null, "GET", "/dashboard/versions", undefined, { Accept: "text/html" })).status === 200);
summary();
