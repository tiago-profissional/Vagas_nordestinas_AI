import { NextResponse } from "next/server";

import {
  createAlert,
  jobAlertsErrorResponse,
  listAlerts,
  readJsonObject,
  requireAlertUser,
  toPublicAlert,
} from "../../lib/job-alerts";
import { consumeRateLimit, tooManyRequestsResponse } from "../../lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  try {
    const user = await requireAlertUser(request);
    const rows = await listAlerts(user.id);
    return NextResponse.json({ success: true, alerts: rows.map(toPublicAlert) }, { headers: NO_STORE });
  } catch (error) {
    return jobAlertsErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAlertUser(request);
    const limit = consumeRateLimit(`job-alerts:${user.id}`, 30, 60 * 60 * 1000);
    if (!limit.allowed) return tooManyRequestsResponse(limit.retryAfterSeconds);
    const row = await createAlert(user.id, await readJsonObject(request));
    return NextResponse.json({ success: true, alert: toPublicAlert(row) }, { status: 201, headers: NO_STORE });
  } catch (error) {
    return jobAlertsErrorResponse(error);
  }
}
