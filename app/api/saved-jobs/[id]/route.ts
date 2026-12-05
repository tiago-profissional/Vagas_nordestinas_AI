import { NextResponse } from "next/server";

import {
  deleteSavedJob,
  parseSavedJobId,
  requireSavedJobsUser,
  savedJobsErrorResponse,
} from "../../../lib/saved-jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function DELETE(request: Request, context: RouteContext) {
  try {
    const user = await requireSavedJobsUser(request);
    const { id: rawId } = await context.params;
    const id = parseSavedJobId(rawId);
    await deleteSavedJob(id, user.id);
    return NextResponse.json(
      { success: true },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return savedJobsErrorResponse(error);
  }
}
