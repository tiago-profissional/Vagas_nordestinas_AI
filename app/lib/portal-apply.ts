import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { NextResponse } from "next/server";

import type { ApplicationStatus } from "./application-status";
import { recordApplicationEvent, toPublicApplication, type ApplicationRow, APPLICATION_COLUMNS } from "./applications";
import { AuthConfigurationError, getAuthPool, getSessionUser } from "./auth";
import { companiesReady } from "./company";
import {
  APPLY_BLOCK_MESSAGES,
  APPLY_CONSENT_VERSION,
  APPLY_SNAPSHOT_MAX_BYTES,
  applyBlock,
  applyConsent,
  buildApplySnapshot,
  canonicalJson,
  cleanApplyMessage,
  jobIsVisible,
  parseRecruiterJobRef,
  previewHash,
  snapshotIsSendable,
  type ApplySnapshot,
} from "./portal-apply-rules";
import { parseJson } from "./resumes";
import type { ResumeProfile } from "./resume-profile";

/**
 * Candidatura pelo portal (servidor). O que a empresa recebe vive em `employer_job_applications`,
 * sem user_id e sem nada da tabela privada `portal_job_applications` (anotação, linha do tempo).
 * Este arquivo é o único que liga as duas, e só do lado do CANDIDATO: nada daqui devolve dados do
 * candidato a outra pessoa.
 */
export class PortalApplyError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    readonly extra?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "PortalApplyError";
  }
}

// ---- Migration aplicada?
let readyCache: { at: number; ready: boolean } | null = null;
const READY_TTL_MS = 60_000;
const NOT_READY_TTL_MS = 5_000;

export async function portalApplyReady(pool: Pool = getAuthPool()): Promise<boolean> {
  if (readyCache && Date.now() - readyCache.at < (readyCache.ready ? READY_TTL_MS : NOT_READY_TTL_MS)) {
    return readyCache.ready;
  }
  const [rows] = await pool.query<(RowDataPacket & { total: number })[]>(
    `SELECT
       (SELECT COUNT(*) FROM information_schema.TABLES
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'employer_job_applications')
       + (SELECT COUNT(*) FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'employer_jobs' AND COLUMN_NAME = 'accepts_applications') AS total`,
  );
  // Depende também das tabelas de empresa: a vaga precisa ser de uma empresa.
  const ready = Number(rows[0]?.total) === 2 && (await companiesReady());
  readyCache = { at: Date.now(), ready };
  return ready;
}

export function resetPortalApplySetup() {
  readyCache = null;
}

async function requireReady() {
  if (!(await portalApplyReady())) {
    throw new PortalApplyError("A candidatura pelo portal ainda não está disponível. Tente novamente mais tarde.", 503);
  }
}

export async function requireApplicant(request: Request) {
  const user = await getSessionUser(request);
  if (!user) throw new PortalApplyError("Entre na sua conta para se candidatar.", 401);
  await requireReady();
  return user;
}

// ---- Vaga e currículo
type Executor = Pick<PoolConnection, "execute">;

type JobContext = {
  id: number;
  title: string;
  job_company_text: string;
  city: string;
  state: string;
  url: string | null;
  company_name: string;
};

type JobRow = RowDataPacket & {
  id: number;
  title: string;
  job_company_text: string;
  city: string;
  state: string;
  url: string | null;
  status: string;
  accepts_applications: number;
  company_id: number | null;
  company_name: string | null;
  company_status: string | null;
};

/**
 * Lê a vaga com trava de leitura (`LOCK IN SHARE MODE`): pausar a vaga ou inativar a empresa ao
 * mesmo tempo espera este envio terminar, e um envio que começa depois já vê a vaga fechada.
 * Vaga que o público não vê (pausada, arquivada, empresa inativa, inexistente) responde 404.
 */
async function loadJob(executor: Executor, jobId: number, lock: boolean): Promise<JobContext> {
  const [rows] = await executor.execute<JobRow[]>(
    `SELECT j.id, j.title, j.company AS job_company_text, j.city, j.state, j.url, j.status,
            j.accepts_applications, j.company_id, c.name AS company_name, c.status AS company_status
     FROM employer_jobs j LEFT JOIN companies c ON c.id = j.company_id
     WHERE j.id = ? LIMIT 1${lock ? " LOCK IN SHARE MODE" : ""}`,
    [jobId],
  );
  const job = rows[0];
  const state = job && {
    status: String(job.status),
    accepts_applications: Number(job.accepts_applications) === 1,
    company_id: job.company_id === null ? null : Number(job.company_id),
    company_status: job.company_status,
  };
  if (!job || !state || !jobIsVisible(state)) {
    throw new PortalApplyError("Vaga não encontrada.", 404);
  }
  const block = applyBlock(state);
  if (block) throw new PortalApplyError(APPLY_BLOCK_MESSAGES[block], 409, block);
  return {
    id: Number(job.id),
    title: String(job.title),
    job_company_text: String(job.job_company_text),
    city: String(job.city),
    state: String(job.state),
    url: job.url,
    company_name: String(job.company_name),
  };
}

async function loadConfirmedProfile(executor: Executor, userId: number, lock: boolean) {
  const [rows] = await executor.execute<(RowDataPacket & { confirmed_json: string | null })[]>(
    `SELECT confirmed_json FROM portal_resumes
     WHERE user_id = ? AND confirmed_json IS NOT NULL
     ORDER BY version DESC LIMIT 1${lock ? " LOCK IN SHARE MODE" : ""}`,
    [userId],
  );
  return parseJson<ResumeProfile>(rows[0]?.confirmed_json ?? null);
}

async function loadAccount(executor: Executor, userId: number) {
  const [rows] = await executor.execute<(RowDataPacket & { name: string | null; email: string | null })[]>(
    "SELECT name, email FROM users WHERE id = ? LIMIT 1",
    [userId],
  );
  return { name: rows[0]?.name ?? null, email: rows[0]?.email ?? null };
}

export type ApplyPreview = {
  job: { id: string; title: string; company: string };
  consent: { version: string; paragraphs: string[] };
  snapshot: ApplySnapshot;
  preview_hash: string;
  include_phone: boolean;
  has_phone: boolean;
};

async function buildPreview(
  executor: Executor,
  userId: number,
  job: JobContext,
  includePhone: boolean,
  lock: boolean,
): Promise<ApplyPreview> {
  const profile = await loadConfirmedProfile(executor, userId, lock);
  if (!profile) {
    throw new PortalApplyError(
      "Para se candidatar pelo portal, confirme o seu currículo primeiro.",
      409,
      "resume_required",
    );
  }
  const account = await loadAccount(executor, userId);
  const options = { fallbackName: account.name, fallbackEmail: account.email };
  const snapshot = buildApplySnapshot(profile, { ...options, includePhone });
  if (!snapshotIsSendable(snapshot)) {
    throw new PortalApplyError(
      "O seu currículo confirmado precisa ter nome e e-mail para a empresa poder falar com você.",
      409,
      "resume_incomplete",
    );
  }
  if (Buffer.byteLength(canonicalJson(snapshot), "utf8") > APPLY_SNAPSHOT_MAX_BYTES) {
    throw new PortalApplyError("O currículo confirmado é grande demais para enviar.", 422, "resume_too_large");
  }
  const consent = applyConsent({ company: job.company_name, jobTitle: job.title });
  return {
    job: { id: `recruiter-${job.id}`, title: job.title, company: job.company_name },
    consent: { version: consent.version, paragraphs: consent.paragraphs },
    snapshot,
    preview_hash: previewHash({ jobId: job.id, jobTitle: job.title, company: job.company_name, snapshot }),
    include_phone: includePhone,
    has_phone: buildApplySnapshot(profile, { ...options, includePhone: true }).phone !== undefined,
  };
}

/** Prévia do que será enviado. Não grava nada. */
export async function getApplyPreview(userId: number, jobRef: string, includePhone: boolean) {
  const jobId = parseRecruiterJobRef(jobRef);
  if (jobId === null) throw new PortalApplyError("Esta vaga não recebe candidaturas pelo portal.", 404);
  const pool = getAuthPool();
  const job = await loadJob(pool, jobId, false);
  const preview = await buildPreview(pool, userId, job, includePhone, false);
  const [rows] = await pool.execute<(RowDataPacket & { id: number; withdrawn_at: Date | string | null; consented_at: Date | string })[]>(
    `SELECT e.id, e.withdrawn_at, e.consented_at
     FROM employer_job_applications e
     JOIN portal_job_applications a ON a.id = e.application_id
     WHERE a.user_id = ? AND e.job_id = ? LIMIT 1`,
    [userId, jobId],
  );
  return {
    ...preview,
    already_applied: Boolean(rows[0]),
    shared_at: rows[0]?.consented_at ?? null,
    shared_withdrawn_at: rows[0]?.withdrawn_at ?? null,
  };
}

export type SubmitInput = {
  accept: boolean;
  consent_version: string;
  preview_hash: string;
  include_phone: boolean;
  message: string;
};

export function readSubmitInput(value: unknown): SubmitInput {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new PortalApplyError("Corpo JSON inválido.", 400);
  }
  const body = value as Record<string, unknown>;
  if (body.accept !== true) {
    throw new PortalApplyError("Marque a autorização para enviar a candidatura.", 422, "consent_required");
  }
  if (typeof body.consent_version !== "string" || body.consent_version.length > 32) {
    throw new PortalApplyError("Versão do consentimento inválida.", 422);
  }
  if (typeof body.preview_hash !== "string" || !/^[0-9a-f]{64}$/.test(body.preview_hash)) {
    throw new PortalApplyError("Confira a prévia antes de enviar.", 422);
  }
  if (body.include_phone !== undefined && typeof body.include_phone !== "boolean") {
    throw new PortalApplyError("A opção do telefone é inválida.", 422);
  }
  const message = cleanApplyMessage(body.message);
  if (message === null) {
    throw new PortalApplyError("A mensagem deve ser um texto com até 1.000 caracteres.", 422);
  }
  return {
    accept: true,
    consent_version: body.consent_version,
    preview_hash: body.preview_hash,
    include_phone: body.include_phone === true,
    message,
  };
}

export type SharedInfo = { shared_at: Date | string; withdrawn_at: Date | string | null };

/** Dados do envio (só datas) para as telas do candidato. Vazio quando a migration não existe. */
export async function loadSharedInfo(applicationIds: number[]) {
  const result = new Map<number, SharedInfo>();
  if (!applicationIds.length || !(await portalApplyReady())) return result;
  const [rows] = await getAuthPool().query<(RowDataPacket & { application_id: number; consented_at: Date | string; withdrawn_at: Date | string | null })[]>(
    `SELECT application_id, consented_at, withdrawn_at
     FROM employer_job_applications WHERE application_id IN (${applicationIds.map(() => "?").join(", ")})`,
    applicationIds,
  );
  for (const row of rows) result.set(Number(row.application_id), { shared_at: row.consented_at, withdrawn_at: row.withdrawn_at });
  return result;
}

export function withShared<T extends { id: number }>(application: T, info: Map<number, SharedInfo>) {
  const shared = info.get(application.id);
  return { ...application, shared: shared ? { shared_at: shared.shared_at, withdrawn_at: shared.withdrawn_at } : null };
}

type TrackerRow = RowDataPacket & { id: number; status: string };

async function submitOnce(userId: number, jobRef: string, input: SubmitInput) {
  const jobId = parseRecruiterJobRef(jobRef);
  if (jobId === null) throw new PortalApplyError("Esta vaga não recebe candidaturas pelo portal.", 404);
  const connection = await getAuthPool().getConnection();
  try {
    await connection.beginTransaction();
    const job = await loadJob(connection, jobId, true);

    // Registro do candidato (caderno): cria ou reaproveita. O INSERT ... ON DUPLICATE serializa
    // dois cliques seguidos na mesma chave única.
    const [upsert] = await connection.execute<ResultSetHeader>(
      `INSERT INTO portal_job_applications
         (user_id, job_id, job_source, job_title, company, location, apply_url)
       VALUES (?, ?, 'recruiter', ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         id = LAST_INSERT_ID(id), job_title = VALUES(job_title), company = VALUES(company),
         location = VALUES(location), apply_url = VALUES(apply_url), updated_at = CURRENT_TIMESTAMP`,
      [userId, `recruiter-${jobId}`, job.title, job.job_company_text, [job.city, job.state].filter(Boolean).join(", "), job.url],
    );
    const applicationId = Number(upsert.insertId);
    const [trackerRows] = await connection.execute<TrackerRow[]>(
      "SELECT id, status FROM portal_job_applications WHERE id = ? AND user_id = ? FOR UPDATE",
      [applicationId, userId],
    );
    const tracker = trackerRows[0];
    if (!tracker) throw new PortalApplyError("Não foi possível registrar a candidatura.", 500);

    const [existing] = await connection.execute<(RowDataPacket & { id: number; withdrawn_at: Date | string | null })[]>(
      "SELECT id, withdrawn_at FROM employer_job_applications WHERE application_id = ? LIMIT 1",
      [applicationId],
    );
    if (existing[0] && !existing[0].withdrawn_at) {
      // Já enviada: não muda nada do que a empresa recebeu (duplo clique, reenvio).
      await connection.rollback();
      return { applicationId, already: true };
    }
    if (tracker.status === "withdrawn" || existing[0]) {
      throw new PortalApplyError(
        "Você retirou esta candidatura. Para enviar de novo, exclua o registro em Minhas Candidaturas (isso apaga os dados enviados) e se candidate outra vez.",
        409,
        "withdrawn",
      );
    }

    const preview = await buildPreview(connection, userId, job, input.include_phone, true);
    if (input.consent_version !== APPLY_CONSENT_VERSION) {
      throw new PortalApplyError(
        "O texto do consentimento foi atualizado. Leia de novo e confirme.",
        409,
        "consent_changed",
        { preview },
      );
    }
    if (input.preview_hash !== preview.preview_hash) {
      throw new PortalApplyError(
        "O seu currículo ou a vaga mudou desde a prévia. Confira a prévia nova antes de enviar.",
        409,
        "preview_changed",
        { preview },
      );
    }

    const consent = applyConsent({ company: job.company_name, jobTitle: job.title });
    await connection.execute(
      `INSERT INTO employer_job_applications
         (application_id, job_id, snapshot_json, message, consent_version, consent_text_sha256, consented_at)
       VALUES (?, ?, ?, ?, ?, ?, NOW())`,
      [applicationId, jobId, canonicalJson(preview.snapshot), input.message, consent.version, consent.sha256],
    );

    const nextStatus = tracker.status === "in_progress" ? "applied" : tracker.status;
    if (nextStatus !== tracker.status) {
      await connection.execute("UPDATE portal_job_applications SET status = ? WHERE id = ? AND user_id = ?", [nextStatus, applicationId, userId]);
    }
    const [events] = await connection.execute<(RowDataPacket & { total: number })[]>(
      "SELECT COUNT(*) AS total FROM portal_job_application_events WHERE application_id = ?",
      [applicationId],
    );
    await recordApplicationEvent(connection, {
      applicationId,
      userId,
      fromStatus: Number(events[0]?.total) === 0 ? null : (tracker.status as ApplicationStatus),
      toStatus: nextStatus as ApplicationStatus,
      note: "Candidatura enviada pelo portal",
    });
    await connection.commit();
    return { applicationId, already: false };
  } catch (error) {
    await connection.rollback().catch(() => undefined);
    throw error;
  } finally {
    connection.release();
  }
}

function errorCode(error: unknown) {
  return typeof error === "object" && error !== null && "code" in error && typeof error.code === "string" ? error.code : "";
}

/** Envia a candidatura. Repetir o envio devolve a candidatura que já existe, sem mudar nada. */
export async function submitApplication(userId: number, jobRef: string, input: SubmitInput) {
  let outcome: { applicationId: number; already: boolean };
  try {
    try {
      outcome = await submitOnce(userId, jobRef, input);
    } catch (error) {
      // Dois envios ao mesmo tempo podem se pegar numa trava do banco: uma nova tentativa resolve.
      if (errorCode(error) !== "ER_LOCK_DEADLOCK" && errorCode(error) !== "ER_LOCK_WAIT_TIMEOUT") throw error;
      outcome = await submitOnce(userId, jobRef, input);
    }
  } catch (error) {
    // A conta foi excluída enquanto o envio rodava.
    if (errorCode(error) === "ER_NO_REFERENCED_ROW_2") throw new PortalApplyError("Entre na sua conta para se candidatar.", 401);
    throw error;
  }
  const [rows] = await getAuthPool().execute<ApplicationRow[]>(
    `SELECT ${APPLICATION_COLUMNS} FROM portal_job_applications WHERE id = ? AND user_id = ? LIMIT 1`,
    [outcome.applicationId, userId],
  );
  if (!rows[0]) throw new PortalApplyError("Candidatura não encontrada.", 404);
  const shared = await loadSharedInfo([outcome.applicationId]);
  return { already: outcome.already, application: withShared(toPublicApplication(rows[0]), shared) };
}

/**
 * Retirar a candidatura ou excluir o registro revoga o consentimento: apaga a cópia e a mensagem
 * que a empresa via e guarda só a data da retirada. Roda na mesma transação da mudança de status.
 * Devolve quantos envios foram apagados.
 */
export async function eraseSharedData(executor: Executor, applicationId: number) {
  if (!(await portalApplyReady())) return 0;
  const [result] = await executor.execute<ResultSetHeader>(
    `UPDATE employer_job_applications
     SET snapshot_json = NULL, message = '', withdrawn_at = NOW()
     WHERE application_id = ? AND withdrawn_at IS NULL`,
    [applicationId],
  );
  return result.affectedRows;
}

/** O registro do candidato tem uma cópia ainda disponível para a empresa? (aviso ao excluir) */
export async function hasLiveSharedData(executor: Executor, applicationId: number) {
  if (!(await portalApplyReady())) return false;
  const [rows] = await executor.execute<(RowDataPacket & { id: number })[]>(
    "SELECT id FROM employer_job_applications WHERE application_id = ? AND withdrawn_at IS NULL LIMIT 1",
    [applicationId],
  );
  return Boolean(rows[0]);
}

/** A vaga pública aceita candidatura pelo portal agora? (para o botão da tela de detalhe) */
export async function jobAcceptsPortalApplications(pool: Pool, jobId: number) {
  if (!(await portalApplyReady(pool))) return false;
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT 1 FROM employer_jobs j JOIN companies c ON c.id = j.company_id
     WHERE j.id = ? AND j.accepts_applications = 1 AND j.status = 'Ativa' AND c.status = 'Ativa' LIMIT 1`,
    [jobId],
  );
  return rows.length > 0;
}

export function portalApplyErrorResponse(error: unknown) {
  const headers = { "Cache-Control": "no-store" };
  if (error instanceof PortalApplyError) {
    return NextResponse.json(
      { message: error.message, ...(error.code ? { code: error.code } : {}), ...(error.extra ?? {}) },
      { status: error.status, headers },
    );
  }
  if (error instanceof AuthConfigurationError) {
    return NextResponse.json({ message: "O serviço de candidaturas não está configurado." }, { status: 503, headers });
  }
  console.error("Portal apply failed:", /^[A-Z0-9_]+$/.test(errorCode(error)) ? errorCode(error) : "UNKNOWN");
  return NextResponse.json(
    { message: "Não foi possível concluir a solicitação. Tente novamente." },
    { status: 500, headers },
  );
}
