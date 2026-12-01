import type { RowDataPacket } from "mysql2/promise";
import { NextResponse } from "next/server";

import {
  authUserHasColumn,
  getAuthPool,
  getAuthUserActiveCondition,
} from "../../../../lib/auth";
import {
  requireAdminUser,
  usersApiErrorResponse,
} from "../../../../lib/users";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type AdminUserRow = RowDataPacket & {
  id: number;
  name: string;
  email: string;
  role: string | null;
};

export async function GET(request: Request) {
  try {
    await requireAdminUser(request);
    const hasRole = await authUserHasColumn("role");
    const activeCondition = await getAuthUserActiveCondition();
    const [rows] = await getAuthPool().execute<AdminUserRow[]>(
      `SELECT id, name, email, ${hasRole ? "role" : "NULL AS role"}
       FROM users
       WHERE ${activeCondition}
       ORDER BY id DESC`,
    );
    return NextResponse.json(
      {
        success: true,
        users: rows.map((row) => ({
          id: row.id,
          name: row.name,
          email: row.email,
          role: row.role || "user",
        })),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return usersApiErrorResponse(error);
  }
}
