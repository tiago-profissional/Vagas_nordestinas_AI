import { NextResponse } from "next/server";

import { consumeRateLimit, tooManyRequestsResponse } from "../../../lib/rate-limit";
import { getSupportTicket, resolveTicket } from "../../../lib/support-tickets";
import { readTicketBody } from "../../../lib/ticket-body";
import { parseTicketId } from "../../../lib/ticket-rules";
import { requireTicketAdmin, ticketsApiErrorResponse, TicketsApiError } from "../../../lib/tickets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "no-store" };
type Context = { params: Promise<{ id: string }> };

async function ticketId(context: Context) {
  const id = parseTicketId((await context.params).id);
  if (!id) throw new TicketsApiError("Chamado não encontrado.", 404);
  return id;
}

export async function GET(request: Request, context: Context) {
  try {
    await requireTicketAdmin(request);
    return NextResponse.json(await getSupportTicket(await ticketId(context)), { headers: noStore });
  } catch (error) {
    return ticketsApiErrorResponse(error);
  }
}

/** { "status": "resolved" } marca como resolvido. */
export async function PATCH(request: Request, context: Context) {
  try {
    const admin = await requireTicketAdmin(request);
    const limit = consumeRateLimit(`ticket-admin:${admin.id}`, 120, 60 * 60 * 1000);
    if (!limit.allowed) return tooManyRequestsResponse(limit.retryAfterSeconds);
    const id = await ticketId(context);
    const body = await readTicketBody(request);
    if ((body as { status?: unknown } | null)?.status !== "resolved") {
      throw new TicketsApiError("Status inválido.", 422);
    }
    await resolveTicket(id);
    return NextResponse.json(await getSupportTicket(id), { headers: noStore });
  } catch (error) {
    return ticketsApiErrorResponse(error);
  }
}
