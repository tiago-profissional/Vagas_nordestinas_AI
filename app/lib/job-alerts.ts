import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { NextResponse } from "next/server";

import { AuthConfigurationError, getAuthPool, getSessionUser } from "./auth";
import { hasConsent } from "./consents";
import { MAX_ALERTS_PER_USER, validateAlertInput, type AlertInput } from "./job-alert-rules";

/** Card #57: alertas de vagas do usuário (sempre filtrados pelo dono). */

export class JobAlertsError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "JobAlertsError";
  }
}

export type JobAlertRow = RowDataPacket & AlertInput & {
  id: number;
  user_id: number;
  active: number;
  last_sent_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
};

const COLUMNS = `id, user_id, name, keywords, location, work_model, seniority,
  min_salary, frequency, channel, active, last_sent_at, created_at, updated_at`;

const CONSENT_MESSAGE = "Autorize o envio de alertas em “Privacidade” para ativar.";

export async function requireAlertUser(request: Request) {
  const user = await getSessionUser(request);
  if (!user) throw new JobAlertsError("Entre na sua conta para criar alertas.", 401);
  return user;
}

export function parseAlertId(value: string) {
  const id = /^\d{1,10}$/.test(value) ? Number(value) : 0;
  if (id < 1 || id > 4_294_967_295) throw new JobAlertsError("Alerta não encontrado.", 404);
  return id;
}

export async function readJsonObject(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new JobAlertsError("Corpo JSON inválido.", 400);
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new JobAlertsError("Corpo JSON inválido.", 400);
  }
  return body as Record<string, unknown>;
}

function requireValid(raw: unknown) {
  const result = validateAlertInput(raw);
  if (!result.ok) throw new JobAlertsError(result.message, 422);
  return result.value;
}

export function toPublicAlert(row: JobAlertRow) {
  return {
    id: row.id,
    name: row.name,
    keywords: row.keywords,
    location: row.location,
    work_model: row.work_model,
    seniority: row.seniority,
    min_salary: row.min_salary,
    frequency: row.frequency,
    channel: row.channel,
    active: Number(row.active) === 1,
    last_sent_at: row.last_sent_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export async function listAlerts(userId: number) {
  const [rows] = await getAuthPool().execute<JobAlertRow[]>(
    `SELECT ${COLUMNS} FROM portal_job_alerts WHERE user_id = ? ORDER BY id DESC LIMIT 50`,
    [userId],
  );
  return rows;
}

async function findAlert(id: number, userId: number) {
  const [rows] = await getAuthPool().execute<JobAlertRow[]>(
    `SELECT ${COLUMNS} FROM portal_job_alerts WHERE id = ? AND user_id = ? LIMIT 1`,
    [id, userId],
  );
  if (!rows[0]) throw new JobAlertsError("Alerta não encontrado.", 404);
  return rows[0];
}

/** Sem consentimento o alerta é salvo, porém pausado. */
export async function createAlert(userId: number, raw: unknown) {
  const input = requireValid(raw);
  const pool = getAuthPool();
  const [count] = await pool.execute<(RowDataPacket & { total: number })[]>(
    "SELECT COUNT(*) AS total FROM portal_job_alerts WHERE user_id = ?",
    [userId],
  );
  if (Number(count[0]?.total || 0) >= MAX_ALERTS_PER_USER) {
    throw new JobAlertsError(`Você pode ter até ${MAX_ALERTS_PER_USER} alertas.`, 409);
  }
  const active = (await hasConsent(userId, "alerts")) ? 1 : 0;
  const [result] = await pool.execute<ResultSetHeader>(
    `INSERT INTO portal_job_alerts
       (user_id, name, keywords, location, work_model, seniority, min_salary, frequency, channel, active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [userId, input.name, input.keywords, input.location, input.work_model, input.seniority,
      input.min_salary, input.frequency, input.channel, active],
  );
  return findAlert(result.insertId, userId);
}

/** { active } para pausar/ativar, ou os campos do alerta para editar. */
export async function updateAlert(id: number, userId: number, body: Record<string, unknown>) {
  const current = await findAlert(id, userId);
  const pool = getAuthPool();
  if (typeof body.active === "boolean" && Object.keys(body).length === 1) {
    if (body.active && !(await hasConsent(userId, "alerts"))) {
      throw new JobAlertsError(CONSENT_MESSAGE, 409);
    }
    await pool.execute(
      "UPDATE portal_job_alerts SET active = ? WHERE id = ? AND user_id = ?",
      [body.active ? 1 : 0, id, userId],
    );
  } else {
    const input = requireValid({ ...toPublicAlert(current), ...body });
    await pool.execute(
      `UPDATE portal_job_alerts SET name = ?, keywords = ?, location = ?, work_model = ?,
         seniority = ?, min_salary = ?, frequency = ?, channel = ?
       WHERE id = ? AND user_id = ?`,
      [input.name, input.keywords, input.location, input.work_model, input.seniority,
        input.min_salary, input.frequency, input.channel, id, userId],
    );
  }
  return findAlert(id, userId);
}

export async function deleteAlert(id: number, userId: number) {
  const [result] = await getAuthPool().execute<ResultSetHeader>(
    "DELETE FROM portal_job_alerts WHERE id = ? AND user_id = ?",
    [id, userId],
  );
  if (result.affectedRows !== 1) throw new JobAlertsError("Alerta não encontrado.", 404);
}

export async function pauseAllAlerts(userId: number) {
  await getAuthPool().execute("UPDATE portal_job_alerts SET active = 0 WHERE user_id = ?", [userId]);
}

export function jobAlertsErrorResponse(error: unknown) {
  const headers = { "Cache-Control": "no-store" };
  if (error instanceof JobAlertsError) {
    return NextResponse.json({ message: error.message }, { status: error.status, headers });
  }
  if (error instanceof AuthConfigurationError) {
    return NextResponse.json({ message: "O serviço de alertas não está configurado." }, { status: 503, headers });
  }
  const code =
    typeof error === "object" && error !== null && "code" in error &&
    typeof error.code === "string" && /^[A-Z0-9_]+$/.test(error.code) ? error.code : "UNKNOWN";
  console.error("Job alerts API failed:", code);
  return NextResponse.json({ message: "Não foi possível concluir a solicitação. Tente novamente." }, { status: 500, headers });
}
