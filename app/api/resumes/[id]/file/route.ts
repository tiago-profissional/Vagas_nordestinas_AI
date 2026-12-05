import { NextResponse } from "next/server";

import { readResumeFile } from "../../../../lib/resume-files";
import { getResume, noStore, parseResumeId, requireResumeUser, ResumeError, resumeErrorResponse } from "../../../../lib/resumes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TYPES = { pdf: "application/pdf", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };

// Único caminho até o arquivo: só o dono, sempre como download.
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireResumeUser(request);
    const row = await getResume(user.id, parseResumeId((await context.params).id));
    const bytes = await readResumeFile(row.stored_name);
    if (!bytes) throw new ResumeError("Arquivo não encontrado.", 404);
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        ...noStore,
        "Content-Type": TYPES[row.file_kind],
        "Content-Disposition": `attachment; filename="curriculo-v${row.version}.${row.file_kind}"; filename*=UTF-8''${encodeURIComponent(row.original_name)}`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return resumeErrorResponse(error);
  }
}
