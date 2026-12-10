// Pausar e arquivar vaga de recrutador: status e mudanças permitidas (módulo puro, sem banco).
import "./ts-hooks.mjs";
const { JOB_STATUS, JOB_STATUS_ACTIONS, nextJobStatus, availableJobActions, parseJobStatusAction, isPublicJobStatus, jobRefKey, recruiterJobNumber } =
  await import("../../app/lib/job-status.ts");

let ok = 0, fail = 0;
const check = (n, c, extra = "") => { if (c) ok++; else fail++; console.log(`${c ? "PASSOU" : "FALHOU"}  ${n}${c ? "" : `  (${extra})`}`); };

check("status são Ativa, Pausada e Arquivada", JOB_STATUS.active === "Ativa" && JOB_STATUS.paused === "Pausada" && JOB_STATUS.archived === "Arquivada");
check("as quatro ações existem", JSON.stringify(JOB_STATUS_ACTIONS) === '["pause","reactivate","archive","restore"]');

// Tabela de transições: [status atual, ação, resultado esperado]
const table = [
  ["Ativa", "pause", "Pausada"], ["Ativa", "reactivate", null], ["Ativa", "archive", "Arquivada"], ["Ativa", "restore", null],
  ["Pausada", "pause", null], ["Pausada", "reactivate", "Ativa"], ["Pausada", "archive", "Arquivada"], ["Pausada", "restore", null],
  ["Arquivada", "pause", null], ["Arquivada", "reactivate", null], ["Arquivada", "archive", null], ["Arquivada", "restore", "Pausada"],
];
for (const [from, action, to] of table) {
  check(`${from} + ${action} -> ${to ?? "não permitido"}`, nextJobStatus(from, action) === to, String(nextJobStatus(from, action)));
}
check("restaurar volta como Pausada, nunca direto para Ativa", nextJobStatus("Arquivada", "restore") === "Pausada");
check("status antigo fora da lista (Rascunho) pode ser arquivado", nextJobStatus("Rascunho", "archive") === "Arquivada");
check("status antigo fora da lista não pausa, reativa nem restaura",
  ["pause", "reactivate", "restore"].every((a) => nextJobStatus("Rascunho", a) === null));
check("ação desconhecida não muda nada", nextJobStatus("Ativa", "delete") === null && nextJobStatus("Ativa", undefined) === null);

check("ações oferecidas: Ativa", JSON.stringify(availableJobActions("Ativa")) === '["pause","archive"]', JSON.stringify(availableJobActions("Ativa")));
check("ações oferecidas: Pausada", JSON.stringify(availableJobActions("Pausada")) === '["reactivate","archive"]', JSON.stringify(availableJobActions("Pausada")));
check("ações oferecidas: Arquivada", JSON.stringify(availableJobActions("Arquivada")) === '["restore"]', JSON.stringify(availableJobActions("Arquivada")));

check("parse aceita só as quatro ações", ["pause", "reactivate", "archive", "restore"].every((a) => parseJobStatusAction(a) === a));
check("parse recusa lixo", [null, undefined, 1, {}, [], "", "PAUSE", "delete", "Pausada", "pause "].every((v) => parseJobStatusAction(v) === null));

check("só Ativa é pública", isPublicJobStatus("Ativa") && !isPublicJobStatus("Pausada") && !isPublicJobStatus("Arquivada") && !isPublicJobStatus("ativa") && !isPublicJobStatus(undefined));
check("chave de vaga encerrada junta origem e id", jobRefKey({ job_source: "recruiter", job_id: "recruiter-7" }) === "recruiter:recruiter-7");
check("número da vaga: recruiter-7 e employer-7", recruiterJobNumber({ job_source: "recruiter", job_id: "recruiter-7" }) === 7 && recruiterJobNumber({ job_source: "employer", job_id: "employer-12" }) === 12);
check("número da vaga: outras origens e ids estranhos viram null", [
  { job_source: "mysql", job_id: "mysql-7" }, { job_source: "github", job_id: "recruiter-7" }, { job_source: "recruiter", job_id: "7" },
  { job_source: "recruiter", job_id: "recruiter-7x" }, { job_source: "recruiter", job_id: "recruiter-" }, { job_source: "recruiter", job_id: "recruiter-12345678901" },
  { job_source: "recruiter", job_id: "recruiter-1; DROP TABLE users" },
].every((item) => recruiterJobNumber(item) === null));

console.log(`\n${ok} de ${ok + fail} passaram`);
process.exitCode = fail ? 1 : 0;
