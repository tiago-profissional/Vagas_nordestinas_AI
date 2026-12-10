import type { PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { NextResponse } from "next/server";

import type { ApplicationStatus } from "./application-status";
import {
  AuthConfigurationError,
  getAuthPool,
  getSessionUser,
} from "./auth";

export type ApplicationRow = RowDataPacket & {
  id: number;
  user_id: number;
  job_id: string;
  job_source: string;
  job_title: string;
  company: string;
  location: string;
  apply_url: string | null;
  status: ApplicationStatus;
  personal_note: string;
  created_at: Date | string;
  updated_at: Date | string;
};

export type ApplicationInput = {
  job_id: string;
  job_source: string;
  job_title: string;
  company: string;
  location: string;
  apply_url: string | null;
};

export class ApplicationsError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApplicationsError";
  }
}

export async function requireApplicationUser(request: Request) {
  const user = await getSessionUser(request);
  if (!user) {
    throw new ApplicationsError("Entre na sua conta para acompanhar candidaturas.", 401);
  }
  return user;
}

export function parseApplicationId(value: string) {
  if (!/^\d+$/.test(value)) {
    throw new ApplicationsError("Candidatura não encontrada.", 404);
  }
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1 || id > 4_294_967_295) {
    throw new ApplicationsError("Candidatura não encontrada.", 404);
  }
  return id;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readText(
  value: unknown,
  field: string,
  maxLength: number,
  required = false,
) {
  if (typeof value !== "string") {
    throw new ApplicationsError(`O campo ${field} é inválido.`, 422);
  }
  const text = value.trim();
  if (text.length > maxLength || (required && !text)) {
    throw new ApplicationsError(`O campo ${field} é inválido.`, 422);
  }
  return text;
}

export async function readApplicationInput(request: Request): Promise<ApplicationInput> {
  let value: unknown;
  try {
    value = await request.json();
  } catch {
    throw new ApplicationsError("Corpo JSON inválido.", 400);
  }
  if (!isRecord(value)) {
    throw new ApplicationsError("Corpo JSON inválido.", 400);
  }

  const jobId =
    typeof value.job_id === "string" || typeof value.job_id === "number"
      ? String(value.job_id).trim()
      : "";
  if (
    !jobId ||
    jobId.length > 64 ||
    /[\u0000-\u001f\u007f]/.test(jobId)
  ) {
    throw new ApplicationsError("Identificador de vaga inválido.", 422);
  }

  const allowedSources = new Set([
    "employer",
    "recruiter",
    "github",
    "mysql",
    "scraper",
    "external",
    "other",
  ]);
  const jobSource = readText(value.job_source, "origem da vaga", 32, true)
    .toLowerCase();
  if (!allowedSources.has(jobSource)) {
    throw new ApplicationsError("Origem de vaga inválida.", 422);
  }

  let applyUrl: string | null = null;
  if (value.apply_url !== null && value.apply_url !== undefined && value.apply_url !== "") {
    const candidate = readText(value.apply_url, "link de candidatura", 2000);
    try {
      const url = new URL(candidate);
      if (
        !["http:", "https:"].includes(url.protocol) ||
        url.username ||
        url.password
      ) {
        throw new Error();
      }
    } catch {
      throw new ApplicationsError("Link de candidatura inválido.", 422);
    }
    applyUrl = candidate;
  }

  return {
    job_id: jobId,
    job_source: jobSource,
    job_title: readText(value.job_title, "título da vaga", 500, true),
    company: readText(value.company, "empresa", 255),
    location: readText(value.location, "localização", 255),
    apply_url: applyUrl,
  };
}

export const APPLICATION_COLUMNS = `id, user_id, job_id, job_source, job_title,
  company, location, apply_url, status, personal_note, created_at, updated_at`;

export async function findApplication(id: number, userId: number) {
  const [rows] = await getAuthPool().execute<ApplicationRow[]>(
    `SELECT ${APPLICATION_COLUMNS}
     FROM portal_job_applications
     WHERE id = ? AND user_id = ?
     LIMIT 1`,
    [id, userId],
  );
  return rows[0] || null;
}

export function toPublicApplication(row: ApplicationRow, jobClosed = false) {
  return {
    id: row.id,
    job_id: row.job_id,
    job_source: row.job_source,
    title: row.job_title,
    company: row.company,
    location: row.location,
    apply_url: row.apply_url,
    status: row.status,
    personal_note: row.personal_note ?? "",
    job_closed: jobClosed,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export async function saveApplication(
  userId: number,
  input: ApplicationInput,
) {
  const pool = getAuthPool();
  const [result] = await pool.execute<ResultSetHeader>(
    `INSERT INTO portal_job_applications
       (user_id, job_id, job_source, job_title, company, location, apply_url)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       id = LAST_INSERT_ID(id),
       job_title = VALUES(job_title),
       company = VALUES(company),
       location = VALUES(location),
       apply_url = VALUES(apply_url),
       updated_at = CURRENT_TIMESTAMP`,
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
  // O evento inicial só é gravado se a candidatura ainda não tiver eventos.
  // Não dá para usar affectedRows: o mysql2 liga CLIENT_FOUND_ROWS, e um
  // ON DUPLICATE KEY UPDATE sem mudança (mesmo segundo, mesmos dados) também
  // devolve 1, o que duplicava o evento num clique duplo.
  await pool.execute(
    `INSERT INTO portal_job_application_events
       (application_id, user_id, from_status, to_status, note)
     SELECT ?, ?, NULL, 'in_progress', 'Candidatura registrada'
     FROM DUAL
     WHERE NOT EXISTS (
       SELECT 1 FROM portal_job_application_events WHERE application_id = ?
     )`,
    [result.insertId, userId, result.insertId],
  );
  const application = await findApplication(result.insertId, userId);
  if (!application) {
    throw new Error("application_insert_not_found");
  }
  return application;
}

type Executor = Pick<PoolConnection, "execute">;

/** Linha do tempo: cada mudança de estado fica registrada com data. */
export async function recordApplicationEvent(
  executor: Executor,
  event: {
    applicationId: number;
    userId: number;
    fromStatus: ApplicationStatus | null;
    toStatus: ApplicationStatus;
    note?: string;
  },
) {
  await executor.execute(
    `INSERT INTO portal_job_application_events
       (application_id, user_id, from_status, to_status, note)
     VALUES (?, ?, ?, ?, ?)`,
    [event.applicationId, event.userId, event.fromStatus, event.toStatus, event.note ?? ""],
  );
}

export type ApplicationEventRow = RowDataPacket & {
  id: number;
  from_status: string | null;
  to_status: string;
  note: string;
  created_at: Date | string;
};

/** Eventos da candidatura, só se ela for do usuário (JOIN com user_id). */
export async function listApplicationEvents(applicationId: number, userId: number) {
  const [rows] = await getAuthPool().execute<ApplicationEventRow[]>(
    `SELECT e.id, e.from_status, e.to_status, e.note, e.created_at
     FROM portal_job_application_events e
     JOIN portal_job_applications a ON a.id = e.application_id
     WHERE e.application_id = ? AND a.user_id = ?
     ORDER BY e.created_at ASC, e.id ASC
     LIMIT 200`,
    [applicationId, userId],
  );
  return rows;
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

export function applicationsErrorResponse(error: unknown) {
  const headers = { "Cache-Control": "no-store" };
  if (error instanceof ApplicationsError) {
    return NextResponse.json(
      { message: error.message },
      { status: error.status, headers },
    );
  }
  if (error instanceof AuthConfigurationError) {
    return NextResponse.json(
      { message: "O serviço de candidaturas não está configurado." },
      { status: 503, headers },
    );
  }
  console.error("Applications API failed:", safeErrorCode(error));
  return NextResponse.json(
    { message: "Não foi possível concluir a solicitação. Tente novamente." },
    { status: 500, headers },
  );
}
