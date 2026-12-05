/**
 * Card #56: os 7 estados de uma candidatura e as mudanças permitidas.
 * Módulo puro (sem imports), usado no servidor e na tela, e testado em
 * scripts/tests/unit-56.mjs.
 *
 * Os códigos in_progress e applied já existiam no banco; continuam valendo
 * e passam a ser exibidos como "Preparada" e "Enviada".
 */

export const APPLICATION_STATUSES = [
  "in_progress",
  "applied",
  "in_review",
  "interview",
  "approved",
  "rejected",
  "withdrawn",
] as const;

export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const APPLICATION_STATUS_LABELS: Record<ApplicationStatus, string> = {
  in_progress: "Preparada",
  applied: "Enviada",
  in_review: "Em análise",
  interview: "Entrevista",
  approved: "Aprovada",
  rejected: "Rejeitada",
  withdrawn: "Retirada",
};

/**
 * Para onde cada estado pode ir. O candidato registra o andamento de um
 * processo que acontece fora do portal, então pode pular etapas (ex.: de
 * "Enviada" direto para "Aprovada"), mas não volta para trás, exceto
 * "Entrevista" -> "Em análise" (nova rodada). "Rejeitada" e "Retirada" são
 * finais. "Aprovada" ainda pode virar "Retirada" (recusou a oferta).
 */
export const APPLICATION_TRANSITIONS: Record<ApplicationStatus, readonly ApplicationStatus[]> = {
  in_progress: ["applied", "withdrawn"],
  applied: ["in_review", "interview", "approved", "rejected", "withdrawn"],
  in_review: ["interview", "approved", "rejected", "withdrawn"],
  interview: ["in_review", "approved", "rejected", "withdrawn"],
  approved: ["withdrawn"],
  rejected: [],
  withdrawn: [],
};

export function isApplicationStatus(value: unknown): value is ApplicationStatus {
  return typeof value === "string" && (APPLICATION_STATUSES as readonly string[]).includes(value);
}

export function nextApplicationStatuses(from: unknown): readonly ApplicationStatus[] {
  return isApplicationStatus(from) ? APPLICATION_TRANSITIONS[from] : [];
}

export function canChangeApplicationStatus(from: unknown, to: unknown) {
  return isApplicationStatus(from) && isApplicationStatus(to) &&
    APPLICATION_TRANSITIONS[from].includes(to);
}

export function isFinalApplicationStatus(status: unknown) {
  return isApplicationStatus(status) && APPLICATION_TRANSITIONS[status].length === 0;
}

export function applicationStatusLabel(status: unknown) {
  return isApplicationStatus(status) ? APPLICATION_STATUS_LABELS[status] : "Desconhecido";
}

/** Nota pessoal: texto livre curto, sem caracteres de controle. */
export const APPLICATION_NOTE_MAX = 2000;

export function cleanApplicationNote(value: unknown): string | null {
  if (value === null || value === undefined) return "";
  if (typeof value !== "string") return null;
  const text = value
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f​-‏‪-‮⁦-⁩]/g, "")
    .trim();
  return text.length > APPLICATION_NOTE_MAX ? null : text;
}
