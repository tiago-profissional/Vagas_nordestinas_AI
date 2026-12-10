import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { NextResponse } from "next/server";

import {
  authUserHasColumn,
  AUTH_SESSION_COOKIE,
  getAuthPool,
  getAuthUserActiveCondition,
  sessionCookieOptions,
} from "../../../lib/auth";
import { removeStoredAvatar } from "../../../lib/avatar-storage";
import { companiesReady, detachUserFromCompany } from "../../../lib/company";
import { removeResumeFile } from "../../../lib/resume-files";
import { auditAccountDeletion, listResumeFiles } from "../../../lib/resumes";
import {
  requireCurrentUser,
  UsersApiError,
  usersApiErrorResponse,
} from "../../../lib/users";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(request: Request) {
  try {
    const user = await requireCurrentUser(request);
    const pool = getAuthPool();
    // Lidos antes: as linhas somem junto com a conta (ON DELETE CASCADE).
    const resumeFiles = await listResumeFiles(user.id);
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();

      const activeCondition = await getAuthUserActiveCondition();
      if (user.role === "admin" && (await authUserHasColumn("role"))) {
        const [adminRows] = await connection.execute<
          (RowDataPacket & { total: number })[]
        >(
          `SELECT COUNT(*) AS total FROM users
           WHERE role = 'admin' AND ${activeCondition}`,
        );
        if (Number(adminRows[0]?.total || 0) <= 1) {
          throw new UsersApiError(
            "A conta é o último administrador e não pode ser excluída.",
            409,
          );
        }
      }

      // Empresa: a pessoa sai da empresa ANTES de a conta ser apagada, na mesma transação.
      // Membro: as vagas da empresa que ele respondia passam ao dono. Dono com outros membros:
      // o membro mais antigo vira dono. Dono sozinho: a empresa e as vagas dela são apagadas de
      // verdade. As vagas avulsas dele saem junto com a conta (ON DELETE CASCADE do usuário).
      if (await companiesReady()) await detachUserFromCompany(connection, user.id);

      const userOwnedTables = [
        "candidaturas",
        "curriculos",
        "job_applications",
        "password_resets",
        "tickets",
      ] as const;
      const [userOwnedTableRows] = await connection.execute<RowDataPacket[]>(
        `SELECT TABLE_NAME
         FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE()
           AND TABLE_NAME IN (${userOwnedTables.map(() => "?").join(", ")})
           AND COLUMN_NAME = 'user_id'`,
        [...userOwnedTables],
      );
      const userOwnedTableNames = new Set(
        userOwnedTableRows.map((row) => String(row.TABLE_NAME)),
      );
      for (const table of userOwnedTables) {
        if (userOwnedTableNames.has(table)) {
          await connection.execute(
            `DELETE FROM \`${table}\` WHERE user_id = ?`,
            [user.id],
          );
        }
      }

      const [result] = await connection.execute<ResultSetHeader>(
        "DELETE FROM users WHERE id = ?",
        [user.id],
      );
      if (result.affectedRows !== 1) {
        throw new UsersApiError("Usuário não encontrado.", 404);
      }
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }

    try {
      await Promise.all(resumeFiles.map((file) => removeResumeFile(file.storedName)));
      if (resumeFiles.length) await auditAccountDeletion(user.id, resumeFiles.map((file) => file.version));
      await removeStoredAvatar(user.avatar_url);
    } catch (error) {
      console.error(
        "Deleted account avatar cleanup failed:",
        typeof error === "object" &&
          error !== null &&
          "code" in error &&
          typeof error.code === "string" &&
          /^[A-Z0-9_]+$/.test(error.code)
          ? error.code
          : "UNKNOWN",
      );
    }

    const response = NextResponse.json(
      { success: true, message: "Conta excluída com sucesso." },
      { headers: { "Cache-Control": "no-store" } },
    );
    const cookieOptions = sessionCookieOptions();
    response.cookies.set(AUTH_SESSION_COOKIE, "", { ...cookieOptions, maxAge: 0 });
    response.cookies.set("vn_token", "", { ...cookieOptions, maxAge: 0 });
    return response;
  } catch (error) {
    return usersApiErrorResponse(error);
  }
}
