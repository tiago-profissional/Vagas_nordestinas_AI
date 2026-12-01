import type { ResultSetHeader } from "mysql2/promise";
import { NextResponse } from "next/server";

import { getAuthPool } from "../../lib/auth";
import {
  ManagedJobRow,
  myJobsErrorResponse,
  readManagedJobInput,
  requireJobManager,
  toManagedJob,
} from "../../lib/my-jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const JOB_SELECT = `id, title, company, city, state, work_mode, employment_type,
                    salary_min, salary_max, description, url, status, created_at,
                    updated_at`;

export async function GET(request: Request) {
  try {
    const user = await requireJobManager(request);
    const [rows] = await getAuthPool().execute<ManagedJobRow[]>(
      `SELECT ${JOB_SELECT}
       FROM employer_jobs
       WHERE user_id = ?
       ORDER BY created_at DESC, id DESC`,
      [user.id],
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
    const [result] = await pool.execute<ResultSetHeader>(
      `INSERT INTO employer_jobs
         (user_id, title, company, city, state, work_mode, employment_type,
          salary_min, salary_max, description, url)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
      ],
    );
    const [rows] = await pool.execute<ManagedJobRow[]>(
      `SELECT ${JOB_SELECT}
       FROM employer_jobs
       WHERE id = ? AND user_id = ?
       LIMIT 1`,
      [result.insertId, user.id],
    );
    if (!rows[0]) {
      return NextResponse.json(
        { message: "Não foi possível carregar a vaga criada." },
        { status: 500 },
      );
    }
    return NextResponse.json(
      { success: true, job: toManagedJob(rows[0]) },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return myJobsErrorResponse(error);
  }
}
