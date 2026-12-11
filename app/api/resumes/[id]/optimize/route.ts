import { NextResponse } from "next/server";

import { callAiService } from "../../../../lib/ai-service";
import { findJobText } from "../../../../lib/job-match";
import { compareWithJob } from "../../../../lib/resume-compare";
import { buildOptimizeRequest, OPTIMIZE_DISCLAIMER, readOptimizeReview, sendablePassages } from "../../../../lib/resume-optimize";
import { scoreResume } from "../../../../lib/resume-score";
import { AI_NOTICES, aiBlockReason, readJson } from "../../../../lib/resume-writer";
import { getConfirmedVersion, noStore, parseResumeId, requireResumeUser, ResumeError, resumeErrorResponse, resumeLimit } from "../../../../lib/resumes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Só sugere. Nada é gravado aqui.
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireResumeUser(request);
    const limited = resumeLimit(user.id, "optimize", 30, 10 * 60 * 1000);
    if (limited) return limited;
    const { row, profile } = await getConfirmedVersion(user.id, parseResumeId((await context.params).id));
    const body = await readJson(request, 4 * 1024);

    let job = null;
    if (body.jobId !== undefined && body.jobId !== null && body.jobId !== "") {
      job = typeof body.jobId === "string" ? await findJobText(body.jobId) : null;
      if (!job) throw new ResumeError("Vaga não encontrada.", 404);
    }

    const list = sendablePassages(profile);
    let review: NonNullable<ReturnType<typeof readOptimizeReview>> = { suggestions: [], discarded: [] };
    let notice = "";
    let mode: "ai" | "rules" = "rules";
    if (!list.length) {
      notice = "Não há resumo, experiências ou projetos para reescrever.";
    } else {
      const blocked = await aiBlockReason(user.id, "optimize");
      const answer = blocked ? null : await callAiService<unknown>("/ai/resume/optimize", buildOptimizeRequest(list, job, profile.name), 35_000);
      const reviewed = answer?.ok ? readOptimizeReview(answer.data, list) : null;
      if (reviewed) {
        mode = "ai";
        review = reviewed;
      } else {
        notice = AI_NOTICES[blocked ?? "failed"];
      }
    }

    return NextResponse.json(
      {
        mode,
        notice,
        revision: row.confirmed_revision,
        ...review,
        // Regras que já existiam (#79 e #80): valem com ou sem IA.
        gaps: scoreResume(profile).gaps,
        rules: job ? compareWithJob(profile, job).suggestions : [],
        job: job ? { title: job.title, company: job.company } : null,
        disclaimer: OPTIMIZE_DISCLAIMER,
      },
      { headers: noStore },
    );
  } catch (error) {
    return resumeErrorResponse(error);
  }
}
