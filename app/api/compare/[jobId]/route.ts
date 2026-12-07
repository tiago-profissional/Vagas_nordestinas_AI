import { NextResponse } from "next/server";

import { findJobText } from "../../../lib/job-match";
import { explainMatch } from "../../../lib/resume-compare";
import { getConfirmedProfile, noStore, requireResumeUser, ResumeError, resumeErrorResponse, resumeLimit } from "../../../lib/resumes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ jobId: string }> }) {
  try {
    const user = await requireResumeUser(request);
    const limited = resumeLimit(user.id, "match-explain", 60, 10 * 60 * 1000);
    if (limited) return limited;
    const profile = await getConfirmedProfile(user.id);
    if (!profile) throw new ResumeError("Confirme seu currículo antes de comparar.", 409);
    const job = await findJobText((await context.params).jobId);
    if (!job) throw new ResumeError("Vaga não encontrada.", 404);
    return NextResponse.json(explainMatch(profile, job), { headers: noStore });
  } catch (error) {
    return resumeErrorResponse(error);
  }
}
