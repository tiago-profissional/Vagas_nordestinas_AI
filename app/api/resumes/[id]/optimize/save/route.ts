import { NextResponse } from "next/server";

import { findJobText } from "../../../../../lib/job-match";
import { applySuggestions } from "../../../../../lib/resume-compare";
import { checkRewrite } from "../../../../../lib/resume-guard";
import { applyRewrites, parseRewrites, passages } from "../../../../../lib/resume-optimize";
import { diffProfiles, normalizeProfile } from "../../../../../lib/resume-profile";
import { readJson } from "../../../../../lib/resume-writer";
import { createOptimizedVersion, getConfirmedVersion, noStore, parseResumeId, requireResumeUser, ResumeError, resumeErrorResponse, resumeLimit } from "../../../../../lib/resumes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireResumeUser(request);
    const limited = resumeLimit(user.id, "optimize-save", 20, 10 * 60 * 1000);
    if (limited) return limited;
    const { row, profile } = await getConfirmedVersion(user.id, parseResumeId((await context.params).id));
    const body = await readJson(request, 64 * 1024);

    if (body.confirm !== true) throw new ResumeError("Confirme para salvar.", 422);
    if (body.revision !== row.confirmed_revision) {
      throw new ResumeError("O perfil mudou em outra janela. Gere as sugestões de novo.", 409);
    }
    const rewrites = parseRewrites({ rewrites: body.rewrites ?? [] });
    const rules = body.rules ?? [];
    if (!rewrites || !Array.isArray(rules) || rules.length > 100 || !rules.every((r) => typeof r === "string")) {
      throw new ResumeError("Lista de sugestões inválida.", 422);
    }

    // As travas valem de novo na gravação: o navegador não é de confiança.
    const originals = passages(profile);
    for (const { id, text } of rewrites) {
      const passage = originals.find((p) => p.id === id);
      if (!passage || !text) throw new ResumeError("Sugestão desconhecida.", 422);
      const reasons = checkRewrite(passage.before, text, passage.source);
      if (reasons.length) throw new ResumeError(`${passage.label} não pode ser salvo: ${reasons.join(", ")}.`, 422);
    }

    let next = profile;
    if (rules.length) {
      const job = typeof body.jobId === "string" ? await findJobText(body.jobId) : null;
      if (!job) throw new ResumeError("Vaga não encontrada.", 404);
      next = applySuggestions(next, job, rules as string[]);
    }
    const saved = normalizeProfile(applyRewrites(next, rewrites));
    if (!saved || !diffProfiles(profile, saved).length) throw new ResumeError("Nenhuma mudança para salvar.", 422);

    const id = await createOptimizedVersion(user.id, row, saved);
    return NextResponse.json({ id }, { status: 201, headers: noStore });
  } catch (error) {
    return resumeErrorResponse(error);
  }
}
