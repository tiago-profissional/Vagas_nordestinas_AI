import { after, NextResponse } from "next/server";

import { MAX_CV_BODY_SIZE, readBodyWithLimit } from "../../lib/cv-upload-guards";
import { checkResumeFile } from "../../lib/resume-files";
import { createResume, deleteAllResumes, getResume, listResumes, noStore, optimizedVersions, processResume, requireConfirmation, requireResumeUser, ResumeError, resumeErrorResponse, resumeLimit, toPublicResume } from "../../lib/resumes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DAY_MS = 24 * 60 * 60 * 1000;
const DAILY_LIMIT = Number(process.env.CV_UPLOADS_PER_USER_PER_DAY) || 10;

export async function GET(request: Request) {
  try {
    const user = await requireResumeUser(request);
    const rows = await listResumes(user.id);
    const optimized = await optimizedVersions(user.id);
    return NextResponse.json(
      { resumes: rows.map((row) => ({ ...toPublicResume(row), optimized: optimized.has(row.version) })) },
      { headers: noStore },
    );
  } catch (error) {
    return resumeErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireResumeUser(request);
    const limited = resumeLimit(user.id, "upload", DAILY_LIMIT, DAY_MS);
    if (limited) return limited;
    const body = await readBodyWithLimit(request, MAX_CV_BODY_SIZE);
    let file: FormDataEntryValue | null;
    try {
      const form = await new Response(new Uint8Array(body), { headers: { "content-type": request.headers.get("content-type") ?? "" } }).formData();
      file = form.get("file");
    } catch {
      throw new ResumeError("Envio inválido. Use o campo file.", 400);
    }
    if (!(file instanceof File)) throw new ResumeError("Nenhum arquivo enviado.", 400);
    const bytes = Buffer.from(await file.arrayBuffer());
    const kind = checkResumeFile(file.name, bytes);
    const id = await createResume(user.id, file.name, bytes, kind);
    const row = await getResume(user.id, id);
    after(() => processResume(id));
    return NextResponse.json({ resume: toPublicResume(row) }, { status: 202, headers: noStore });
  } catch (error) {
    return resumeErrorResponse(error);
  }
}

/** Excluir tudo: pede a palavra EXCLUIR para não acontecer sem querer. */
export async function DELETE(request: Request) {
  try {
    const user = await requireResumeUser(request);
    const limited = resumeLimit(user.id, "delete", 30, 60 * 60 * 1000);
    if (limited) return limited;
    await requireConfirmation(request);
    return NextResponse.json({ deleted: await deleteAllResumes(user.id) }, { headers: noStore });
  } catch (error) {
    return resumeErrorResponse(error);
  }
}
