import { after, NextResponse } from "next/server";

import { getResume, noStore, parseResumeId, processResume, requireResumeUser, resumeErrorResponse, resumeLimit, retryResume, toPublicResume } from "../../../../lib/resumes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireResumeUser(request);
    const limited = resumeLimit(user.id, "retry", 10, 60 * 60 * 1000);
    if (limited) return limited;
    const id = parseResumeId((await context.params).id);
    await retryResume(user.id, id);
    const row = await getResume(user.id, id);
    after(() => processResume(id));
    return NextResponse.json({ resume: toPublicResume(row) }, { status: 202, headers: noStore });
  } catch (error) {
    return resumeErrorResponse(error);
  }
}
