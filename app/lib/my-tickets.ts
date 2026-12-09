import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";

import { getAuthPool } from "./auth";
import { canReply, MAX_MESSAGES_PER_TICKET, publicStatus } from "./ticket-rules";
import { TicketsApiError } from "./tickets";

type Row = RowDataPacket & Record<string, unknown>;

export async function ticketColumns() {
  // A coluna de prioridade pode não existir no banco atual.
  const [rows] = await getAuthPool().execute<Row[]>(
    "SELECT COUNT(*) AS total FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'tickets' AND column_name = 'priority'",
  );
  const priority = Number(rows[0]?.total) > 0 ? "priority" : "NULL AS priority";
  return `id, ticket_number, title, description, category, status, ${priority}, created_at, updated_at`;
}

export function toTicket(row: Row) {
  return {
    id: Number(row.id),
    code: String(row.ticket_number),
    title: String(row.title),
    description: String(row.description),
    category: String(row.category),
    status: publicStatus(row.status),
    priority: row.priority ? String(row.priority) : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listMyTickets(userId: number) {
  const [rows] = await getAuthPool().execute<Row[]>(
    `SELECT ${await ticketColumns()} FROM tickets WHERE user_id = ? ORDER BY updated_at DESC, id DESC LIMIT 200`,
    [userId],
  );
  return rows.map(toTicket);
}

/** Sempre pelo dono: chamado de outra pessoa responde 404. */
async function findMyTicket(userId: number, id: number) {
  const [rows] = await getAuthPool().execute<Row[]>(
    `SELECT ${await ticketColumns()} FROM tickets WHERE id = ? AND user_id = ? LIMIT 1`,
    [id, userId],
  );
  if (!rows[0]) throw new TicketsApiError("Chamado não encontrado.", 404);
  return toTicket(rows[0]);
}

export async function getMyTicket(userId: number, id: number) {
  const ticket = await findMyTicket(userId, id);
  let messages: Row[] = [];
  try {
    [messages] = await getAuthPool().execute<Row[]>(
      "SELECT id, author_role, body, created_at FROM portal_ticket_messages WHERE ticket_id = ? AND user_id = ? ORDER BY id",
      [id, userId],
    );
  } catch (error) {
    if (!(typeof error === "object" && error && "code" in error && error.code === "ER_NO_SUCH_TABLE")) throw error;
  }
  return {
    ticket,
    canReply: canReply(ticket.status),
    messages: messages.map((m) => ({ id: Number(m.id), author: m.author_role === "support" ? "support" : "user", body: String(m.body), createdAt: m.created_at })),
  };
}

export async function replyToMyTicket(userId: number, id: number, message: string) {
  const ticket = await findMyTicket(userId, id);
  if (!canReply(ticket.status)) throw new TicketsApiError("Chamado resolvido. Abra um novo se precisar.", 409);
  const pool = getAuthPool();
  // Limite e repetição conferidos no próprio INSERT.
  const [result] = await pool.execute<ResultSetHeader>(
    `INSERT INTO portal_ticket_messages (ticket_id, user_id, author_role, body)
     SELECT ?, ?, 'user', ? FROM DUAL
     WHERE (SELECT COUNT(*) FROM portal_ticket_messages WHERE ticket_id = ?) < ${MAX_MESSAGES_PER_TICKET}
       AND NOT EXISTS (SELECT 1 FROM portal_ticket_messages WHERE ticket_id = ? AND body = ? AND created_at > NOW() - INTERVAL 2 MINUTE)`,
    [id, userId, message, id, id, message],
  );
  if (result.affectedRows !== 1) throw new TicketsApiError("Mensagem repetida ou limite do chamado atingido.", 409);
  await pool.execute("UPDATE tickets SET status = 'analysis', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ?", [id, userId]);
}
