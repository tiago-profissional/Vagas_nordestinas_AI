/**
 * Status das vagas de recrutador (tabela `employer_jobs`) e as mudanças permitidas.
 * Módulo puro (sem imports): serve para a API, para a tela e para os testes.
 *
 * - Ativa: aparece na busca, no detalhe, no link compartilhado, na comparação
 *   e nas recomendações. É o único status que aparece para o público.
 * - Pausada: some de tudo, mas o dono reativa quando quiser.
 * - Arquivada: some de tudo; o "Excluir" do painel passa a arquivar. Restaurar volta
 *   como Pausada (o recrutador revisa antes de reativar).
 */
export const JOB_STATUS = {
  active: "Ativa",
  paused: "Pausada",
  archived: "Arquivada",
} as const;

export type JobStatus = (typeof JOB_STATUS)[keyof typeof JOB_STATUS];
export type JobStatusAction = "pause" | "reactivate" | "archive" | "restore";

export const JOB_STATUS_ACTIONS: readonly JobStatusAction[] = [
  "pause",
  "reactivate",
  "archive",
  "restore",
];

export function parseJobStatusAction(value: unknown): JobStatusAction | null {
  return typeof value === "string" &&
    (JOB_STATUS_ACTIONS as readonly string[]).includes(value)
    ? (value as JobStatusAction)
    : null;
}

/** Status que a ação produz, ou null se ela não vale para o status atual. */
export function nextJobStatus(current: string, action: JobStatusAction): JobStatus | null {
  switch (action) {
    case "pause":
      return current === JOB_STATUS.active ? JOB_STATUS.paused : null;
    case "reactivate":
      return current === JOB_STATUS.paused ? JOB_STATUS.active : null;
    case "archive":
      // Também arquiva status antigos fora da lista (ex.: "Rascunho").
      return current === JOB_STATUS.archived ? null : JOB_STATUS.archived;
    case "restore":
      return current === JOB_STATUS.archived ? JOB_STATUS.paused : null;
    default:
      return null;
  }
}

/** Ações que a tela oferece para o status atual, na ordem de exibição. */
export function availableJobActions(current: string): JobStatusAction[] {
  return JOB_STATUS_ACTIONS.filter((action) => nextJobStatus(current, action) !== null);
}

export const JOB_ACTION_LABELS: Record<JobStatusAction, string> = {
  pause: "Pausar",
  reactivate: "Reativar",
  archive: "Arquivar",
  restore: "Restaurar",
};

/** Só vaga "Ativa" é pública. */
export function isPublicJobStatus(status: unknown) {
  return status === JOB_STATUS.active;
}

type JobRef = { job_id: string; job_source: string };

/** Chave estável de um registro de vaga (origem + id), usada nas listas de histórico. */
export function jobRefKey(item: JobRef) {
  return `${item.job_source}:${item.job_id}`;
}

const RECRUITER_JOB_ID = /^(?:recruiter|employer)-(\d{1,10})$/;

/** Número da vaga de recrutador (`recruiter-7` ou `employer-7`), ou null para outras origens. */
export function recruiterJobNumber(item: JobRef) {
  if (item.job_source !== "recruiter" && item.job_source !== "employer") return null;
  const match = RECRUITER_JOB_ID.exec(String(item.job_id));
  return match ? Number(match[1]) : null;
}
