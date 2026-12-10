import { NextResponse } from "next/server";

import { parseJobStatusAction } from "../../../../lib/job-status";
import {
  MyJobsError,
  changeManagedJobStatus,
  myJobsErrorResponse,
  parseManagedJobId,
  requireJobManager,
  toManagedJob,
} from "../../../../lib/my-jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ id: string }>;
};

/**
 * Muda o status da vaga: corpo `{ "action": "pause" | "reactivate" | "archive" | "restore" }`.
 * Só o dono ou um admin; cada mudança fica em employer_job_status_events.
 */
export async function POST(request: Request, context: RouteContext) {
  try {
    const user = await requireJobManager(request);
    const { id: rawId } = await context.params;
    const id = parseManagedJobId(rawId);

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new MyJobsError("Corpo JSON inválido.", 400);
    }
    const action = parseJobStatusAction(
      typeof body === "object" && body !== null && !Array.isArray(body)
        ? (body as Record<string, unknown>).action
        : undefined,
    );
    if (!action) {
      throw new MyJobsError(
        "Ação inválida. Use pause, reactivate, archive ou restore.",
        422,
      );
    }

    const { job } = await changeManagedJobStatus(user, id, action);
    return NextResponse.json(
      { success: true, job: toManagedJob(job) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return myJobsErrorResponse(error);
  }
}
