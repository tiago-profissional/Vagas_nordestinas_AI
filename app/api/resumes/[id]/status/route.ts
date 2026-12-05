import { NextResponse } from "next/server";

import { getResume, noStore, parseResumeId, requireResumeUser, resumeErrorResponse, toPublicResume } from "../../../../lib/resumes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireResumeUser(request);
    const row = await getResume(user.id, parseResumeId((await context.params).id));
    return NextResponse.json({ resume: toPublicResume(row) }, { headers: noStore });
  } catch (error) {
    return resumeErrorResponse(error);
  }
}
