import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";

import { getAuthPool } from "./auth";
import { ticketColumns, toTicket } from "./my-tickets";
import { canReply, MAX_MESSAGES_PER_TICKET } from "./ticket-rules";
import { TicketsApiError } from "./tickets";

// Lado do suporte. Quem chama já precisa ter passado por requireTicketAdmin.
type Row = RowDataPacket & Record<string, unknown>;

async function findTicket(id: number) {
  const [rows] = await getAuthPool().execute<Row[]>(
    `SELECT ${await ticketColumns()}, user_id FROM tickets WHERE id = ? LIMIT 1`,
    [id],
  );
  if (!rows[0]) throw new TicketsApiError("Chamado não encontrado.", 404);
  return { ticket: toTicket(rows[0]), ownerId: rows[0].user_id === null ? null : Number(rows[0].user_id) };
}

export async function getSupportTicket(id: number) {
  const { ticket, ownerId } = await findTicket(id);
  const [messages] = await getAuthPool().execute<Row[]>(
    "SELECT id, author_role, body, created_at FROM portal_ticket_messages WHERE ticket_id = ? ORDER BY id",
    [id],
  );
  return {
    ticket,
    // Sem conta vinculada não há onde a pessoa ler a resposta.
    canReply: ownerId !== null && canReply(ticket.status),
    messages: messages.map((m) => ({ id: Number(m.id), author: m.author_role === "support" ? "support" : "user", body: String(m.body), createdAt: m.created_at })),
  };
}

export async function replyAsSupport(id: number, message: string) {
  const { ticket, ownerId } = await findTicket(id);
  if (!canReply(ticket.status)) throw new TicketsApiError("Este chamado já foi resolvido.", 409);
  if (ownerId === null) throw new TicketsApiError("Chamado sem conta vinculada: a pessoa não teria onde ler a resposta.", 409);
  const pool = getAuthPool();
  // user_id é o dono do chamado: a resposta aparece em "Meus chamados" e some com a conta.
  const [result] = await pool.execute<ResultSetHeader>(
    `INSERT INTO portal_ticket_messages (ticket_id, user_id, author_role, body)
     SELECT ?, ?, 'support', ? FROM DUAL
     WHERE (SELECT COUNT(*) FROM portal_ticket_messages WHERE ticket_id = ?) < ${MAX_MESSAGES_PER_TICKET}
       AND NOT EXISTS (SELECT 1 FROM portal_ticket_messages WHERE ticket_id = ? AND body = ? AND created_at > NOW() - INTERVAL 2 MINUTE)`,
    [id, ownerId, message, id, id, message],
  );
  if (result.affectedRows !== 1) throw new TicketsApiError("Mensagem repetida ou limite do chamado atingido.", 409);
  await pool.execute("UPDATE tickets SET status = 'waiting', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status <> 'resolved'", [id]);
}

export async function resolveTicket(id: number) {
  await findTicket(id);
  await getAuthPool().execute("UPDATE tickets SET status = 'resolved', updated_at = CURRENT_TIMESTAMP WHERE id = ?", [id]);
}
