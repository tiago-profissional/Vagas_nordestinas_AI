import { NextResponse } from "next/server";

import { assembleLetter, buildLetterPrompt, checkLetter, isLanguage, LETTER_DISCLAIMER, LETTER_SYSTEM, parseLetter, templateLetter } from "../../../../../lib/cover-letter";
import { findJobText } from "../../../../../lib/job-match";
import { NAME_MARKER } from "../../../../../lib/resume-guard";
import { AI_NOTICES, aiBlockReason, generateJson, readJson } from "../../../../../lib/resume-writer";
import { getConfirmedVersion, noStore, parseResumeId, requireResumeUser, ResumeError, resumeErrorResponse, resumeLimit } from "../../../../../lib/resumes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Gera o rascunho e não guarda nada.
export async function POST(request: Request, context: { params: Promise<{ id: string; jobId: string }> }) {
  try {
    const user = await requireResumeUser(request);
    const limited = resumeLimit(user.id, "letter", 30, 10 * 60 * 1000);
    if (limited) return limited;
    const params = await context.params;
    const { profile } = await getConfirmedVersion(user.id, parseResumeId(params.id));
    const language = (await readJson(request, 4 * 1024)).language ?? "pt";
    if (!isLanguage(language)) throw new ResumeError("Idioma inválido.", 422);
    const job = await findJobText(params.jobId);
    if (!job) throw new ResumeError("Vaga não encontrada.", 404);

    const blocked = await aiBlockReason(user.id, "letter");
    const written = blocked ? null : await generateJson(LETTER_SYSTEM, buildLetterPrompt(profile, job, language), parseLetter);
    const checked = written ? checkLetter(written, profile, job) : null;
    const useAi = Boolean(checked?.paragraphs.length);
    const notice = useAi
      ? ""
      : checked
        ? "O texto da IA não passou na conferência. Mostrando o modelo montado com seus dados."
        : AI_NOTICES[blocked ?? "failed"];
    const name = profile.name.trim() || "(seu nome)";

    return NextResponse.json(
      {
        mode: useAi ? "ai" : "template",
        notice,
        letter: assembleLetter(useAi ? checked!.paragraphs : templateLetter(profile, job, language), profile.name, language),
        removed: (checked?.removed ?? []).map((r) => ({ ...r, sentence: r.sentence.split(NAME_MARKER).join(name) })),
        job: { title: job.title, company: job.company },
        disclaimer: LETTER_DISCLAIMER,
      },
      { headers: noStore },
    );
  } catch (error) {
    return resumeErrorResponse(error);
  }
}
