import type { ResultSetHeader } from "mysql2/promise";
import { NextResponse } from "next/server";

import { getAuthPool } from "../../lib/auth";
import {
  COMPANY_ID_OF_USER,
  ManagedJobRow,
  accessCondition,
  findManagedJob,
  getJobAccess,
  managedJobSelect,
  myJobsErrorResponse,
  readManagedJobInput,
  requireJobManager,
  resolveAcceptsApplications,
  toManagedJob,
} from "../../lib/my-jobs";
import { findMembership } from "../../lib/company";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const user = await requireJobManager(request);
    // As vagas da minha empresa (se eu for membro) e as minhas avulsas.
    const access = await getJobAccess();
    const condition = accessCondition(access, user.id);
    const [rows] = await getAuthPool().execute<ManagedJobRow[]>(
      `SELECT ${managedJobSelect(access)}
       FROM employer_jobs
       WHERE ${condition.sql}
       ORDER BY employer_jobs.created_at DESC, employer_jobs.id DESC`,
      condition.params,
    );
    return NextResponse.json(
      { success: true, jobs: rows.map(toManagedJob) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return myJobsErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireJobManager(request);
    const input = await readManagedJobInput(request);
    const pool = getAuthPool();
    // Vaga nova de quem é membro de uma empresa entra na empresa; sem empresa, fica avulsa.
    const access = await getJobAccess();
    const accepts = await resolveAcceptsApplications(
      input.accepts_applications,
      access.companies && Boolean(await findMembership(user.id)),
    );
    const [result] = await pool.execute<ResultSetHeader>(
      `INSERT INTO employer_jobs
         (user_id, title, company, city, state, work_mode, employment_type,
          salary_min, salary_max, description, url${access.companies ? ", company_id" : ""}${accepts !== null ? ", accepts_applications" : ""})
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?${access.companies ? `, ${COMPANY_ID_OF_USER}` : ""}${accepts !== null ? ", ?" : ""})`,
      [
        user.id,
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
        ...(access.companies ? [user.id] : []),
        ...(accepts !== null ? [accepts ? 1 : 0] : []),
      ],
    );
    const job = await findManagedJob(result.insertId, user.id).catch(() => null);
    if (!job) {
      return NextResponse.json(
        { message: "Não foi possível carregar a vaga criada." },
        { status: 500 },
      );
    }
    return NextResponse.json(
      { success: true, job: toManagedJob(job) },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return myJobsErrorResponse(error);
  }
}
