/** Card #71: regras dos chamados do próprio usuário. Módulo puro. */
export const TICKET_STATUS_LABELS = {
  in_analysis: "Em análise",
  waiting_for_user: "Aguardando sua resposta",
  resolved: "Resolvido",
} as const;
export type PublicTicketStatus = keyof typeof TICKET_STATUS_LABELS;

export const MAX_REPLY = 3000;
export const MAX_MESSAGES_PER_TICKET = 100;

export function publicStatus(value: unknown): PublicTicketStatus {
  return value === "waiting" ? "waiting_for_user" : value === "resolved" ? "resolved" : "in_analysis";
}

export function validateReply(body: unknown): { message: string } | { error: string } {
  const raw = typeof body === "object" && body !== null ? (body as Record<string, unknown>).message : undefined;
  if (typeof raw !== "string") return { error: "Escreva uma mensagem." };
  const message = raw.replace(/\r\n/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim();
  if (message.length < 2) return { error: "Escreva uma mensagem." };
  if (message.length > MAX_REPLY) return { error: `A mensagem pode ter até ${MAX_REPLY} caracteres.` };
  return { message };
}

export const canReply = (status: PublicTicketStatus) => status !== "resolved";

export function parseTicketId(value: string) {
  return /^[1-9]\d{0,9}$/.test(value) ? Number(value) : null;
}
