import { NextResponse } from "next/server";

import { listMyTickets } from "../../../lib/my-tickets";
import { requireTicketUser, ticketsApiErrorResponse } from "../../../lib/tickets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const user = await requireTicketUser(request);
    return NextResponse.json({ tickets: await listMyTickets(user.id) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return ticketsApiErrorResponse(error);
  }
}
