import { NextResponse } from "next/server";

import { getResume, noStore, parseResumeId, requireResumeUser, ResumeError, resumeErrorResponse, toProfileResponse } from "../../../../lib/resumes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireResumeUser(request);
    const row = await getResume(user.id, parseResumeId((await context.params).id));
    if (row.status !== "completed") throw new ResumeError("O currículo ainda não terminou de ser processado.", 409);
    return NextResponse.json(toProfileResponse(row), { headers: noStore });
  } catch (error) {
    return resumeErrorResponse(error);
  }
}
