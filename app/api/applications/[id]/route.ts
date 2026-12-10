import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { NextResponse } from "next/server";

import {
  APPLICATION_NOTE_MAX,
  applicationStatusLabel,
  canChangeApplicationStatus,
  cleanApplicationNote,
  isApplicationStatus,
} from "../../../lib/application-status";
import {
  applicationsErrorResponse,
  ApplicationsError,
  findApplication,
  listApplicationEvents,
  parseApplicationId,
  recordApplicationEvent,
  requireApplicationUser,
  toPublicApplication,
} from "../../../lib/applications";
import { getAuthPool } from "../../../lib/auth";
import { isJobClosed } from "../../../lib/closed-jobs";
import { consumeRateLimit, tooManyRequestsResponse } from "../../../lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

type RouteContext = {
  params: Promise<{ id: string }>;
};

/** Candidatura do usuário com a linha do tempo. */
export async function GET(request: Request, context: RouteContext) {
  try {
    const user = await requireApplicationUser(request);
    const id = parseApplicationId((await context.params).id);
    const application = await findApplication(id, user.id);
    if (!application) throw new ApplicationsError("Candidatura não encontrada.", 404);
    const events = await listApplicationEvents(id, user.id);
    const closed = await isJobClosed(application);
    return NextResponse.json(
      { success: true, application: toPublicApplication(application, closed), events },
      { headers: NO_STORE },
    );
  } catch (error) {
    return applicationsErrorResponse(error);
  }
}

/**
 * Muda o estado e/ou a nota pessoal: { status?, note? }.
 * Só transições permitidas em application-status.ts.
 */
export async function PATCH(request: Request, context: RouteContext) {
  try {
    const user = await requireApplicationUser(request);
    const limit = consumeRateLimit(`applications:patch:${user.id}`, 60, 60 * 1000);
    if (!limit.allowed) return tooManyRequestsResponse(limit.retryAfterSeconds);
    const id = parseApplicationId((await context.params).id);

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new ApplicationsError("Corpo JSON inválido.", 400);
    }
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      throw new ApplicationsError("Corpo JSON inválido.", 400);
    }
    const { status, note } = body as { status?: unknown; note?: unknown };
    if (status === undefined && note === undefined) {
      throw new ApplicationsError("Nada para atualizar.", 422);
    }
    if (status !== undefined && !isApplicationStatus(status)) {
      throw new ApplicationsError("Status de candidatura inválido.", 422);
    }
    let cleanNote: string | undefined;
    if (note !== undefined) {
      const cleaned = cleanApplicationNote(note);
      if (cleaned === null) {
        throw new ApplicationsError(
          `A nota deve ser um texto com até ${APPLICATION_NOTE_MAX} caracteres.`,
          422,
        );
      }
      cleanNote = cleaned;
    }

    const connection = await getAuthPool().getConnection();
    try {
      await connection.beginTransaction();
      // FOR UPDATE: duas mudanças simultâneas não pulam a regra de transição.
      const [rows] = await connection.execute<(RowDataPacket & { status: string })[]>(
        `SELECT status FROM portal_job_applications
         WHERE id = ? AND user_id = ? FOR UPDATE`,
        [id, user.id],
      );
      const current = rows[0]?.status;
      if (current === undefined) {
        throw new ApplicationsError("Candidatura não encontrada.", 404);
      }
      if (status !== undefined && status !== current) {
        if (!canChangeApplicationStatus(current, status)) {
          throw new ApplicationsError(
            `Não é possível mudar de “${applicationStatusLabel(current)}” para “${applicationStatusLabel(status)}”.`,
            409,
          );
        }
        await connection.execute<ResultSetHeader>(
          `UPDATE portal_job_applications
           SET status = ?, updated_at = CURRENT_TIMESTAMP
           WHERE id = ? AND user_id = ?`,
          [status, id, user.id],
        );
        await recordApplicationEvent(connection, {
          applicationId: id,
          userId: user.id,
          fromStatus: isApplicationStatus(current) ? current : null,
          toStatus: status,
        });
      }
      if (cleanNote !== undefined) {
        await connection.execute<ResultSetHeader>(
          `UPDATE portal_job_applications
           SET personal_note = ?, updated_at = CURRENT_TIMESTAMP
           WHERE id = ? AND user_id = ?`,
          [cleanNote, id, user.id],
        );
      }
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }

    const application = await findApplication(id, user.id);
    if (!application) throw new ApplicationsError("Candidatura não encontrada.", 404);
    return NextResponse.json(
      {
        success: true,
        application: toPublicApplication(application, await isJobClosed(application)),
        events: await listApplicationEvents(id, user.id),
      },
      { headers: NO_STORE },
    );
  } catch (error) {
    return applicationsErrorResponse(error);
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  try {
    const user = await requireApplicationUser(request);
    const id = parseApplicationId((await context.params).id);
    const [result] = await getAuthPool().execute<ResultSetHeader>(
      "DELETE FROM portal_job_applications WHERE id = ? AND user_id = ?",
      [id, user.id],
    );
    if (result.affectedRows !== 1) {
      throw new ApplicationsError("Candidatura não encontrada.", 404);
    }
    return NextResponse.json({ success: true }, { headers: NO_STORE });
  } catch (error) {
    return applicationsErrorResponse(error);
  }
}
