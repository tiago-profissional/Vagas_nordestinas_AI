import { NextResponse } from "next/server";

import { findJobText } from "../../../../lib/job-match";
import { compareWithJob } from "../../../../lib/resume-compare";
import { buildOptimizePrompt, OPTIMIZE_DISCLAIMER, OPTIMIZE_SYSTEM, parseRewrites, reviewRewrites, sendablePassages } from "../../../../lib/resume-optimize";
import { scoreResume } from "../../../../lib/resume-score";
import { AI_NOTICES, aiBlockReason, generateJson, readJson } from "../../../../lib/resume-writer";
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
    let review: ReturnType<typeof reviewRewrites> = { suggestions: [], discarded: [] };
    let notice = "";
    let mode: "ai" | "rules" = "rules";
    if (!list.length) {
      notice = "Não há resumo, experiências ou projetos para reescrever.";
    } else {
      const blocked = await aiBlockReason(user.id, "optimize");
      const rewrites = blocked ? null : await generateJson(OPTIMIZE_SYSTEM, buildOptimizePrompt(list, job, profile.name), parseRewrites);
      if (rewrites) {
        mode = "ai";
        review = reviewRewrites(list, rewrites);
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
