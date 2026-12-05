import { NextResponse } from "next/server";

import { readBodyWithLimit, UploadRejectedError } from "../../../../lib/cv-upload-guards";
import { validateConfirmation } from "../../../../lib/resume-profile";
import { confirmResume, getResume, noStore, parseResumeId, requireResumeUser, ResumeError, resumeErrorResponse, resumeLimit, toProfileResponse } from "../../../../lib/resumes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireResumeUser(request);
    const row = await getResume(user.id, parseResumeId((await context.params).id));
    if (row.status !== "completed") throw new ResumeError("O currículo ainda não terminou de ser processado.", 409);
    return NextResponse.json(toProfileResponse(row), { headers: noStore });
  } catch (error) {
    return resumeErrorResponse(error);
  }
}

const MAX_PROFILE_BYTES = 128 * 1024;

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireResumeUser(request);
    const limited = resumeLimit(user.id, "confirm", 30, 10 * 60 * 1000);
    if (limited) return limited;
    const id = parseResumeId((await context.params).id);
    let body: unknown;
    try {
      body = JSON.parse((await readBodyWithLimit(request, MAX_PROFILE_BYTES)).toString("utf8"));
    } catch (error) {
      if (error instanceof UploadRejectedError && error.status === 413) throw new ResumeError("O perfil é grande demais.", 413);
      throw new ResumeError("Corpo JSON inválido.", 400);
    }
    const input = validateConfirmation(body);
    if ("error" in input) throw new ResumeError(input.error, 422);
    await confirmResume(user.id, id, input.profile, input.revision);
    return NextResponse.json(toProfileResponse(await getResume(user.id, id)), { headers: noStore });
  } catch (error) {
    return resumeErrorResponse(error);
  }
}
