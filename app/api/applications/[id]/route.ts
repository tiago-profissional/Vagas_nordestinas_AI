import type { ResultSetHeader } from "mysql2/promise";
import { NextResponse } from "next/server";

import { getAuthPool } from "../../../lib/auth";
import {
  applicationsErrorResponse,
  ApplicationsError,
  findApplication,
  parseApplicationId,
  requireApplicationUser,
  toPublicApplication,
} from "../../../lib/applications";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const user = await requireApplicationUser(request);
    const { id: rawId } = await context.params;
    const id = parseApplicationId(rawId);
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new ApplicationsError("Corpo JSON inválido.", 400);
    }
    if (
      typeof body !== "object" ||
      body === null ||
      !("status" in body) ||
      body.status !== "applied"
    ) {
      throw new ApplicationsError("Status de candidatura inválido.", 422);
    }

    const existing = await findApplication(id, user.id);
    if (!existing) throw new ApplicationsError("Candidatura não encontrada.", 404);
    await getAuthPool().execute<ResultSetHeader>(
      `UPDATE portal_job_applications
       SET status = 'applied', updated_at = CURRENT_TIMESTAMP
       WHERE id = ? AND user_id = ?`,
      [id, user.id],
    );
    const application = await findApplication(id, user.id);
    if (!application) throw new ApplicationsError("Candidatura não encontrada.", 404);
    return NextResponse.json(
      { success: true, application: toPublicApplication(application) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return applicationsErrorResponse(error);
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  try {
    const user = await requireApplicationUser(request);
    const { id: rawId } = await context.params;
    const id = parseApplicationId(rawId);
    const [result] = await getAuthPool().execute<ResultSetHeader>(
      "DELETE FROM portal_job_applications WHERE id = ? AND user_id = ?",
      [id, user.id],
    );
    if (result.affectedRows !== 1) {
      throw new ApplicationsError("Candidatura não encontrada.", 404);
    }
    return NextResponse.json(
      { success: true },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return applicationsErrorResponse(error);
  }
}
