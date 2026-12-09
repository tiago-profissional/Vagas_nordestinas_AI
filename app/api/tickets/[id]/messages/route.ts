import { NextResponse } from "next/server";

import { consumeRateLimit, tooManyRequestsResponse } from "../../../../lib/rate-limit";
import { getSupportTicket, replyAsSupport } from "../../../../lib/support-tickets";
import { readTicketBody } from "../../../../lib/ticket-body";
import { parseTicketId, validateReply } from "../../../../lib/ticket-rules";
import { requireTicketAdmin, ticketsApiErrorResponse, TicketsApiError } from "../../../../lib/tickets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requireTicketAdmin(request);
    const limit = consumeRateLimit(`ticket-admin:${admin.id}`, 120, 60 * 60 * 1000);
    if (!limit.allowed) return tooManyRequestsResponse(limit.retryAfterSeconds);
    const id = parseTicketId((await context.params).id);
    if (!id) throw new TicketsApiError("Chamado não encontrado.", 404);
    const input = validateReply(await readTicketBody(request));
    if ("error" in input) throw new TicketsApiError(input.error, 422);
    await replyAsSupport(id, input.message);
    return NextResponse.json(await getSupportTicket(id), { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return ticketsApiErrorResponse(error);
  }
}
