import { NextResponse } from "next/server";

import {
  deleteAlert,
  jobAlertsErrorResponse,
  parseAlertId,
  readJsonObject,
  requireAlertUser,
  toPublicAlert,
  updateAlert,
} from "../../../lib/job-alerts";
import { consumeRateLimit, tooManyRequestsResponse } from "../../../lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const user = await requireAlertUser(request);
    const limit = consumeRateLimit(`job-alerts:patch:${user.id}`, 60, 60 * 1000);
    if (!limit.allowed) return tooManyRequestsResponse(limit.retryAfterSeconds);
    const id = parseAlertId((await context.params).id);
    const row = await updateAlert(id, user.id, await readJsonObject(request));
    return NextResponse.json({ success: true, alert: toPublicAlert(row) }, { headers: NO_STORE });
  } catch (error) {
    return jobAlertsErrorResponse(error);
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  try {
    const user = await requireAlertUser(request);
    const id = parseAlertId((await context.params).id);
    await deleteAlert(id, user.id);
    return NextResponse.json({ success: true }, { headers: NO_STORE });
  } catch (error) {
    return jobAlertsErrorResponse(error);
  }
}
