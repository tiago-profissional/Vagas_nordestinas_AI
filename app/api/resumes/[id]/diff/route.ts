import { NextResponse } from "next/server";

import { diffProfiles } from "../../../../lib/resume-profile";
import { getEffectiveProfile, noStore, parseResumeId, requireResumeUser, resumeErrorResponse } from "../../../../lib/resumes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Antes (?with=outra versão) e depois (esta versão).
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireResumeUser(request);
    const after = await getEffectiveProfile(user.id, parseResumeId((await context.params).id));
    const before = await getEffectiveProfile(user.id, parseResumeId(new URL(request.url).searchParams.get("with") ?? ""));
    return NextResponse.json(
      { before: { version: before.row.version }, after: { version: after.row.version }, changes: diffProfiles(before.profile, after.profile) },
      { headers: noStore },
    );
  } catch (error) {
    return resumeErrorResponse(error);
  }
}
