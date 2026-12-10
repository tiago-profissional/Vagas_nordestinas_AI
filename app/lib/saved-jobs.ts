import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { NextResponse } from "next/server";

import {
  ApplicationsError,
  parseApplicationId,
  readApplicationInput,
  type ApplicationInput,
} from "./applications";
import {
  AuthConfigurationError,
  getAuthPool,
  getSessionUser,
} from "./auth";

/** Limite por usuário, para a tabela não crescer sem controle. */
export const MAX_SAVED_JOBS_PER_USER = 500;

export type SavedJobRow = RowDataPacket & {
  id: number;
  user_id: number;
  job_id: string;
  job_source: string;
  job_title: string;
  company: string;
  location: string;
  apply_url: string | null;
  created_at: Date | string;
};

export class SavedJobsError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "SavedJobsError";
  }
}

const SELECT_COLUMNS = `id, user_id, job_id, job_source, job_title, company,
  location, apply_url, created_at`;

export async function requireSavedJobsUser(request: Request) {
  const user = await getSessionUser(request);
  if (!user) {
    throw new SavedJobsError("Entre na sua conta para salvar vagas.", 401);
  }
  return user;
}

export function parseSavedJobId(value: string) {
  try {
    return parseApplicationId(value);
  } catch {
    throw new SavedJobsError("Vaga salva não encontrada.", 404);
  }
}

/** Mesma validação do retrato de vaga usado nas candidaturas. */
export async function readSavedJobInput(request: Request): Promise<ApplicationInput> {
  try {
    return await readApplicationInput(request);
  } catch (error) {
    if (error instanceof ApplicationsError) {
      throw new SavedJobsError(error.message, error.status);
    }
    throw error;
  }
}

export function toPublicSavedJob(row: SavedJobRow, jobClosed = false) {
  return {
    id: row.id,
    job_id: row.job_id,
    job_source: row.job_source,
    title: row.job_title,
    company: row.company,
    location: row.location,
    apply_url: row.apply_url,
    job_closed: jobClosed,
    created_at: row.created_at,
  };
}

export async function listSavedJobs(userId: number) {
  const [rows] = await getAuthPool().execute<SavedJobRow[]>(
    `SELECT ${SELECT_COLUMNS}
     FROM portal_saved_jobs
     WHERE user_id = ?
     ORDER BY created_at DESC, id DESC
     LIMIT ${MAX_SAVED_JOBS_PER_USER}`,
    [userId],
  );
  return rows;
}

async function findSavedJob(id: number, userId: number) {
  const [rows] = await getAuthPool().execute<SavedJobRow[]>(
    `SELECT ${SELECT_COLUMNS}
     FROM portal_saved_jobs
     WHERE id = ? AND user_id = ?
     LIMIT 1`,
    [id, userId],
  );
  return rows[0] || null;
}

export async function saveJob(userId: number, input: ApplicationInput) {
  const pool = getAuthPool();

  const [existing] = await pool.execute<SavedJobRow[]>(
    `SELECT ${SELECT_COLUMNS}
     FROM portal_saved_jobs
     WHERE user_id = ? AND job_source = ? AND job_id = ?
     LIMIT 1`,
    [userId, input.job_source, input.job_id],
  );
  if (existing[0]) return { row: existing[0], created: false };

  const [countRows] = await pool.execute<(RowDataPacket & { total: number })[]>(
    "SELECT COUNT(*) AS total FROM portal_saved_jobs WHERE user_id = ?",
    [userId],
  );
  if (Number(countRows[0]?.total || 0) >= MAX_SAVED_JOBS_PER_USER) {
    throw new SavedJobsError(
      `Você atingiu o limite de ${MAX_SAVED_JOBS_PER_USER} vagas salvas. Remova algumas para salvar novas.`,
      409,
    );
  }

  // ON DUPLICATE KEY cobre dois cliques simultâneos na mesma vaga.
  const [result] = await pool.execute<ResultSetHeader>(
    `INSERT INTO portal_saved_jobs
       (user_id, job_id, job_source, job_title, company, location, apply_url)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)`,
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
  const row = await findSavedJob(result.insertId, userId);
  if (!row) throw new Error("saved_job_insert_not_found");
  return { row, created: result.affectedRows === 1 };
}

export async function deleteSavedJob(id: number, userId: number) {
  const [result] = await getAuthPool().execute<ResultSetHeader>(
    "DELETE FROM portal_saved_jobs WHERE id = ? AND user_id = ?",
    [id, userId],
  );
  if (result.affectedRows !== 1) {
    throw new SavedJobsError("Vaga salva não encontrada.", 404);
  }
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

export function savedJobsErrorResponse(error: unknown) {
  const headers = { "Cache-Control": "no-store" };
  if (error instanceof SavedJobsError) {
    return NextResponse.json(
      { message: error.message },
      { status: error.status, headers },
    );
  }
  if (error instanceof AuthConfigurationError) {
    return NextResponse.json(
      { message: "O serviço de vagas salvas não está configurado." },
      { status: 503, headers },
    );
  }
  console.error("Saved jobs API failed:", safeErrorCode(error));
  return NextResponse.json(
    { message: "Não foi possível concluir a solicitação. Tente novamente." },
    { status: 500, headers },
  );
}
