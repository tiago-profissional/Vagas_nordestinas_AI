import { NextResponse } from "next/server";

import { callAiService } from "../../../lib/ai-service";
import { findJobText, toMatchProfile } from "../../../lib/job-match";
import { explainMatch, readExplanation } from "../../../lib/resume-compare";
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
    // O serviço de IA explica (termos + semelhança de texto); se ele não responder, valem as regras.
    const answer = await callAiService<unknown>(
      "/ai/match/explain",
      { profile: toMatchProfile(profile), job: { id: "vaga", title: job.title.slice(0, 300), description: job.description.slice(0, 30_000) } },
      15_000,
    );
    const explained = answer.ok ? readExplanation(answer.data) : null;
    return NextResponse.json(explained ?? { ...explainMatch(profile, job), engine: "rules" }, { headers: noStore });
  } catch (error) {
    return resumeErrorResponse(error);
  }
}
