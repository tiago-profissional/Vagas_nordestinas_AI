import type { RowDataPacket } from "mysql2/promise";
import { NextResponse } from "next/server";

import {
  ApplicationsError,
  readApplicationInput,
} from "./applications";
import {
  AuthConfigurationError,
  getAuthPool,
  getSessionUser,
} from "./auth";

/**
 * Card #54: reportar vaga. Um report por usuário e vaga (chave única no
 * banco), então ninguém reporta a mesma vaga em loop.
 */

export const REPORT_REASONS = ["scam", "expired", "wrong_info", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
export const REPORT_STATUSES = ["open", "in_review", "resolved"] as const;
export const REPORT_DETAILS_MAX = 1000;
export const MAX_REPORTS_PER_HOUR = 10;

export type JobReportRow = RowDataPacket & {
  id: number;
  job_id: string;
  job_source: string;
  job_title: string;
  company: string;
  reason: string;
  details: string;
  status: string;
  created_at: Date | string;
  updated_at: Date | string;
};

export type JobReportInput = {
  job_id: string;
  job_source: string;
  job_title: string;
  company: string;
  reason: ReportReason;
  details: string;
};

export class JobReportsError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "JobReportsError";
  }
}

export async function requireReportUser(request: Request) {
  const user = await getSessionUser(request);
  if (!user) {
    throw new JobReportsError("Entre na sua conta para reportar uma vaga.", 401);
  }
  return user;
}

/** Texto livre: sem caracteres de controle, espaços normalizados, limite. */
export function cleanReportDetails(value: unknown) {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") {
    throw new JobReportsError("Observação inválida.", 422);
  }
  const text = value
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f​-‏‪-‮⁦-⁩]/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (text.length > REPORT_DETAILS_MAX) {
    throw new JobReportsError(
      `A observação pode ter no máximo ${REPORT_DETAILS_MAX} caracteres.`,
      422,
    );
  }
  return text;
}

export async function readJobReportInput(request: Request): Promise<JobReportInput> {
  // O corpo é lido uma vez e reaproveitado na validação do retrato da vaga.
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new JobReportsError("Corpo JSON inválido.", 400);
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new JobReportsError("Corpo JSON inválido.", 400);
  }
  const record = body as Record<string, unknown>;

  let job;
  try {
    job = await readApplicationInput(
      new Request("http://local/", { method: "POST", body: JSON.stringify(record) }),
    );
  } catch (error) {
    if (error instanceof ApplicationsError) {
      throw new JobReportsError(error.message, error.status);
    }
    throw error;
  }

  const reason = record.reason;
  if (typeof reason !== "string" || !(REPORT_REASONS as readonly string[]).includes(reason)) {
    throw new JobReportsError("Escolha um motivo válido.", 422);
  }
  const details = cleanReportDetails(record.details);
  if (reason === "other" && !details) {
    throw new JobReportsError("Descreva o problema quando o motivo for “Outro”.", 422);
  }

  return {
    job_id: job.job_id,
    job_source: job.job_source,
    job_title: job.job_title,
    company: job.company,
    reason: reason as ReportReason,
    details,
  };
}

export function toPublicJobReport(row: JobReportRow) {
  return {
    id: row.id,
    job_id: row.job_id,
    job_source: row.job_source,
    title: row.job_title,
    company: row.company,
    reason: row.reason,
    details: row.details,
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

const SELECT = `SELECT id, job_id, job_source, job_title, company, reason, details,
  status, created_at, updated_at FROM portal_job_reports`;

export async function findUserReport(userId: number, jobSource: string, jobId: string) {
  const [rows] = await getAuthPool().execute<JobReportRow[]>(
    `${SELECT} WHERE user_id = ? AND job_source = ? AND job_id = ? LIMIT 1`,
    [userId, jobSource, jobId],
  );
  return rows[0] || null;
}

export async function listUserReports(userId: number) {
  const [rows] = await getAuthPool().execute<JobReportRow[]>(
    `${SELECT} WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 200`,
    [userId],
  );
  return rows;
}

export async function countRecentReports(userId: number) {
  const [rows] = await getAuthPool().execute<(RowDataPacket & { total: number })[]>(
    `SELECT COUNT(*) AS total FROM portal_job_reports
     WHERE user_id = ? AND created_at > (NOW() - INTERVAL 1 HOUR)`,
    [userId],
  );
  return Number(rows[0]?.total || 0);
}

/** Cria o report. Se já existir, devolve o existente com created = false. */
export async function createJobReport(userId: number, input: JobReportInput) {
  const existing = await findUserReport(userId, input.job_source, input.job_id);
  if (existing) return { row: existing, created: false };
  try {
    await getAuthPool().execute(
      `INSERT INTO portal_job_reports
         (user_id, job_id, job_source, job_title, company, reason, details)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [userId, input.job_id, input.job_source, input.job_title, input.company,
        input.reason, input.details],
    );
  } catch (error) {
    // Dois envios simultâneos: a chave única segura o segundo.
    if (!(typeof error === "object" && error !== null && "code" in error &&
      error.code === "ER_DUP_ENTRY")) {
      throw error;
    }
  }
  const row = await findUserReport(userId, input.job_source, input.job_id);
  if (!row) throw new Error("job_report_insert_not_found");
  return { row, created: true };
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

export function jobReportsErrorResponse(error: unknown) {
  const headers = { "Cache-Control": "no-store" };
  if (error instanceof JobReportsError) {
    return NextResponse.json({ message: error.message }, { status: error.status, headers });
  }
  if (error instanceof AuthConfigurationError) {
    return NextResponse.json(
      { message: "O serviço de reports não está configurado." },
      { status: 503, headers },
    );
  }
  console.error("Job reports API failed:", safeErrorCode(error));
  return NextResponse.json(
    { message: "Não foi possível concluir a solicitação. Tente novamente." },
    { status: 500, headers },
  );
}
