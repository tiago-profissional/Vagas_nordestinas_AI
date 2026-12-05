import { NextResponse } from "next/server";

import { deleteResume, noStore, parseResumeId, requireConfirmation, requireResumeUser, resumeErrorResponse, resumeLimit } from "../../../lib/resumes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireResumeUser(request);
    const limited = resumeLimit(user.id, "delete", 30, 60 * 60 * 1000);
    if (limited) return limited;
    const id = parseResumeId((await context.params).id);
    await requireConfirmation(request);
    await deleteResume(user.id, id);
    return NextResponse.json({ success: true }, { headers: noStore });
  } catch (error) {
    return resumeErrorResponse(error);
  }
}
