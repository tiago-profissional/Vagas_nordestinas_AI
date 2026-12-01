import { randomUUID } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { ResultSetHeader } from "mysql2/promise";
import { NextResponse } from "next/server";

import {
  authUserHasColumn,
  getAuthPool,
} from "../../../../lib/auth";
import {
  AVATAR_DIRECTORY,
  AVATAR_PUBLIC_PREFIX,
  removeStoredAvatar,
} from "../../../../lib/avatar-storage";
import {
  requireCurrentUser,
  UsersApiError,
  usersApiErrorResponse,
} from "../../../../lib/users";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_AVATAR_SIZE = 3 * 1024 * 1024;

function imageFormat(bytes: Buffer) {
  if (
    bytes.length >= 8 &&
    bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  ) {
    return { extension: "png", mimeType: "image/png" };
  }
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return { extension: "jpg", mimeType: "image/jpeg" };
  }
  if (
    bytes.length >= 12 &&
    bytes.toString("ascii", 0, 4) === "RIFF" &&
    bytes.toString("ascii", 8, 12) === "WEBP"
  ) {
    return { extension: "webp", mimeType: "image/webp" };
  }
  return null;
}

function safeErrorCode(error: unknown) {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string" &&
    /^[A-Z0-9_]+$/.test(error.code)
  ) {
    return error.code;
  }
  return "UNKNOWN";
}

export async function POST(request: Request) {
  let newPath: string | null = null;
  let avatarSaved = false;
  try {
    const user = await requireCurrentUser(request);
    if (!(await authUserHasColumn("avatar_url"))) {
      throw new UsersApiError("O banco atual não permite armazenar uma foto de perfil.", 503);
    }

    const contentLength = Number(request.headers.get("content-length") || 0);
    if (contentLength > MAX_AVATAR_SIZE + 64 * 1024) {
      throw new UsersApiError("A imagem deve ter no máximo 3 MB.", 413);
    }

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      throw new UsersApiError("Formulário de envio inválido.", 400);
    }
    const file = formData.get("avatar");
    if (!(file instanceof File)) {
      throw new UsersApiError("Selecione uma imagem para enviar.", 400);
    }
    if (file.size === 0 || file.size > MAX_AVATAR_SIZE) {
      throw new UsersApiError("A imagem deve ter entre 1 byte e 3 MB.", 413);
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    const format = imageFormat(bytes);
    if (
      !format ||
      (file.type && file.type !== format.mimeType)
    ) {
      throw new UsersApiError("Envie uma imagem PNG, JPEG ou WEBP válida.", 422);
    }

    const filename = `${randomUUID()}.${format.extension}`;
    newPath = join(AVATAR_DIRECTORY, filename);
    await mkdir(AVATAR_DIRECTORY, { recursive: true });
    await writeFile(newPath, bytes, { flag: "wx", mode: 0o644 });

    const avatarUrl = `${AVATAR_PUBLIC_PREFIX}${filename}`;
    const hasUpdatedAt = await authUserHasColumn("updated_at");
    const [result] = await getAuthPool().execute<ResultSetHeader>(
      `UPDATE users
       SET avatar_url = ?${hasUpdatedAt ? ", updated_at = CURRENT_TIMESTAMP" : ""}
       WHERE id = ?`,
      [avatarUrl, user.id],
    );
    if (result.affectedRows !== 1) {
      throw new UsersApiError("Usuário não encontrado.", 404);
    }
    avatarSaved = true;

    try {
      await removeStoredAvatar(user.avatar_url);
    } catch (error) {
      console.error("Previous avatar cleanup failed:", safeErrorCode(error));
    }
    return NextResponse.json(
      { success: true, avatar_url: avatarUrl },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (newPath && !avatarSaved) {
      try {
        await rm(newPath, { force: true });
      } catch (cleanupError) {
        console.error("New avatar cleanup failed:", safeErrorCode(cleanupError));
      }
    }
    return usersApiErrorResponse(error);
  }
}
