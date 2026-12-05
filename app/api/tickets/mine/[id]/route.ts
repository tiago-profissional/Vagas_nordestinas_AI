import { NextResponse } from "next/server";

import { getMyTicket } from "../../../../lib/my-tickets";
import { parseTicketId } from "../../../../lib/ticket-rules";
import { requireTicketUser, ticketsApiErrorResponse, TicketsApiError } from "../../../../lib/tickets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireTicketUser(request);
    const id = parseTicketId((await context.params).id);
    if (!id) throw new TicketsApiError("Chamado não encontrado.", 404);
    return NextResponse.json(await getMyTicket(user.id, id), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return ticketsApiErrorResponse(error);
  }
}
