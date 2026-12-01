import { NextResponse } from "next/server";

import {
  AuthConfigurationError,
  getSessionUser,
} from "./auth";

export class TicketsApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "TicketsApiError";
  }
}

export async function requireTicketUser(request: Request) {
  const user = await getSessionUser(request);
  if (!user) {
    throw new TicketsApiError("Entre na sua conta para enviar um chamado.", 401);
  }
  return user;
}

export async function requireTicketAdmin(request: Request) {
  const user = await requireTicketUser(request);
  if (user.role !== "admin") {
    throw new TicketsApiError("Você não tem permissão para ver estes chamados.", 403);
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

export function ticketsApiErrorResponse(error: unknown) {
  const headers = { "Cache-Control": "no-store" };
  if (error instanceof TicketsApiError) {
    return NextResponse.json(
      { message: error.message },
      { status: error.status, headers },
    );
  }
  if (error instanceof AuthConfigurationError) {
    return NextResponse.json(
      { message: "O serviço de chamados não está configurado." },
      { status: 503, headers },
    );
  }
  console.error("Tickets API failed:", safeErrorCode(error));
  return NextResponse.json(
    { message: "Não foi possível concluir a solicitação. Tente novamente." },
    { status: 500, headers },
  );
}
