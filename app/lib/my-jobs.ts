import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { NextResponse } from "next/server";

import {
  AuthConfigurationError,
  getAuthPool,
  getSessionUser,
} from "./auth";
import {
  JOB_STATUS,
  nextJobStatus,
  type JobStatusAction,
} from "./job-status";

export type ManagedJobRow = RowDataPacket & {
  id: number;
  title: string;
  company: string;
  city: string;
  state: string;
  work_mode: string;
  employment_type: string | null;
  salary_min: number | null;
  salary_max: number | null;
  description: string;
  url: string | null;
  status: string;
  created_at: Date | string;
  updated_at: Date | string;
};

export type ManagedJobInput = {
  title: string;
  company: string;
  city: string;
  state: string;
  work_mode: string;
  employment_type: string | null;
  salary_min: number | null;
  salary_max: number | null;
  description: string;
  url: string | null;
};

export class MyJobsError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "MyJobsError";
  }
}

export async function requireJobManager(request: Request) {
  const user = await getSessionUser(request);
  if (!user) {
    throw new MyJobsError("Faça login para gerenciar suas vagas.", 401);
  }
  if (!["recruiter", "admin"].includes(user.role || "")) {
    throw new MyJobsError(
      "Apenas recrutadores e administradores podem gerenciar vagas.",
      403,
    );
  }
  return user;
}

export function parseManagedJobId(value: string) {
  const match = /^employer-(\d+)$/.exec(value);
  if (!match) throw new MyJobsError("Vaga não encontrada.", 404);
  const id = Number(match[1]);
  if (!Number.isSafeInteger(id) || id < 1 || id > 4_294_967_295) {
    throw new MyJobsError("Vaga não encontrada.", 404);
  }
  return id;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(
  value: unknown,
  fallback: string | null | undefined,
  field: string,
  maxLength: number,
  required = false,
) {
  const candidate = value === undefined ? fallback : value;
  if (candidate === null || candidate === undefined) {
    if (required) throw new MyJobsError(`Informe ${field}.`, 422);
    return "";
  }
  if (typeof candidate !== "string") {
    throw new MyJobsError(`O campo ${field} é inválido.`, 422);
  }
  const result = candidate.trim();
  if (result.length > maxLength || (required && !result)) {
    throw new MyJobsError(`O campo ${field} é inválido.`, 422);
  }
  return result;
}

function readWorkMode(value: unknown, fallback?: string) {
  const candidate = readString(value, fallback || "remote", "modalidade", 20, true)
    .toLowerCase();
  const modes: Record<string, string> = {
    remote: "remote",
    remoto: "remote",
    onsite: "onsite",
    presencial: "onsite",
    hybrid: "hybrid",
    hibrido: "hybrid",
    "híbrido": "hybrid",
  };
  const mode = modes[candidate];
  if (!mode) throw new MyJobsError("A modalidade informada é inválida.", 422);
  return mode;
}

function readEmploymentType(value: unknown, fallback?: string | null) {
  const candidate = readString(
    value,
    fallback === undefined ? "full_time" : fallback,
    "tipo de contrato",
    30,
  ).toLowerCase();
  if (!candidate) return null;
  const types: Record<string, string> = {
    full_time: "full_time",
    "full-time": "full_time",
    part_time: "part_time",
    "part-time": "part_time",
    pj: "pj",
    internship: "internship",
    estágio: "internship",
    estagio: "internship",
  };
  const employmentType = types[candidate];
  if (!employmentType) {
    throw new MyJobsError("O tipo de contrato informado é inválido.", 422);
  }
  return employmentType;
}

function readSalary(value: unknown, fallback: number | null | undefined, field: string) {
  const rawCandidate = value === undefined ? fallback : value;
  const candidate =
    typeof rawCandidate === "string" ? rawCandidate.trim() : rawCandidate;
  if (candidate === null || candidate === undefined || candidate === "") {
    return null;
  }
  const salary = typeof candidate === "number" ? candidate : Number(candidate);
  if (!Number.isSafeInteger(salary) || salary < 0 || salary > 2_147_483_647) {
    throw new MyJobsError(`O campo ${field} é inválido.`, 422);
  }
  return salary;
}

function readUrl(value: unknown, fallback: string | null | undefined) {
  const rawCandidate = value === undefined ? fallback : value;
  const candidate = typeof rawCandidate === "string" ? rawCandidate.trim() : rawCandidate;
  if (candidate === null || candidate === undefined || candidate === "") {
    return null;
  }
  if (typeof candidate !== "string" || candidate.length > 500) {
    throw new MyJobsError("O link informado é inválido.", 422);
  }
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
    throw new MyJobsError("O link precisa ser uma URL http ou https válida.", 422);
  }
  return candidate;
}

export async function readManagedJobInput(
  request: Request,
  existing?: ManagedJobRow,
): Promise<ManagedJobInput> {
  let value: unknown;
  try {
    value = await request.json();
  } catch {
    throw new MyJobsError("Corpo JSON inválido.", 400);
  }
  if (!isRecord(value)) throw new MyJobsError("Corpo JSON inválido.", 400);

  const input: ManagedJobInput = {
    title: readString(value.title, existing?.title, "o título", 150, true),
    company: readString(value.company, existing?.company, "a empresa", 100, true),
    city: readString(value.city, existing?.city, "a cidade", 100, true),
    state: readString(value.state, existing?.state, "o estado", 10, true),
    work_mode: readWorkMode(value.work_mode, existing?.work_mode),
    employment_type: readEmploymentType(
      value.employment_type,
      existing?.employment_type,
    ),
    salary_min: readSalary(value.salary_min, existing?.salary_min, "salário mínimo"),
    salary_max: readSalary(value.salary_max, existing?.salary_max, "salário máximo"),
    description: readString(
      value.description,
      existing?.description,
      "a descrição",
      60000,
    ),
    url: readUrl(value.url, existing?.url),
  };

  if (
    Buffer.byteLength(input.description, "utf8") > 60000
  ) {
    throw new MyJobsError("A descrição da vaga é muito longa.", 422);
  }
  if (
    input.salary_min !== null &&
    input.salary_max !== null &&
    input.salary_min > input.salary_max
  ) {
    throw new MyJobsError(
      "O salário mínimo não pode ser maior que o salário máximo.",
      422,
    );
  }
  return input;
}

export function toManagedJob(row: ManagedJobRow) {
  return {
    id: `employer-${row.id}`,
    title: row.title,
    company: row.company,
    city: row.city,
    state: row.state,
    work_mode: row.work_mode,
    employment_type: row.employment_type,
    salary_min: row.salary_min,
    salary_max: row.salary_max,
    description: row.description,
    url: row.url,
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at,
    source: "Vagas Nordestinas",
    externalSource: true,
  };
}

const MANAGED_JOB_COLUMNS = `id, title, company, city, state, work_mode, employment_type,
  salary_min, salary_max, description, url, status, created_at, updated_at`;

const ACTION_VERBS: Record<JobStatusAction, string> = {
  pause: "pausar",
  reactivate: "reativar",
  archive: "arquivar",
  restore: "restaurar",
};

/**
 * Pausa, reativa, arquiva ou restaura uma vaga e registra a mudança em
 * `employer_job_status_events`, tudo na mesma transação: sem registro, não muda.
 *
 * Só o dono da vaga ou um admin mexe no status. Para qualquer outra pessoa a vaga
 * "não existe" (404), igual ao resto de /api/my-jobs. `tolerateNoop` deixa
 * "arquivar" numa vaga já arquivada passar sem erro (o Excluir do painel).
 */
export async function changeManagedJobStatus(
  user: { id: number; role?: string | null },
  jobId: number,
  action: JobStatusAction,
  options: { tolerateNoop?: boolean } = {},
) {
  const connection = await getAuthPool().getConnection();
  try {
    await connection.beginTransaction();
    const [found] = await connection.execute<
      (RowDataPacket & { id: number; user_id: number; status: string })[]
    >(
      "SELECT id, user_id, status FROM employer_jobs WHERE id = ? LIMIT 1 FOR UPDATE",
      [jobId],
    );
    const current = found[0];
    if (!current || (current.user_id !== user.id && user.role !== "admin")) {
      throw new MyJobsError("Vaga não encontrada.", 404);
    }

    const next = nextJobStatus(current.status, action);
    let changed = false;
    if (!next) {
      const alreadyThere = action === "archive" && current.status === JOB_STATUS.archived;
      if (!(options.tolerateNoop && alreadyThere)) {
        throw new MyJobsError(
          `Não é possível ${ACTION_VERBS[action]} uma vaga ${current.status}.`,
          409,
        );
      }
    } else {
      await connection.execute<ResultSetHeader>(
        "UPDATE employer_jobs SET status = ? WHERE id = ?",
        [next, jobId],
      );
      await connection.execute(
        `INSERT INTO employer_job_status_events
           (job_id, actor_user_id, actor_role, action, from_status, to_status)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [jobId, user.id, String(user.role || ""), action, current.status, next],
      );
      changed = true;
    }

    const [rows] = await connection.execute<ManagedJobRow[]>(
      `SELECT ${MANAGED_JOB_COLUMNS} FROM employer_jobs WHERE id = ? LIMIT 1`,
      [jobId],
    );
    await connection.commit();
    return { job: rows[0], changed };
  } catch (error) {
    await connection.rollback().catch(() => undefined);
    if (safeErrorCode(error) === "ER_NO_SUCH_TABLE") {
      throw new MyJobsError(
        "O registro de mudanças de status ainda não está configurado. Tente novamente mais tarde.",
        503,
      );
    }
    throw error;
  } finally {
    connection.release();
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

export function myJobsErrorResponse(error: unknown) {
  if (error instanceof MyJobsError) {
    return NextResponse.json(
      { message: error.message },
      {
        status: error.status,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }
  if (error instanceof AuthConfigurationError) {
    return NextResponse.json(
      { message: "O serviço de vagas não está configurado." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
  console.error("My jobs API failed:", safeErrorCode(error));
  return NextResponse.json(
    { message: "Não foi possível concluir a solicitação. Tente novamente." },
    { status: 500, headers: { "Cache-Control": "no-store" } },
  );
}
