import { NextResponse } from "next/server";

import {
  listSavedJobs,
  readSavedJobInput,
  requireSavedJobsUser,
  saveJob,
  savedJobsErrorResponse,
  toPublicSavedJob,
} from "../../lib/saved-jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const user = await requireSavedJobsUser(request);
    const rows = await listSavedJobs(user.id);
    return NextResponse.json(
      { success: true, saved_jobs: rows.map(toPublicSavedJob) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return savedJobsErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireSavedJobsUser(request);
    const input = await readSavedJobInput(request);
    const { row, created } = await saveJob(user.id, input);
    return NextResponse.json(
      { success: true, saved_job: toPublicSavedJob(row) },
      { status: created ? 201 : 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return savedJobsErrorResponse(error);
  }
}
