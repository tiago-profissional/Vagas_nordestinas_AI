import type { ResultSetHeader } from "mysql2/promise";
import { NextResponse } from "next/server";

import { getAuthPool } from "../../../lib/auth";
import {
  ManagedJobRow,
  changeManagedJobStatus,
  myJobsErrorResponse,
  parseManagedJobId,
  readManagedJobInput,
  requireJobManager,
  toManagedJob,
  MyJobsError,
} from "../../../lib/my-jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ id: string }>;
};

const JOB_SELECT = `id, title, company, city, state, work_mode, employment_type,
                    salary_min, salary_max, description, url, status, created_at,
                    updated_at`;

async function findOwnedJob(id: number, userId: number) {
  const [rows] = await getAuthPool().execute<ManagedJobRow[]>(
    `SELECT ${JOB_SELECT}
     FROM employer_jobs
     WHERE id = ? AND user_id = ?
     LIMIT 1`,
    [id, userId],
  );
  if (!rows[0]) throw new MyJobsError("Vaga não encontrada.", 404);
  return rows[0];
}

export async function GET(request: Request, context: RouteContext) {
  try {
    const user = await requireJobManager(request);
    const { id } = await context.params;
    const job = await findOwnedJob(parseManagedJobId(id), user.id);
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
    const existing = await findOwnedJob(id, user.id);
    const input = await readManagedJobInput(request, existing);
    await getAuthPool().execute<ResultSetHeader>(
      `UPDATE employer_jobs
       SET title = ?, company = ?, city = ?, state = ?, work_mode = ?,
           employment_type = ?, salary_min = ?, salary_max = ?, description = ?,
           url = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ? AND user_id = ?`,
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
        id,
        user.id,
      ],
    );
    const job = await findOwnedJob(id, user.id);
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
