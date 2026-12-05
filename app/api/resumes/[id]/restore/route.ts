import { NextResponse } from "next/server";

import { getResume, noStore, parseResumeId, requireResumeUser, restoreResume, resumeErrorResponse, resumeLimit, toPublicResume } from "../../../../lib/resumes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireResumeUser(request);
    const limited = resumeLimit(user.id, "restore", 10, 60 * 60 * 1000);
    if (limited) return limited;
    const newId = await restoreResume(user.id, parseResumeId((await context.params).id));
    return NextResponse.json({ resume: toPublicResume(await getResume(user.id, newId)) }, { status: 201, headers: noStore });
  } catch (error) {
    return resumeErrorResponse(error);
  }
}
