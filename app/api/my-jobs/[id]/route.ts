import type { ResultSetHeader } from "mysql2/promise";
import { NextResponse } from "next/server";

import { getAuthPool } from "../../../lib/auth";
import {
  accessCondition,
  MyJobsError,
  changeManagedJobStatus,
  findManagedJob,
  getJobAccess,
  myJobsErrorResponse,
  parseManagedJobId,
  readManagedJobInput,
  requireJobManager,
  resolveAcceptsApplications,
  toManagedJob,
} from "../../../lib/my-jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(request: Request, context: RouteContext) {
  try {
    const user = await requireJobManager(request);
    const { id } = await context.params;
    const job = await findManagedJob(parseManagedJobId(id), user.id);
    return NextResponse.json(
      { success: true, job: toManagedJob(job) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return myJobsErrorResponse(error);
  }
}

export async function PUT(request: Request, context: RouteContext) {
  try {
    const user = await requireJobManager(request);
    const { id: rawId } = await context.params;
    const id = parseManagedJobId(rawId);
    const existing = await findManagedJob(id, user.id);
    const input = await readManagedJobInput(request, existing);
    // O vínculo é checado de novo no próprio UPDATE (quem acabou de sair não edita).
    const condition = accessCondition(await getJobAccess(), user.id);
    const accepts = await resolveAcceptsApplications(input.accepts_applications, existing.company_id !== null && existing.company_id !== undefined);
    const [updated] = await getAuthPool().execute<ResultSetHeader>(
      `UPDATE employer_jobs
       SET title = ?, company = ?, city = ?, state = ?, work_mode = ?,
           employment_type = ?, salary_min = ?, salary_max = ?, description = ?,
           url = ?${accepts !== null ? ", accepts_applications = ?" : ""}, updated_at = CURRENT_TIMESTAMP
       WHERE id = ? AND ${condition.sql}`,
      [
        input.title,
        input.company,
        input.city,
        input.state,
        input.work_mode,
        input.employment_type,
        input.salary_min,
        input.salary_max,
        input.description,
        input.url,
        ...(accepts !== null ? [accepts ? 1 : 0] : []),
        id,
        ...condition.params,
      ],
    );
    if (updated.affectedRows < 1) throw new MyJobsError("Vaga não encontrada.", 404);
    const job = await findManagedJob(id, user.id);
    return NextResponse.json(
      { success: true, job: toManagedJob(job) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return myJobsErrorResponse(error);
  }
}

/**
 * "Excluir" arquiva a vaga: ela some da busca, mas quem a salvou ou se candidatou
 * continua vendo no histórico (como "Vaga encerrada"). Quem exclui a conta continua
 * apagando tudo de verdade (as vagas saem pela chave estrangeira).
 */
export async function DELETE(request: Request, context: RouteContext) {
  try {
    const user = await requireJobManager(request);
    const { id: rawId } = await context.params;
    const id = parseManagedJobId(rawId);
    const { job } = await changeManagedJobStatus(user, id, "archive", {
      tolerateNoop: true,
    });
    return NextResponse.json(
      { success: true, message: "Vaga arquivada com sucesso.", job: toManagedJob(job) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return myJobsErrorResponse(error);
  }
}
