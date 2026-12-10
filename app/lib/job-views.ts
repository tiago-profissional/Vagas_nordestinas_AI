import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { NextResponse } from "next/server";

import {
  ApplicationsError,
  readApplicationInput,
  type ApplicationInput,
} from "./applications";
import {
  AuthConfigurationError,
  getAuthPool,
  getSessionUser,
} from "./auth";

/** Quantas vagas a tela mostra e quantas o banco guarda por usuário. */
export const HISTORY_PAGE_LIMIT = 50;
export const HISTORY_MAX_STORED = 200;

export type JobViewRow = RowDataPacket & {
  id: number;
  job_id: string;
  job_source: string;
  job_title: string;
  company: string;
  location: string;
  apply_url: string | null;
  view_count: number;
  first_viewed_at: Date | string;
  last_viewed_at: Date | string;
};

export class JobViewsError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "JobViewsError";
  }
}

export async function requireHistoryUser(request: Request) {
  const user = await getSessionUser(request);
  if (!user) {
    throw new JobViewsError("Entre na sua conta para ver seu histórico.", 401);
  }
  return user;
}

/** Mesma validação do retrato de vaga usado nas candidaturas. */
export async function readJobViewInput(request: Request): Promise<ApplicationInput> {
  try {
    return await readApplicationInput(request);
  } catch (error) {
    if (error instanceof ApplicationsError) {
      throw new JobViewsError(error.message, error.status);
    }
    throw error;
  }
}

export function toPublicJobView(row: JobViewRow, jobClosed = false) {
  return {
    id: row.id,
    job_id: row.job_id,
    job_source: row.job_source,
    title: row.job_title,
    company: row.company,
    location: row.location,
    apply_url: row.apply_url,
    job_closed: jobClosed,
    view_count: row.view_count,
    first_viewed_at: row.first_viewed_at,
    last_viewed_at: row.last_viewed_at,
  };
}

export async function listJobViews(userId: number) {
  const [rows] = await getAuthPool().execute<JobViewRow[]>(
    `SELECT id, job_id, job_source, job_title, company, location, apply_url,
            view_count, first_viewed_at, last_viewed_at
     FROM portal_job_views
     WHERE user_id = ?
     ORDER BY last_viewed_at DESC, id DESC
     LIMIT ${HISTORY_PAGE_LIMIT}`,
    [userId],
  );
  return rows;
}

/**
 * Registra a visita: uma linha por vaga, revisitar só atualiza a data e o
 * contador (sem duplicar). Depois apaga o que passou do limite guardado.
 */
export async function recordJobView(userId: number, input: ApplicationInput) {
  const pool = getAuthPool();
  await pool.execute<ResultSetHeader>(
    `INSERT INTO portal_job_views
       (user_id, job_id, job_source, job_title, company, location, apply_url)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       job_title = VALUES(job_title),
       company = VALUES(company),
       location = VALUES(location),
       apply_url = VALUES(apply_url),
       view_count = view_count + 1,
       last_viewed_at = CURRENT_TIMESTAMP`,
    [
      userId,
      input.job_id,
      input.job_source,
      input.job_title,
      input.company,
      input.location,
      input.apply_url,
    ],
  );

  // Mantém só as HISTORY_MAX_STORED mais recentes. A subconsulta extra é
  // necessária porque o MySQL não aceita LIMIT direto dentro de IN.
  await pool.execute<ResultSetHeader>(
    `DELETE FROM portal_job_views
     WHERE user_id = ?
       AND id NOT IN (
         SELECT id FROM (
           SELECT id FROM portal_job_views
           WHERE user_id = ?
           ORDER BY last_viewed_at DESC, id DESC
           LIMIT ${HISTORY_MAX_STORED}
         ) AS keep_rows
       )`,
    [userId, userId],
  );
}

export async function clearJobViews(userId: number) {
  const [result] = await getAuthPool().execute<ResultSetHeader>(
    "DELETE FROM portal_job_views WHERE user_id = ?",
    [userId],
  );
  return result.affectedRows;
}

function safeErrorCode(error: unknown) {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string" &&
    /^[A-Z0-9_]+$/.test(error.code)
  ) {
    return error.code;
  }
  return "UNKNOWN";
}

export function jobViewsErrorResponse(error: unknown) {
  const headers = { "Cache-Control": "no-store" };
  if (error instanceof JobViewsError) {
    return NextResponse.json(
      { message: error.message },
      { status: error.status, headers },
    );
  }
  if (error instanceof AuthConfigurationError) {
    return NextResponse.json(
      { message: "O serviço de histórico não está configurado." },
      { status: 503, headers },
    );
  }
  console.error("Job views API failed:", safeErrorCode(error));
  return NextResponse.json(
    { message: "Não foi possível concluir a solicitação. Tente novamente." },
    { status: 500, headers },
  );
}
