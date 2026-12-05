import { randomBytes } from "node:crypto";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { NextResponse } from "next/server";

import { getAuthPool } from "../../lib/auth";
import { consumeRateLimit } from "../../lib/rate-limit";
import {
  requireTicketAdmin,
  requireTicketUser,
  ticketsApiErrorResponse,
  TicketsApiError,
} from "../../lib/tickets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type TicketRow = RowDataPacket & {
  id: number | string;
  ticket_number: string;
  user_id: number | string | null;
  title: string;
  description: string;
  category: string;
  status: "analysis" | "waiting" | "resolved";
  created_at: Date | string;
  updated_at: Date | string;
};

const CATEGORY_MAP: Record<string, string> = {
  ai_interview: "ai_interview",
  "AI Interview": "ai_interview",
  resume_comparison: "resume_comparison",
  Currículo: "resume_comparison",
  jobs: "jobs",
  "Vagas e candidaturas": "jobs",
  account: "account",
  "Conta e acesso": "account",
  other: "other",
  Outro: "other",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toPublicTicket(row: TicketRow) {
  const status =
    row.status === "waiting"
      ? "waiting_for_user"
      : row.status === "resolved"
        ? "resolved"
        : "in_analysis";
  return {
    id: row.id,
    code: row.ticket_number,
    userId: row.user_id,
    title: row.title,
    description: row.description,
    category: row.category,
    status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function GET(request: Request) {
  try {
    await requireTicketAdmin(request);
    const [rows] = await getAuthPool().execute<TicketRow[]>(
      `SELECT id, ticket_number, user_id, title, description, category, status,
              created_at, updated_at
       FROM tickets
       ORDER BY updated_at DESC, id DESC`,
    );
    return NextResponse.json(
      { success: true, tickets: rows.map(toPublicTicket) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return ticketsApiErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireTicketUser(request);
    const rate = consumeRateLimit(`ticket:${user.id}`, 5, 60 * 60 * 1000);
    if (!rate.allowed) {
      throw new TicketsApiError(
        "Muitos chamados em pouco tempo. Tente novamente mais tarde.",
        429,
      );
    }
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new TicketsApiError("Corpo JSON inválido.", 400);
    }
    if (!isRecord(body)) {
      throw new TicketsApiError("Corpo JSON inválido.", 400);
    }

    const title = typeof body.title === "string" ? body.title.trim() : "";
    const description =
      typeof body.description === "string" ? body.description.trim() : "";
    const category =
      typeof body.category === "string" ? CATEGORY_MAP[body.category] : null;
    if (title.length < 5 || title.length > 160) {
      throw new TicketsApiError("O título deve ter entre 5 e 160 caracteres.", 422);
    }
    if (description.length < 20 || description.length > 5000) {
      throw new TicketsApiError("A descrição deve ter entre 20 e 5.000 caracteres.", 422);
    }
    if (!category) {
      throw new TicketsApiError("Selecione uma categoria válida.", 422);
    }

    const pool = getAuthPool();
    let ticketId = 0;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const ticketNumber =
        `VN-${Date.now().toString(36).slice(-8).toUpperCase()}-${randomBytes(3).toString("hex").toUpperCase()}`;
      try {
        const [result] = await pool.execute<ResultSetHeader>(
          `INSERT INTO tickets (ticket_number, user_id, title, description, category)
           VALUES (?, ?, ?, ?, ?)`,
          [ticketNumber, user.id, title, description, category],
        );
        ticketId = result.insertId;
        break;
      } catch (error) {
        if (
          typeof error === "object" &&
          error !== null &&
          "code" in error &&
          error.code === "ER_DUP_ENTRY" &&
          attempt < 2
        ) {
          continue;
        }
        throw error;
      }
    }

    if (!ticketId) {
      throw new Error("ticket_insert_failed");
    }
    const [rows] = await pool.execute<TicketRow[]>(
      `SELECT id, ticket_number, user_id, title, description, category, status,
              created_at, updated_at
       FROM tickets WHERE id = ? LIMIT 1`,
      [ticketId],
    );
    if (!rows[0]) {
      throw new Error("ticket_insert_not_found");
    }
    return NextResponse.json(
      { success: true, ticket: toPublicTicket(rows[0]) },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return ticketsApiErrorResponse(error);
  }
}
