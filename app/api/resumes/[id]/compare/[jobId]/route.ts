import { NextResponse } from "next/server";

import { getAuthPool } from "../../../../../lib/auth";
import { readBodyWithLimit } from "../../../../../lib/cv-upload-guards";
import { applySuggestions, compareWithJob } from "../../../../../lib/resume-compare";
import { diffProfiles } from "../../../../../lib/resume-profile";
import { findPublicJob, publicJobId } from "../../../../../lib/public-jobs";
import { getEffectiveProfile, noStore, parseResumeId, requireResumeUser, ResumeError, resumeErrorResponse, resumeLimit } from "../../../../../lib/resumes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string; jobId: string }> };

// Só lê e calcula. Salvar passa pela confirmação (PATCH .../profile).
export async function POST(request: Request, context: Context) {
  try {
    const user = await requireResumeUser(request);
    const limited = resumeLimit(user.id, "compare", 60, 10 * 60 * 1000);
    if (limited) return limited;
    const params = await context.params;
    const { row, profile } = await getEffectiveProfile(user.id, parseResumeId(params.id));

    let accept: string[] = [];
    if (request.body) {
      const text = (await readBodyWithLimit(request, 8 * 1024)).toString("utf8").trim();
      if (text) {
        let body: { accept?: unknown };
        try {
          body = JSON.parse(text) ?? {};
        } catch {
          throw new ResumeError("Corpo JSON inválido.", 400);
        }
        if (body.accept !== undefined) {
          if (!Array.isArray(body.accept) || body.accept.length > 100 || !body.accept.every((a) => typeof a === "string")) {
            throw new ResumeError("Lista de sugestões inválida.", 422);
          }
          accept = body.accept as string[];
        }
      }
    }

    const found = await findPublicJob(getAuthPool(), params.jobId);
    if (!found) throw new ResumeError("Vaga não encontrada.", 404);
    const job = { title: found.title ?? "", description: found.description ?? "" };
    const preview = applySuggestions(profile, job, accept);

    return NextResponse.json(
      {
        job: { id: publicJobId(found.origin, found.id), title: job.title, company: found.company ?? "" },
        revision: row.confirmed_revision,
        ...compareWithJob(profile, job),
        preview: { profile: preview, changes: diffProfiles(profile, preview) },
      },
      { headers: noStore },
    );
  } catch (error) {
    return resumeErrorResponse(error);
  }
}
