// Candidatura pelo portal: regras puras (cópia enviada, prévia, hash, consentimento, elegibilidade).
import "./ts-hooks.mjs";
const R = await import("../../app/lib/portal-apply-rules.ts");

let ok = 0, fail = 0;
const check = (n, c, extra = "") => { if (c) ok++; else fail++; console.log(`${c ? "PASSOU" : "FALHOU"}  ${n}${c ? "" : `  (${extra})`}`); };

// ---- Cópia enviada: só campos permitidos
const perfil = {
  name: "  Maria   da Silva ", email: "maria@example.com", phone: "(84) 99999-0000", location: "Natal, RN",
  summary: "Desenvolvedora.\r\nGosta de dados.", totalExperience: "5 anos",
  skills: ["React", " Node ", "", 7, "SQL"], languages: ["Português", "Inglês"],
  experience: [{ title: "Dev", company: "ACME", period: "2020-2024", current: true, description: "Fez coisas", segredo: "x" }, "lixo", null],
  education: [{ course: "Sistemas", institution: "UFRN", period: "2015-2019", nota: 10 }],
  projects: [{ name: "Projeto", description: "não vai" }],
  personal_note: "NOTA-PRIVADA", salary_expectation: 9000, user_id: 5, ai_score: 88, avatar_url: "http://x/a.png",
};
const sem = R.buildApplySnapshot(perfil, { includePhone: false });
const com = R.buildApplySnapshot(perfil, { includePhone: true });
check("sem marcar, o telefone não vai", !("phone" in sem));
check("marcado, o telefone vai", com.phone === "(84) 99999-0000");
check("nome com espaços arrumados", sem.name === "Maria da Silva");
check("só os campos permitidos existem na cópia", Object.keys(com).every((k) => R.APPLY_SNAPSHOT_FIELDS.includes(k)), Object.keys(com).join(","));
const json = JSON.stringify(com);
check("anotação privada, salário, id, nota da IA e foto nunca entram", !/NOTA-PRIVADA|salary|user_id|ai_score|avatar|9000/.test(json), json);
check("projetos e tempo total de experiência não entram", !("projects" in com) && !("totalExperience" in com));
check("habilidades: só textos não vazios", JSON.stringify(sem.skills) === JSON.stringify(["React", "Node", "SQL"]), JSON.stringify(sem.skills));
check("experiência: só os campos conhecidos, e itens que não são objeto saem", sem.experience.length === 1 && !("segredo" in sem.experience[0]) && sem.experience[0].current === true);
check("formação: só os campos conhecidos", sem.education.length === 1 && !("nota" in sem.education[0]));
check("resumo mantém quebra de linha normalizada", sem.summary === "Desenvolvedora.\nGosta de dados.");

// limites
const grande = R.buildApplySnapshot({ name: "N", email: "e@e.com", skills: Array.from({ length: 200 }, (_, i) => `s${i}`), experience: Array.from({ length: 80 }, () => ({ title: "t", description: "d".repeat(5000) })), summary: "s".repeat(9000) }, { includePhone: false });
check("limites: 60 habilidades, 30 experiências, descrição 1.500, resumo 2.000", grande.skills.length === 60 && grande.experience.length === 30 && grande.experience[0].description.length === 1500 && grande.summary.length === 2000);
check("o tamanho total fica abaixo do teto", Buffer.byteLength(JSON.stringify(grande)) < R.APPLY_SNAPSHOT_MAX_BYTES, String(Buffer.byteLength(JSON.stringify(grande))));
check("caracteres de controle saem", R.buildApplySnapshot({ name: "A\u0000B\u0007C", email: "a@a.com" }, { includePhone: false }).name === "ABC");

// reserva da conta
const reserva = R.buildApplySnapshot({ summary: "x" }, { includePhone: false, fallbackName: "Conta Nome", fallbackEmail: "conta@example.com" });
check("sem nome/e-mail no currículo, usa o da conta", reserva.name === "Conta Nome" && reserva.email === "conta@example.com");
check("sem nome nem e-mail em lugar nenhum: não dá para enviar", !R.snapshotIsSendable(R.buildApplySnapshot({}, { includePhone: false })) && R.snapshotIsSendable(reserva));
check("perfil nulo não quebra", R.buildApplySnapshot(null, { includePhone: false }).skills.length === 0);

// ---- Hash da prévia
const parts = { jobId: 12, jobTitle: "Dev", company: "ACME", snapshot: sem };
const h = R.previewHash(parts);
check("hash é SHA-256 em hexadecimal", /^[0-9a-f]{64}$/.test(h));
check("mesmo conteúdo, mesmo hash (mesmo com chaves em outra ordem)", R.previewHash({ company: "ACME", snapshot: JSON.parse(JSON.stringify(sem)), jobTitle: "Dev", jobId: 12 }) === h);
check("mudou o currículo: hash muda", R.previewHash({ ...parts, snapshot: { ...sem, summary: "outro" } }) !== h);
check("mudou o telefone (marcar): hash muda", R.previewHash({ ...parts, snapshot: com }) !== h);
check("mudou o nome da empresa: hash muda", R.previewHash({ ...parts, company: "ACME 2" }) !== h);
check("mudou o título da vaga: hash muda", R.previewHash({ ...parts, jobTitle: "Dev 2" }) !== h);
check("mudou a vaga: hash muda", R.previewHash({ ...parts, jobId: 13 }) !== h);
check("uma habilidade a mais: hash muda", R.previewHash({ ...parts, snapshot: { ...sem, skills: [...sem.skills, "Go"] } }) !== h);
check("canonicalJson ignora undefined e ordena chaves", R.canonicalJson({ b: 1, a: undefined, c: [2, { z: 1, y: 2 }] }) === '{"b":1,"c":[2,{"y":2,"z":1}]}');

// ---- Mensagem
check("mensagem vazia/ausente vira texto vazio", R.cleanApplyMessage(undefined) === "" && R.cleanApplyMessage(null) === "" && R.cleanApplyMessage("   ") === "");
check("mensagem comum é mantida (aparada)", R.cleanApplyMessage("  Olá!\r\nTenho interesse. ") === "Olá!\nTenho interesse.");
check("mensagem de 1.000 caracteres vale, de 1.001 não", R.cleanApplyMessage("a".repeat(1000)) !== null && R.cleanApplyMessage("a".repeat(1001)) === null);
check("mensagem que não é texto é inválida", R.cleanApplyMessage(5) === null && R.cleanApplyMessage({}) === null && R.cleanApplyMessage(["a"]) === null);
check("mensagem sem caracteres de controle", R.cleanApplyMessage("a\u0000b") === "ab");
check("mensagem não vira HTML (fica como texto)", R.cleanApplyMessage("<img src=x onerror=alert(1)>") === "<img src=x onerror=alert(1)>");

// ---- Referência da vaga
check("recruiter-12 vale", R.parseRecruiterJobRef("recruiter-12") === 12);
check("vaga coletada não vale", R.parseRecruiterJobRef("mysql-12") === null && R.parseRecruiterJobRef("github-3") === null);
check("lixo não vale", ["", "recruiter-", "recruiter-0", "recruiter-01", "recruiter-1a", "employer-3", " recruiter-3", "recruiter-99999999999", "recruiter--1"].every((v) => R.parseRecruiterJobRef(v) === null));
check("número e nulo não valem", R.parseRecruiterJobRef(12) === null && R.parseRecruiterJobRef(null) === null);

// ---- Elegibilidade
const base = { status: "Ativa", accepts_applications: true, company_id: 3, company_status: "Ativa" };
check("vaga de empresa ativa com a opção ligada recebe", R.applyBlock(base) === null);
check("vaga avulsa não recebe", R.applyBlock({ ...base, company_id: null }) === "no_company");
check("opção desligada não recebe", R.applyBlock({ ...base, accepts_applications: false }) === "not_accepting");
check("vaga pausada não recebe", R.applyBlock({ ...base, status: "Pausada" }) === "closed");
check("vaga arquivada não recebe", R.applyBlock({ ...base, status: "Arquivada" }) === "closed");
check("empresa inativa não recebe", R.applyBlock({ ...base, company_status: "Inativa" }) === "closed");
check("vaga visível ao público: Ativa, e empresa Ativa quando houver", R.jobIsVisible(base) && R.jobIsVisible({ ...base, company_id: null, company_status: null }) && !R.jobIsVisible({ ...base, status: "Pausada" }) && !R.jobIsVisible({ ...base, status: "Arquivada" }) && !R.jobIsVisible({ ...base, company_status: "Inativa" }));
check("só vaga de empresa pode ligar a opção", R.canEnableApplications({ company_id: 3 }) && !R.canEnableApplications({ company_id: null }));
check("mensagens de bloqueio existem para todos os motivos", ["no_company", "not_accepting", "closed"].every((k) => R.APPLY_BLOCK_MESSAGES[k]));

// ---- Consentimento
const c = R.applyConsent({ company: "ACME Ltda", jobTitle: "Dev React" });
check("versão do texto definida", c.version === R.APPLY_CONSENT_VERSION && /^\d{4}-\d{2}-v\d+$/.test(c.version));
check("o texto cita a empresa e a vaga", c.text.includes("ACME Ltda") && c.text.includes("Dev React"));
check("o texto diz o que NÃO é enviado e como retirar", /arquivo do currículo/.test(c.text) && /anotações privadas/.test(c.text) && /Retirar candidatura/.test(c.text) && /Excluir registro/.test(c.text));
check("o texto avisa que não há prazo automático e a base legal", /prazo automático/.test(c.text) && /art\. 7º, I/.test(c.text));
check("o texto avisa que é uma cópia", /É uma cópia/.test(c.text));
check("hash do texto é SHA-256 e muda com a empresa", /^[0-9a-f]{64}$/.test(c.sha256) && R.applyConsent({ company: "Outra", jobTitle: "Dev React" }).sha256 !== c.sha256);
check("mesmos dados: mesmo hash", R.applyConsent({ company: "ACME Ltda", jobTitle: "Dev React" }).sha256 === c.sha256);
check("nome sem texto vira genérico, sem quebrar", R.applyConsent({ company: "", jobTitle: "" }).text.includes("a empresa"));
check("só retirar apaga a cópia enviada", R.withdrawalErasesSharedData("withdrawn") && !["applied", "interview", "approved", "rejected", "in_review", "in_progress"].some(R.withdrawalErasesSharedData));
check("limite de envios: 10 por hora", R.APPLY_RATE_LIMIT.max === 10 && R.APPLY_RATE_LIMIT.windowMs === 3_600_000);

console.log(`${ok} de ${ok + fail} passaram`);
process.exit(fail ? 1 : 0);
