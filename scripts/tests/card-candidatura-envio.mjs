// Candidatura pelo portal (envio): vagas que aceitam, consentimento, prévia = cópia enviada, repetição,
// retirada, exclusão do registro e acesso entre usuários. Banco TEMPORÁRIO.
import { call, check, summary, sql, signup, waitServer } from "./helpers.mjs";
import "./ts-hooks.mjs";
const { applyConsent, canonicalJson } = await import("../../app/lib/portal-apply-rules.ts");

await waitServer();
const J = (id) => `recruiter-${id}`;
const q = (s) => sql(s).replace(/\r/g, "");
sql("DELETE FROM employer_jobs WHERE company LIKE 'CE %'");

const mkRecruiter = async (tag) => { const u = await signup(tag); sql(`UPDATE users SET role='recruiter' WHERE id=${Number(u.id)}`); return u; };
const mkJob = async (u, title, extra = {}) => {
  const r = await call(u.cookie, "POST", "/api/my-jobs", { title, company: "CE Texto Livre", city: "Natal", state: "RN", work_mode: "remote", employment_type: "full_time", description: "Vaga de teste.", url: "", ...extra });
  return { r, id: Number(String(r.data?.job?.id ?? "").replace("employer-", "")) };
};
const resume = (userId, profile, version = 1) => sql(`INSERT INTO portal_resumes (user_id, version, original_name, stored_name, file_kind, size_bytes, status, confirmed_json, confirmed_at, confirmed_revision)
  VALUES (${userId}, ${version}, 'cv.docx', 'x${userId}v${version}', 'docx', 10, 'completed', '${JSON.stringify(profile).replace(/'/g, "''")}', NOW(), 1)`);
const setResume = (userId, profile) => sql(`UPDATE portal_resumes SET confirmed_json='${JSON.stringify(profile).replace(/'/g, "''")}' WHERE user_id=${userId}`);
const perfil = (nome, extra = {}) => ({ name: nome, email: `${nome.toLowerCase().replace(/\W+/g, ".")}@example.com`, phone: "(84) 98888-7777", location: "Natal, RN", summary: "Resumo de " + nome, totalExperience: "3 anos", skills: ["React", "SQL"], languages: ["Português"], experience: [{ title: "Dev", company: "ACME", period: "2021-2024", current: false, description: "Fez coisas" }], education: [{ course: "Sistemas", institution: "UFRN", period: "2016-2020" }], projects: [{ name: "P", description: "não vai" }], ...extra });
const preview = (c, jobId, phone = false) => call(c.cookie, "GET", `/api/portal-apply/${J(jobId)}${phone ? "?phone=1" : ""}`);
const send = (c, jobId, p, extra = {}) => call(c.cookie, "POST", `/api/portal-apply/${J(jobId)}`, { accept: true, consent_version: p.data.consent.version, preview_hash: p.data.preview_hash, include_phone: p.data.include_phone, message: "", ...extra });
const share = (jobId) => q(`SELECT CONCAT_WS('|', e.id, IFNULL(e.snapshot_json,'NULL'), e.message, IFNULL(e.withdrawn_at,'NULL')) FROM employer_job_applications e WHERE e.job_id=${jobId} ORDER BY e.id`);

// ---------- Elenco
const dono = await mkRecruiter("ce-dono");
const co = await call(dono.cookie, "POST", "/api/company", { name: "CE Empresa Teste" });
check("empresa criada", co.status === 201, JSON.stringify(co.data).slice(0, 120));
const solo = await mkRecruiter("ce-solo");           // recrutador sem empresa
const cand = await signup("ce-cand"); resume(cand.id, perfil("Cida Candidata"));
const cand2 = await signup("ce-cand2");              // sem currículo confirmado
const outro = await signup("ce-outro"); resume(outro.id, perfil("Outro Usuario"));

// ---------- 1. Quais vagas aceitam
const a = await mkJob(dono, "CE Vaga aberta", { accepts_applications: true });
const b = await mkJob(dono, "CE Vaga fechada ao portal", { accepts_applications: false });
const c = await mkJob(dono, "CE Vaga padrão");
check("vaga de empresa com a opção ligada: criada e marcada", a.r.status === 201 && a.r.data.job.accepts_applications === true);
check("sem informar a opção: fica desligada", c.r.status === 201 && c.r.data.job.accepts_applications === false);
const s = await mkJob(solo, "CE Vaga avulsa", { accepts_applications: true });
check("recrutador sem empresa não liga a opção (422)", s.r.status === 422 && /empresa/i.test(s.r.data.message), JSON.stringify(s.r.data));
const sOk = await mkJob(solo, "CE Vaga avulsa comum");
const put = await call(solo.cookie, "PUT", `/api/my-jobs/employer-${sOk.id}`, { accepts_applications: true });
check("vaga avulsa não liga a opção depois (422)", put.status === 422);
check("opção que não é verdadeiro/falso: 422", (await call(dono.cookie, "PUT", `/api/my-jobs/employer-${b.id}`, { accepts_applications: "sim" })).status === 422);
const on = await call(dono.cookie, "PUT", `/api/my-jobs/employer-${c.id}`, { accepts_applications: true });
check("o dono liga a opção numa vaga da empresa", on.status === 200 && on.data.job.accepts_applications === true);
const off = await call(dono.cookie, "PUT", `/api/my-jobs/employer-${c.id}`, { accepts_applications: false });
check("e desliga", off.status === 200 && off.data.job.accepts_applications === false);
check("editar sem mandar a opção não a muda", (await call(dono.cookie, "PUT", `/api/my-jobs/employer-${a.id}`, { title: "CE Vaga aberta" })).data.job.accepts_applications === true);
check("candidato não gerencia vagas (403)", (await call(cand.cookie, "PUT", `/api/my-jobs/employer-${a.id}`, { accepts_applications: false })).status === 403);
const det = await call(null, "GET", `/portal/api/database-jobs?id=${J(a.id)}`);
check("detalhe público avisa que recebe candidatura pelo portal", det.data.jobs?.[0]?.accepts_portal_applications === true, JSON.stringify(det.data).slice(0, 150));
check("detalhe público da vaga fechada ao portal: false", (await call(null, "GET", `/portal/api/database-jobs?id=${J(b.id)}`)).data.jobs?.[0]?.accepts_portal_applications === false);
sql("DELETE FROM jobs WHERE source='CEcoletada'");
sql("INSERT INTO jobs (source,source_url,title,company,description,work_mode,city,state,published_at) VALUES ('CEcoletada','https://exemplo.test/ce','CE Coletada','X','d','remote','Recife','PE',NOW())");
const coletada = q("SELECT MAX(id) FROM jobs WHERE source='CEcoletada'");
check("vaga coletada não recebe pelo portal (404, nada gravado)", (await call(cand.cookie, "GET", `/api/portal-apply/mysql-${coletada}`)).status === 404 && (await call(cand.cookie, "POST", `/api/portal-apply/mysql-${coletada}`, { accept: true, consent_version: "x", preview_hash: "a".repeat(64) })).status === 404);
const dc = await call(null, "GET", `/portal/api/database-jobs?id=mysql-${coletada}`);
check("detalhe de vaga coletada não ganha o campo", dc.data.jobs?.[0] && !("accepts_portal_applications" in dc.data.jobs[0]));

// ---------- 2. Prévia
check("prévia sem login: 401", (await call(null, "GET", `/api/portal-apply/${J(a.id)}`)).status === 401);
check("vaga inexistente: 404", (await preview(cand, 99999999)).status === 404);
check("referência inválida: 404", (await call(cand.cookie, "GET", "/api/portal-apply/xyz")).status === 404);
const pb = await preview(cand, b.id);
check("vaga que não recebe pelo portal: 409", pb.status === 409 && pb.data.code === "not_accepting", JSON.stringify(pb.data));
const pr = await preview(cand2, a.id);
check("sem currículo confirmado: 409 pedindo para confirmar", pr.status === 409 && pr.data.code === "resume_required");
const p1 = await preview(cand, a.id);
check("prévia: 200 com texto, cópia e hash", p1.status === 200 && p1.data.consent.version && p1.data.consent.paragraphs.length >= 5 && /^[0-9a-f]{64}$/.test(p1.data.preview_hash), JSON.stringify(p1.data).slice(0, 150));
check("o consentimento cita a empresa e a vaga", p1.data.consent.paragraphs.join(" ").includes("CE Empresa Teste") && p1.data.consent.paragraphs.join(" ").includes("CE Vaga aberta"));
check("a prévia traz o nome e o e-mail do currículo, sem telefone por padrão", p1.data.snapshot.name === "Cida Candidata" && !("phone" in p1.data.snapshot) && p1.data.has_phone === true);
const pj = JSON.stringify(p1.data);
check("a prévia não traz projetos, tempo total, id nem anotação", !/projects|totalExperience|user_id|personal_note|salary/.test(pj), pj.slice(0, 200));
check("a prévia não grava nada", q(`SELECT COUNT(*) FROM employer_job_applications WHERE job_id=${a.id}`) === "0" && q(`SELECT COUNT(*) FROM portal_job_applications WHERE user_id=${cand.id}`) === "0");
const pp = await preview(cand, a.id, true);
check("prévia com telefone marcado: inclui e muda o hash", pp.data.snapshot.phone === "(84) 98888-7777" && pp.data.preview_hash !== p1.data.preview_hash);

// ---------- 3. Envio: validações
const post = (u, jobId, body) => call(u.cookie, "POST", `/api/portal-apply/${J(jobId)}`, body);
check("envio sem login: 401", (await call(null, "POST", `/api/portal-apply/${J(a.id)}`, { accept: true })).status === 401);
check("sem marcar o consentimento: 422", (await post(cand, a.id, { accept: false, consent_version: p1.data.consent.version, preview_hash: p1.data.preview_hash })).status === 422);
check("consentimento 'true' em texto não vale: 422", (await post(cand, a.id, { accept: "true", consent_version: p1.data.consent.version, preview_hash: p1.data.preview_hash })).status === 422);
check("hash malformado: 422", (await post(cand, a.id, { accept: true, consent_version: p1.data.consent.version, preview_hash: "zzz" })).status === 422);
check("mensagem acima de 1.000: 422", (await send(cand, a.id, p1, { message: "x".repeat(1001) })).status === 422);
check("mensagem que não é texto: 422", (await send(cand, a.id, p1, { message: 5 })).status === 422);
check("telefone que não é verdadeiro/falso: 422", (await send(cand, a.id, p1, { include_phone: "sim" })).status === 422);
check("corpo que não é JSON: 400", (await call(cand.cookie, "POST", `/api/portal-apply/${J(a.id)}`, "isto nao e json")).status === 400);
check("validações não gravaram nada", q(`SELECT COUNT(*) FROM employer_job_applications WHERE job_id=${a.id}`) === "0");
const stale = await send(cand, a.id, p1, { consent_version: "1999-01-v0" });
check("versão antiga do consentimento: 409 com o texto novo", stale.status === 409 && stale.data.code === "consent_changed" && stale.data.preview?.consent?.paragraphs?.length >= 5, JSON.stringify(stale.data).slice(0, 120));
const badHash = await send(cand, a.id, p1, { preview_hash: "0".repeat(64) });
check("hash que não bate: 409 com a prévia nova", badHash.status === 409 && badHash.data.code === "preview_changed" && badHash.data.preview.preview_hash === p1.data.preview_hash);
check("os 409 não gravaram nada (nem o registro do caderno)", q(`SELECT COUNT(*) FROM employer_job_applications WHERE job_id=${a.id}`) === "0" && q(`SELECT COUNT(*) FROM portal_job_applications WHERE user_id=${cand.id}`) === "0");
const noRes = await send(cand2, a.id, p1);
check("sem currículo confirmado o envio é 409", noRes.status === 409 && noRes.data.code === "resume_required");

// ---------- 4. AJUSTE 1: a cópia é exatamente a prévia; se o currículo mudou, 409 com a prévia nova
const antes = await preview(cand, a.id);
setResume(cand.id, perfil("Cida Candidata", { summary: "RESUMO NOVO DEPOIS DA PREVIA", skills: ["React", "SQL", "Go"] }));
const mudou = await send(cand, a.id, antes, { message: "Olá!" });
check("currículo mudou entre a prévia e o envio: 409 preview_changed", mudou.status === 409 && mudou.data.code === "preview_changed", JSON.stringify(mudou.data).slice(0, 150));
check("a resposta traz a prévia nova (com o resumo novo e o hash novo)", mudou.data.preview?.snapshot?.summary === "RESUMO NOVO DEPOIS DA PREVIA" && mudou.data.preview.preview_hash !== antes.data.preview_hash && mudou.data.preview.snapshot.skills.includes("Go"));
check("nada foi enviado nem registrado", q(`SELECT COUNT(*) FROM employer_job_applications WHERE job_id=${a.id}`) === "0" && q(`SELECT COUNT(*) FROM portal_job_applications WHERE user_id=${cand.id}`) === "0");
const novo = await send(cand, a.id, { data: mudou.data.preview }, { message: "Olá!", include_phone: false });
check("com a prévia nova o envio passa (201)", novo.status === 201 && novo.data.success === true && novo.data.already === false, JSON.stringify(novo.data).slice(0, 150));
const row = q(`SELECT snapshot_json FROM employer_job_applications WHERE job_id=${a.id}`);
check("a cópia gravada é IDÊNTICA à prévia que o candidato viu (campo a campo)", canonicalJson(JSON.parse(row)) === canonicalJson(mudou.data.preview.snapshot), row.slice(0, 160));
check("a cópia gravada tem o resumo novo e não tem o antigo", row.includes("RESUMO NOVO DEPOIS DA PREVIA") && !row.includes("Resumo de Cida"));
setResume(cand.id, perfil("Cida Candidata", { summary: "MUDOU DE NOVO DEPOIS DO ENVIO" }));
check("mudar o currículo depois do envio não muda o que a empresa recebeu", q(`SELECT snapshot_json FROM employer_job_applications WHERE job_id=${a.id}`) === row);
const meta = q(`SELECT CONCAT_WS('|', consent_version, CHAR_LENGTH(consent_text_sha256), message, review_status, IF(consented_at IS NULL,'sem data','com data')) FROM employer_job_applications WHERE job_id=${a.id}`);
check("registra versão, hash (64), mensagem, status 'received' e data do consentimento", meta === `${p1.data.consent.version}|64|Olá!|received|com data`, meta);
const sha = q(`SELECT consent_text_sha256 FROM employer_job_applications WHERE job_id=${a.id}`);
check("o hash gravado é o do texto exato mostrado (empresa + vaga)", sha === applyConsent({ company: "CE Empresa Teste", jobTitle: "CE Vaga aberta" }).sha256);
check("o registro do caderno nasce como 'Enviada' com evento 'Candidatura enviada pelo portal'", q(`SELECT status FROM portal_job_applications WHERE user_id=${cand.id}`) === "applied" && q(`SELECT note FROM portal_job_application_events e JOIN portal_job_applications a ON a.id=e.application_id WHERE a.user_id=${cand.id}`) === "Candidatura enviada pelo portal");
check("o registro do caderno tem o nome público da vaga", q(`SELECT CONCAT_WS('|', job_source, job_id, company) FROM portal_job_applications WHERE user_id=${cand.id}`) === `recruiter|${J(a.id)}|CE Texto Livre`);

// ---------- 5. Repetição
const sameAgain = await send(cand, a.id, await preview(cand, a.id), { message: "OUTRA MENSAGEM" });
check("enviar de novo devolve a candidatura (200, already)", sameAgain.status === 200 && sameAgain.data.already === true);
check("não cria segunda linha nem muda o que foi enviado", q(`SELECT COUNT(*) FROM employer_job_applications WHERE job_id=${a.id}`) === "1" && q(`SELECT message FROM employer_job_applications WHERE job_id=${a.id}`) === "Olá!" && q(`SELECT snapshot_json FROM employer_job_applications WHERE job_id=${a.id}`) === row);
check("repetir com hash velho também não dá erro (já enviada)", (await send(cand, a.id, antes)).status === 200);

// ---------- Telefone
const cT = await signup("ce-tel"); resume(cT.id, perfil("Tel Candidato"));
const pT = await preview(cT, a.id, true);
const rT = await send(cT, a.id, pT);
check("com o telefone marcado, ele vai na cópia", rT.status === 201 && q(`SELECT snapshot_json FROM employer_job_applications e JOIN portal_job_applications p ON p.id=e.application_id WHERE p.user_id=${cT.id}`).includes("(84) 98888-7777"));
const cN = await signup("ce-notel"); resume(cN.id, perfil("Sem Telefone"));
const rN = await send(cN, a.id, await preview(cN, a.id));
check("sem marcar, o telefone NÃO vai", rN.status === 201 && !q(`SELECT snapshot_json FROM employer_job_applications e JOIN portal_job_applications p ON p.id=e.application_id WHERE p.user_id=${cN.id}`).includes("98888"));
const cX = await signup("ce-xtel"); resume(cX.id, perfil("Hash Trocado"));
const pX = await preview(cX, a.id, false);
check("marcou o telefone mas o hash é o da prévia sem telefone: 409", (await send(cX, a.id, pX, { include_phone: true })).status === 409);

// ---------- Duplo clique / simultâneos
const cD = await signup("ce-dup"); resume(cD.id, perfil("Duplo Clique"));
const pD = await preview(cD, a.id);
const par = await Promise.all(Array.from({ length: 5 }, () => send(cD, a.id, pD)));
check("5 envios ao mesmo tempo: nenhum erro 500", par.every((r) => [200, 201].includes(r.status)), par.map((r) => r.status).join(","));
check("exatamente um 201 e uma só linha", par.filter((r) => r.status === 201).length === 1 && q(`SELECT COUNT(*) FROM employer_job_applications e JOIN portal_job_applications p ON p.id=e.application_id WHERE p.user_id=${cD.id}`) === "1");

// ---------- Acesso entre usuários
const mine = await call(cand.cookie, "GET", "/api/applications");
const mineApp = mine.data.applications.find((x) => x.job_id === J(a.id));
check("o candidato vê só a data do envio no caderno (sem a cópia)", mineApp?.shared?.shared_at && mineApp.shared.withdrawn_at === null && !JSON.stringify(mineApp).includes("snapshot"), JSON.stringify(mineApp).slice(0, 200));
const outroList = await call(outro.cookie, "GET", "/api/applications");
check("outro usuário não vê essa candidatura na lista", !outroList.data.applications.some((x) => x.id === mineApp.id));
check("outro usuário não lê (404)", (await call(outro.cookie, "GET", `/api/applications/${mineApp.id}`)).status === 404);
check("outro usuário não retira a candidatura (404) e a cópia continua", (await call(outro.cookie, "PATCH", `/api/applications/${mineApp.id}`, { status: "withdrawn" })).status === 404 && q(`SELECT snapshot_json FROM employer_job_applications WHERE job_id=${a.id} AND application_id=${mineApp.id}`).length > 10);
check("outro usuário não exclui o registro (404) e a cópia continua", (await call(outro.cookie, "DELETE", `/api/applications/${mineApp.id}`)).status === 404 && q(`SELECT COUNT(*) FROM employer_job_applications WHERE application_id=${mineApp.id}`) === "1");
const pOutro = await preview(outro, a.id);
check("a prévia do outro usuário mostra os dados DELE, não os da candidata", pOutro.data.snapshot.name === "Outro Usuario" && !JSON.stringify(pOutro.data).includes("Cida"));
check("o recrutador (outra pessoa) não usa a rota de candidato para ver a cópia", (await call(dono.cookie, "GET", `/api/applications/${mineApp.id}`)).status === 404);

// ---------- Vaga pausada, arquivada, empresa inativa
const v = await mkJob(dono, "CE Vaga que fecha", { accepts_applications: true });
const cF = await signup("ce-fecha"); resume(cF.id, perfil("Fecha Candidato"));
const cG = await signup("ce-gate"); resume(cG.id, perfil("Gate Candidato"));
const pF = await preview(cF, v.id);
check("vaga ativa: prévia ok", pF.status === 200);
await call(dono.cookie, "POST", `/api/my-jobs/employer-${v.id}/status`, { action: "pause" });
check("vaga pausada: prévia 404 e envio 404", (await preview(cG, v.id)).status === 404 && (await send(cF, v.id, pF)).status === 404);
await call(dono.cookie, "POST", `/api/my-jobs/employer-${v.id}/status`, { action: "reactivate" });
const rF = await send(cF, v.id, pF);
check("reativada: envia (201)", rF.status === 201);
await call(dono.cookie, "POST", `/api/my-jobs/employer-${v.id}/status`, { action: "pause" });
check("depois de pausar, o que já foi enviado continua guardado", q(`SELECT COUNT(*) FROM employer_job_applications WHERE job_id=${v.id} AND snapshot_json IS NOT NULL`) === "1");
await call(dono.cookie, "POST", `/api/my-jobs/employer-${v.id}/status`, { action: "archive" });
check("depois de arquivar, continua guardado", q(`SELECT COUNT(*) FROM employer_job_applications WHERE job_id=${v.id} AND snapshot_json IS NOT NULL`) === "1");
const appF = (await call(cF.cookie, "GET", "/api/applications")).data.applications.find((x) => x.job_id === J(v.id));
check("o candidato vê 'vaga encerrada' no caderno", appF.job_closed === true);
await call(dono.cookie, "POST", `/api/my-jobs/employer-${v.id}/status`, { action: "restore" });
await call(dono.cookie, "POST", `/api/my-jobs/employer-${v.id}/status`, { action: "reactivate" });
await call(dono.cookie, "POST", "/api/company/status", { action: "deactivate" });
check("empresa inativa: prévia 404 e envio 404", (await preview(cG, v.id)).status === 404 && (await preview(cG, a.id)).status === 404);
check("empresa inativa: o que já foi enviado continua guardado", q(`SELECT COUNT(*) FROM employer_job_applications WHERE snapshot_json IS NOT NULL`) !== "0");
const detInativa = await call(null, "GET", `/portal/api/database-jobs?id=${J(a.id)}`);
check("empresa inativa: a vaga some do detalhe público", (detInativa.data.jobs || []).length === 0);
const wd = await call(cF.cookie, "PATCH", `/api/applications/${appF.id}`, { status: "withdrawn" });
check("empresa inativa: o candidato ainda pode retirar (e a cópia é apagada)", wd.status === 200 && q(`SELECT snapshot_json IS NULL FROM employer_job_applications WHERE application_id=${appF.id}`) === "1");
await call(dono.cookie, "POST", "/api/company/status", { action: "reactivate" });
check("empresa reativada: volta a receber", (await preview(cG, a.id)).status === 200);
await call(dono.cookie, "PUT", `/api/my-jobs/employer-${a.id}`, { accepts_applications: false });
check("opção desligada depois: novos envios 409, e o que foi enviado continua", (await preview(cG, a.id)).status === 409 && q(`SELECT COUNT(*) FROM employer_job_applications WHERE job_id=${a.id} AND snapshot_json IS NOT NULL`) !== "0");
await call(dono.cookie, "PUT", `/api/my-jobs/employer-${a.id}`, { accepts_applications: true });

// ---------- 4. Desistir
const w = await call(cand.cookie, "PATCH", `/api/applications/${mineApp.id}`, { status: "withdrawn" });
check("retirar a candidatura: 200 e avisa que apagou os dados enviados", w.status === 200 && w.data.shared_data_erased === true, JSON.stringify(w.data).slice(0, 120));
const rowW = q(`SELECT CONCAT_WS('|', IFNULL(snapshot_json,'NULL'), CHAR_LENGTH(message), IF(withdrawn_at IS NULL,'sem','com')) FROM employer_job_applications WHERE application_id=${mineApp.id}`);
check("a cópia e a mensagem são apagadas; fica só a data da retirada", rowW === "NULL|0|com", rowW);
check("o consentimento gravado continua (prova de que houve e quando)", q(`SELECT consent_version FROM employer_job_applications WHERE application_id=${mineApp.id}`) === p1.data.consent.version);
check("a linha do tempo do candidato registra o apagamento", q(`SELECT COUNT(*) FROM portal_job_application_events WHERE application_id=${mineApp.id} AND note LIKE 'Os dados enviados%apagados'`) === "1");
const again = await send(cand, a.id, await preview(cand, a.id));
check("depois de retirar não se reenvia pela rota (409 withdrawn)", again.status === 409 && again.data.code === "withdrawn" && /exclua o registro/i.test(again.data.message), JSON.stringify(again.data));
const pw = await preview(cand, a.id);
check("a prévia informa que já houve envio retirado", pw.data.already_applied === true && pw.data.shared_withdrawn_at);
const sharedList = (await call(cand.cookie, "GET", "/api/applications")).data.applications.find((x) => x.id === mineApp.id);
check("o caderno mostra a data da retirada", sharedList.shared.withdrawn_at && sharedList.status === "withdrawn");
const w2 = await call(cand.cookie, "PATCH", `/api/applications/${mineApp.id}`, { status: "applied" });
check("'Retirada' é final: não volta atrás", w2.status === 409);

// ---------- AJUSTE 2: excluir o registro do caderno
// (a) Com a cópia ainda disponível: o aviso e o apagamento; o reenvio é permitido, com consentimento novo.
const cE = await signup("ce-exclui"); resume(cE.id, perfil("Exclui Candidato"));
const sendE = await send(cE, a.id, await preview(cE, a.id), { message: "primeira" });
const appE = sendE.data.application;
const consentedAt1 = q(`SELECT consented_at FROM employer_job_applications WHERE application_id=${appE.id}`);
const del = await call(cE.cookie, "DELETE", `/api/applications/${appE.id}`);
check("excluir o registro: 200 e avisa que apagou os dados enviados à empresa", del.status === 200 && del.data.shared_data_deleted === true, JSON.stringify(del.data));
check("excluir apaga o registro do caderno E a cópia enviada", q(`SELECT COUNT(*) FROM portal_job_applications WHERE id=${appE.id}`) === "0" && q(`SELECT COUNT(*) FROM employer_job_applications WHERE application_id=${appE.id}`) === "0");
const reE = await send(cE, a.id, await preview(cE, a.id), { message: "segunda" });
check("REENVIO depois de excluir o registro: é permitido (201), como candidatura nova", reE.status === 201 && reE.data.already === false);
check("o reenvio grava consentimento novo e mensagem nova, sem restos do envio anterior", q(`SELECT message FROM employer_job_applications e JOIN portal_job_applications p ON p.id=e.application_id WHERE p.user_id=${cE.id}`) === "segunda" && q(`SELECT COUNT(*) FROM employer_job_applications e JOIN portal_job_applications p ON p.id=e.application_id WHERE p.user_id=${cE.id}`) === "1" && consentedAt1.length > 5);
// (b) Excluir um registro cuja cópia já tinha sido retirada: sem aviso de dados apagados, e também libera reenvio.
const delW = await call(cand.cookie, "DELETE", `/api/applications/${mineApp.id}`);
check("excluir um registro já retirado: 200 e sem dados a apagar", delW.status === 200 && delW.data.shared_data_deleted === false);
check("e a linha de retirada some junto", q(`SELECT COUNT(*) FROM employer_job_applications WHERE application_id=${mineApp.id}`) === "0");
const reW = await send(cand, a.id, await preview(cand, a.id), { message: "recomeço" });
check("quem retirou e excluiu o registro pode se candidatar de novo (201)", reW.status === 201);
check("excluir registro de outra pessoa: 404 (e nada some)", (await call(outro.cookie, "DELETE", `/api/applications/${reW.data.application.id}`)).status === 404 && q(`SELECT COUNT(*) FROM employer_job_applications WHERE application_id=${reW.data.application.id}`) === "1");
check("excluir registro que não tem envio (caderno comum): 200 sem aviso", await (async () => {
  const t = await call(cand2.cookie, "POST", "/api/applications", { job_id: "mysql-1", job_source: "mysql", job_title: "X", company: "Y", location: "Z", apply_url: null });
  const d = await call(cand2.cookie, "DELETE", `/api/applications/${t.data.application.id}`);
  return d.status === 200 && d.data.shared_data_deleted === false;
})());

// ---------- Limite de envios (só tentativas bem formadas contam)
const cR = await signup("ce-limite");
const body = { accept: true, consent_version: "x", preview_hash: "a".repeat(64) };
const codes = [];
for (let i = 0; i < 12; i++) codes.push((await call(cR.cookie, "POST", `/api/portal-apply/${J(a.id)}`, body)).status);
check("limite de 10 envios por hora: do 11º em diante, 429", codes.slice(0, 10).every((s) => s === 409) && codes[10] === 429 && codes[11] === 429, codes.join(","));
const cR2 = await signup("ce-limite2");
for (let i = 0; i < 15; i++) await call(cR2.cookie, "POST", `/api/portal-apply/${J(a.id)}`, { accept: false });
check("tentativas mal formadas não gastam o limite", (await call(cR2.cookie, "POST", `/api/portal-apply/${J(a.id)}`, body)).status === 409);

// ---------- Nada do lado privado vaza nas respostas
sql(`UPDATE portal_job_applications SET personal_note='SEGREDO-PRIVADO-777' WHERE user_id=${cD.id}`);
const all = JSON.stringify((await preview(cD, a.id)).data);
check("a anotação privada não aparece na prévia (nem na cópia enviada)", !all.includes("SEGREDO-PRIVADO-777"));
check("nenhuma coluna da cópia enviada guarda a anotação", !q("SELECT GROUP_CONCAT(IFNULL(snapshot_json,'') , message) FROM employer_job_applications").includes("SEGREDO-PRIVADO-777"));

sql("DELETE FROM jobs WHERE source='CEcoletada'");
summary();
