import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { NextResponse } from "next/server";

import {
  authUserHasColumn,
  getAuthPool,
  getAuthUserActiveCondition,
} from "../../../../../lib/auth";
import {
  requireAdminUser,
  UsersApiError,
  usersApiErrorResponse,
} from "../../../../../lib/users";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ id: string }>;
};

type RoleRow = RowDataPacket & {
  id: number;
  name: string;
  email: string;
  role: string | null;
};

function parseUserId(value: string) {
  if (!/^\d+$/.test(value)) {
    throw new UsersApiError("Usuário não encontrado.", 404);
  }
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1 || id > 2_147_483_647) {
    throw new UsersApiError("Usuário não encontrado.", 404);
  }
  return id;
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const admin = await requireAdminUser(request);
    if (!(await authUserHasColumn("role"))) {
      throw new UsersApiError("O banco atual não permite gerenciar papéis.", 503);
    }

    const { id: rawId } = await context.params;
    const id = parseUserId(rawId);
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new UsersApiError("Corpo JSON inválido.", 400);
    }
    if (
      typeof body !== "object" ||
      body === null ||
      !("role" in body) ||
      typeof body.role !== "string" ||
      !["user", "recruiter", "admin"].includes(body.role)
    ) {
      throw new UsersApiError("Papel de usuário inválido.", 422);
    }

    const role = body.role;
    const activeCondition = await getAuthUserActiveCondition();
    const pool = getAuthPool();
    const [existingRows] = await pool.execute<RoleRow[]>(
      `SELECT id, name, email, role FROM users
       WHERE id = ? AND ${activeCondition}
       LIMIT 1`,
      [id],
    );
    const existing = existingRows[0];
    if (!existing) throw new UsersApiError("Usuário não encontrado.", 404);

    if (existing.role === "admin" && role !== "admin") {
      if (admin.id === id) {
        throw new UsersApiError("Não é possível remover seu próprio papel de administrador.", 409);
      }
      const [countRows] = await pool.execute<(RowDataPacket & { total: number })[]>(
        `SELECT COUNT(*) AS total FROM users
         WHERE role = 'admin' AND ${activeCondition}`,
      );
      if (Number(countRows[0]?.total || 0) <= 1) {
        throw new UsersApiError("O sistema precisa manter pelo menos um administrador.", 409);
      }
    }

    const hasUpdatedAt = await authUserHasColumn("updated_at");
    const [result] = await pool.execute<ResultSetHeader>(
      `UPDATE users SET role = ?${hasUpdatedAt ? ", updated_at = CURRENT_TIMESTAMP" : ""}
       WHERE id = ? AND ${activeCondition}`,
      [role, id],
    );
    if (result.affectedRows !== 1) {
      throw new UsersApiError("Usuário não encontrado.", 404);
    }

    return NextResponse.json(
      { success: true, user: { ...existing, role } },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return usersApiErrorResponse(error);
  }
}
