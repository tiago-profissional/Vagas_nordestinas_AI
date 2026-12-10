import { NextResponse } from "next/server";

import { findClosedJobKeys, jobRefKey } from "../../lib/closed-jobs";
import { hasConsent } from "../../lib/consents";
import {
  clearJobViews,
  jobViewsErrorResponse,
  listJobViews,
  readJobViewInput,
  recordJobView,
  requireHistoryUser,
  toPublicJobView,
} from "../../lib/job-views";
import { consumeRateLimit, tooManyRequestsResponse } from "../../lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/** Histórico do usuário (últimas vagas, mais recente primeiro). */
export async function GET(request: Request) {
  try {
    const user = await requireHistoryUser(request);
    const enabled = await hasConsent(user.id, "history");
    const rows = await listJobViews(user.id);
    const closed = await findClosedJobKeys(rows);
    return NextResponse.json(
      {
        success: true,
        history_enabled: enabled,
        views: rows.map((row) => toPublicJobView(row, closed.has(jobRefKey(row)))),
      },
      { headers: NO_STORE },
    );
  } catch (error) {
    return jobViewsErrorResponse(error);
  }
}

/** Registra que o usuário abriu uma vaga. Sem consentimento, não grava nada. */
export async function POST(request: Request) {
  try {
    const user = await requireHistoryUser(request);
    const limit = consumeRateLimit(`job-views:${user.id}`, 120, 60 * 1000);
    if (!limit.allowed) return tooManyRequestsResponse(limit.retryAfterSeconds);

    const input = await readJobViewInput(request);
    if (!(await hasConsent(user.id, "history"))) {
      return NextResponse.json(
        { success: true, recorded: false },
        { headers: NO_STORE },
      );
    }
    await recordJobView(user.id, input);
    return NextResponse.json(
      { success: true, recorded: true },
      { headers: NO_STORE },
    );
  } catch (error) {
    return jobViewsErrorResponse(error);
  }
}

/** Limpar histórico: apaga de fato todas as linhas do usuário. */
export async function DELETE(request: Request) {
  try {
    const user = await requireHistoryUser(request);
    const removed = await clearJobViews(user.id);
    return NextResponse.json(
      { success: true, removed },
      { headers: NO_STORE },
    );
  } catch (error) {
    return jobViewsErrorResponse(error);
  }
}
