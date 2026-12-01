import { NextResponse } from "next/server";

import {
  AuthConfigurationError,
  getSessionUser,
} from "./auth";

export class UsersApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "UsersApiError";
  }
}

export async function requireCurrentUser(request: Request) {
  const user = await getSessionUser(request);
  if (!user) {
    throw new UsersApiError("Entre na sua conta para continuar.", 401);
  }
  return user;
}

export async function requireAdminUser(request: Request) {
  const user = await requireCurrentUser(request);
  if (user.role !== "admin") {
    throw new UsersApiError("Você não tem permissão para esta operação.", 403);
  }
  return user;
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

export function usersApiErrorResponse(error: unknown) {
  const headers = { "Cache-Control": "no-store" };
  if (error instanceof UsersApiError) {
    return NextResponse.json(
      { message: error.message },
      { status: error.status, headers },
    );
  }
  if (error instanceof AuthConfigurationError) {
    return NextResponse.json(
      { message: "O serviço de usuários não está configurado." },
      { status: 503, headers },
    );
  }
  console.error("Users API failed:", safeErrorCode(error));
  return NextResponse.json(
    { message: "Não foi possível concluir a solicitação. Tente novamente." },
    { status: 500, headers },
  );
}
