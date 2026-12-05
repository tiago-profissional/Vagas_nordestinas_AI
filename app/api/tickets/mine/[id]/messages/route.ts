import { NextResponse } from "next/server";

import { getMyTicket, replyToMyTicket } from "../../../../../lib/my-tickets";
import { consumeRateLimit, tooManyRequestsResponse } from "../../../../../lib/rate-limit";
import { parseTicketId, validateReply } from "../../../../../lib/ticket-rules";
import { requireTicketUser, ticketsApiErrorResponse, TicketsApiError } from "../../../../../lib/tickets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireTicketUser(request);
    const limit = consumeRateLimit(`ticket-reply:${user.id}`, 20, 60 * 60 * 1000);
    if (!limit.allowed) return tooManyRequestsResponse(limit.retryAfterSeconds);
    const id = parseTicketId((await context.params).id);
    if (!id) throw new TicketsApiError("Chamado não encontrado.", 404);
    if (Number(request.headers.get("content-length")) > 32 * 1024) throw new TicketsApiError("Mensagem grande demais.", 413);
    const text = await request.text();
    if (text.length > 32 * 1024) throw new TicketsApiError("Mensagem grande demais.", 413);
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      throw new TicketsApiError("Corpo JSON inválido.", 400);
    }
    const input = validateReply(body);
    if ("error" in input) throw new TicketsApiError(input.error, 422);
    await replyToMyTicket(user.id, id, input.message);
    return NextResponse.json(await getMyTicket(user.id, id), { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return ticketsApiErrorResponse(error);
  }
}
