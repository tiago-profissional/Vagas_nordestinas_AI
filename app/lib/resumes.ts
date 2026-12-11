import mammoth from "mammoth";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { NextResponse } from "next/server";

import { allowsResumeAi } from "./consents";
import { AuthConfigurationError, getAuthPool, getSessionUser } from "./auth";
import { UploadRejectedError, withTimeout } from "./cv-upload-guards";
import { consumeRateLimit, tooManyRequestsResponse } from "./rate-limit";
import { aiServiceReady } from "./ai-service";
import { analyzeWithAi } from "./resume-ai";
import { cleanOriginalName, readResumeFile, removeResumeFile, storeResumeFile, type ResumeKind } from "./resume-files";
import {
  checkResumeText,
  extractProfileFromText,
  RESUME_ERRORS,
  type ResumeErrorCode,
  type ResumeProfile,
  type ResumeStatusName,
  type ResumeTip,
} from "./resume-profile";
import { scoreResume } from "./resume-score";

export const MAX_RESUME_VERSIONS = 20;
const MAX_ATTEMPTS = 5;
const MAX_TEXT_CHARS = 60_000;
const STALE_MINUTES = 5;

export class ResumeError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export const noStore = { "Cache-Control": "no-store" };

export function resumeErrorResponse(error: unknown) {
  if (error instanceof ResumeError || error instanceof UploadRejectedError) {
    return NextResponse.json({ message: error.message }, { status: error.status, headers: noStore });
  }
  const code = typeof error === "object" && error && "code" in error ? String(error.code) : "";
  const unavailable = error instanceof AuthConfigurationError || code === "ER_NO_SUCH_TABLE";
  console.error("Resume request failed:", /^[A-Z0-9_]+$/.test(code) ? code : error instanceof Error ? error.name : "UNKNOWN");
  const message = unavailable ? "O currículo salvo ainda não está disponível." : "Não foi possível concluir a operação com o currículo.";
  return NextResponse.json({ message }, { status: unavailable ? 503 : 500, headers: noStore });
}

export async function requireResumeUser(request: Request) {
  const user = await getSessionUser(request);
  if (!user) throw new ResumeError("Entre na sua conta para acessar o currículo.", 401);
  return user;
}

/** Limite por usuário; devolve a resposta 429 ou null. */
export function resumeLimit(userId: number, action: string, limit: number, windowMs: number) {
  const result = consumeRateLimit(`resume-${action}:${userId}`, limit, windowMs);
  return result.allowed ? null : tooManyRequestsResponse(result.retryAfterSeconds);
}

export function parseResumeId(value: string) {
  if (!/^[1-9]\d{0,9}$/.test(value)) throw new ResumeError("Currículo não encontrado.", 404);
  return Number(value);
}

export type ResumeRow = RowDataPacket & {
  id: number;
  user_id: number;
  version: number;
  original_name: string;
  stored_name: string;
  file_kind: ResumeKind;
  size_bytes: number;
  status: ResumeStatusName;
  error_code: string | null;
  attempts: number;
  extracted_text: string | null;
  profile_json: string | null;
  tips_json: string | null;
  ai_score: number | null;
  confirmed_json: string | null;
  confirmed_at: Date | string | null;
  confirmed_revision: number;
  created_at: Date | string;
  updated_at: Date | string;
};

export function parseJson<T>(value: string | null): T | null {
  if (!value) return null;
  try {
    return JSON.parse(value) as T;
  } catch {
    return null;
  }
}

export function toPublicResume(row: ResumeRow) {
  const code = row.error_code as ResumeErrorCode | null;
  return {
    id: row.id,
    version: row.version,
    fileName: row.original_name,
    sizeBytes: row.size_bytes,
    status: row.status,
    errorCode: code,
    errorMessage: row.status === "failed" ? RESUME_ERRORS[code ?? "internal"] ?? RESUME_ERRORS.internal : null,
    canRetry: row.status === "failed" && row.attempts < MAX_ATTEMPTS,
    confirmedAt: row.confirmed_at,
    createdAt: row.created_at,
  };
}

export function toProfileResponse(row: ResumeRow) {
  // Nota por regras (#79), sobre a versão confirmada quando houver.
  const current = parseJson<ResumeProfile>(row.confirmed_json) ?? parseJson<ResumeProfile>(row.profile_json);
  return {
    analysis: current ? scoreResume(current) : null,
    resume: toPublicResume(row),
    profile: parseJson<ResumeProfile>(row.profile_json),
    tips: parseJson<ResumeTip[]>(row.tips_json) ?? [],
    score: row.ai_score,
    // O extraído nunca é alterado; o confirmado é a versão revisada pela pessoa.
    confirmed: parseJson<ResumeProfile>(row.confirmed_json),
    revision: row.confirmed_revision,
  };
}

export async function confirmResume(userId: number, id: number, profile: ResumeProfile, revision: number) {
  const row = await getResume(userId, id);
  if (row.status !== "completed") throw new ResumeError("O currículo ainda não terminou de ser processado.", 409);
  const [result] = await getAuthPool().execute<ResultSetHeader>(
    `UPDATE portal_resumes
     SET confirmed_json = ?, confirmed_at = NOW(), confirmed_revision = confirmed_revision + 1
     WHERE id = ? AND user_id = ? AND confirmed_revision = ?`,
    [JSON.stringify(profile), id, userId, revision],
  );
  if (result.affectedRows !== 1) throw new ResumeError("O perfil mudou em outra janela. Recarregue antes de confirmar.", 409);
}

/**
 * Único jeito de outras funções (ex.: candidatura) usarem o currículo: só
 * devolve perfil que a pessoa confirmou.
 */
export async function getConfirmedProfile(userId: number) {
  const rows = await listResumes(userId);
  const row = rows.find((r) => r.confirmed_json);
  return row ? parseJson<ResumeProfile>(row.confirmed_json) : null;
}

/** Trabalho interrompido (servidor reiniciado) vira falha com "tentar de novo". */
async function expireStale(userId: number) {
  await getAuthPool().execute(
    `UPDATE portal_resumes SET status = 'failed', error_code = 'timeout'
     WHERE user_id = ? AND status IN ('queued', 'processing')
       AND updated_at < (NOW() - INTERVAL ${STALE_MINUTES} MINUTE)`,
    [userId],
  );
}

export async function listResumes(userId: number) {
  await expireStale(userId);
  const [rows] = await getAuthPool().execute<ResumeRow[]>(
    "SELECT * FROM portal_resumes WHERE user_id = ? ORDER BY version DESC",
    [userId],
  );
  return rows;
}

/** Sempre filtra pelo dono: ID de outra pessoa responde 404. */
export async function getResume(userId: number, id: number) {
  await expireStale(userId);
  const [rows] = await getAuthPool().execute<ResumeRow[]>(
    "SELECT * FROM portal_resumes WHERE id = ? AND user_id = ? LIMIT 1",
    [id, userId],
  );
  if (!rows[0]) throw new ResumeError("Currículo não encontrado.", 404);
  return rows[0];
}

export async function createResume(userId: number, originalName: string, bytes: Buffer, kind: ResumeKind) {
  const storedName = await storeResumeFile(bytes, kind);
  const connection = await getAuthPool().getConnection();
  try {
    await connection.beginTransaction();
    // Trava a linha do usuário: dois envios juntos não pegam a mesma versão.
    await connection.execute("SELECT id FROM users WHERE id = ? FOR UPDATE", [userId]);
    const [stats] = await connection.execute<(RowDataPacket & { total: number; last: number })[]>(
      `SELECT COUNT(*) AS total,
              GREATEST(COALESCE(MAX(version), 0),
                (SELECT COALESCE(MAX(resume_version), 0) FROM portal_resume_audit WHERE user_id = ?)) AS last
       FROM portal_resumes WHERE user_id = ?`,
      [userId, userId],
    );
    if (Number(stats[0].total) >= MAX_RESUME_VERSIONS) {
      throw new ResumeError(`Você já tem ${MAX_RESUME_VERSIONS} versões. Exclua uma antes de enviar outra.`, 409);
    }
    const [result] = await connection.execute<ResultSetHeader>(
      `INSERT INTO portal_resumes (user_id, version, original_name, stored_name, file_kind, size_bytes)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [userId, Number(stats[0].last) + 1, cleanOriginalName(originalName), storedName, kind, bytes.length],
    );
    await connection.commit();
    return result.insertId;
  } catch (error) {
    await connection.rollback();
    await removeResumeFile(storedName);
    throw error;
  } finally {
    connection.release();
  }
}

async function analyze(row: ResumeRow) {
  const bytes = await readResumeFile(row.stored_name);
  if (!bytes) return { error: "file_missing" as const };
  // Consultado na hora do envio: quem retirou a autorização não é enviado.
  const allowed = await allowsResumeAi(Number(row.user_id));
  if (row.file_kind === "pdf") {
    if (!aiServiceReady()) return { error: "pdf_needs_ai" as const };
    if (!allowed) return { error: "needs_consent" as const };
    const ai = await analyzeWithAi({ pdf: bytes }).catch(() => "failed" as const);
    if (ai === null) return { error: "pdf_needs_ai" as const };
    if (ai === "failed") return { error: "ai_failed" as const };
    return { text: null, ...ai };
  }
  let text: string;
  try {
    text = (await withTimeout(mammoth.extractRawText({ buffer: bytes }), 15_000, "timeout")).value;
  } catch {
    return { error: "unreadable" as const };
  }
  const problem = checkResumeText(text);
  if (problem) return { error: problem };
  if (text.length > MAX_TEXT_CHARS) return { error: "too_large" as const };
  // IA só com autorização; sem ela, ou se a IA falhar, leitura por regras.
  const ai = allowed ? await analyzeWithAi({ text }).catch(() => null) : null;
  if (ai) return { text, ...ai };
  const profile = extractProfileFromText(text);
  return profile ? { text, profile, tips: [] as ResumeTip[], score: null } : { error: "unreadable" as const };
}

export async function processResume(id: number) {
  const pool = getAuthPool();
  try {
    // Só um processo consegue tirar da fila.
    const [claim] = await pool.execute<ResultSetHeader>(
      "UPDATE portal_resumes SET status = 'processing', attempts = attempts + 1, error_code = NULL WHERE id = ? AND status = 'queued'",
      [id],
    );
    if (claim.affectedRows !== 1) return;
    const [rows] = await pool.execute<ResumeRow[]>("SELECT * FROM portal_resumes WHERE id = ?", [id]);
    if (!rows[0]) return;
    const result = await analyze(rows[0]);
    if ("error" in result) {
      await pool.execute("UPDATE portal_resumes SET status = 'failed', error_code = ? WHERE id = ?", [result.error ?? "internal", id]);
      // Falta de autorização não gasta uma das tentativas.
      if (result.error === "needs_consent") await pool.execute("UPDATE portal_resumes SET attempts = attempts - 1 WHERE id = ? AND attempts > 0", [id]);
      return;
    }
    await pool.execute(
      "UPDATE portal_resumes SET status = 'completed', extracted_text = ?, profile_json = ?, tips_json = ?, ai_score = ? WHERE id = ?",
      [result.text, JSON.stringify(result.profile), JSON.stringify(result.tips), result.score, id],
    );
  } catch (error) {
    console.error("Resume processing failed:", error instanceof Error ? error.name : "UNKNOWN");
    await pool.execute("UPDATE portal_resumes SET status = 'failed', error_code = 'internal' WHERE id = ?", [id]).catch(() => {});
  }
}

export async function retryResume(userId: number, id: number) {
  const row = await getResume(userId, id);
  if (row.status !== "failed") throw new ResumeError("Só é possível tentar de novo quando o processamento falha.", 409);
  if (row.attempts >= MAX_ATTEMPTS) throw new ResumeError("Número máximo de tentativas atingido. Envie o arquivo novamente.", 409);
  const [result] = await getAuthPool().execute<ResultSetHeader>(
    "UPDATE portal_resumes SET status = 'queued', error_code = NULL WHERE id = ? AND user_id = ? AND status = 'failed'",
    [id, userId],
  );
  if (result.affectedRows !== 1) throw new ResumeError("O currículo já está sendo processado.", 409);
}

/** Arquivos de um usuário (para apagar do disco junto com a conta). */
export async function listResumeFiles(userId: number) {
  try {
    const [rows] = await getAuthPool().execute<(RowDataPacket & { stored_name: string; version: number })[]>(
      "SELECT stored_name, version FROM portal_resumes WHERE user_id = ?",
      [userId],
    );
    return rows.map((row) => ({ storedName: row.stored_name, version: row.version }));
  } catch (error) {
    if (typeof error === "object" && error && "code" in error && error.code === "ER_NO_SUCH_TABLE") return [];
    throw error;
  }
}

/** Perfil em uso de uma versão pronta: o confirmado ou, sem ele, o extraído. */
export async function getEffectiveProfile(userId: number, id: number) {
  const row = await getResume(userId, id);
  const profile = parseJson<ResumeProfile>(row.confirmed_json) ?? parseJson<ResumeProfile>(row.profile_json);
  if (row.status !== "completed" || !profile) throw new ResumeError("O currículo ainda não terminou de ser processado.", 409);
  return { row, profile };
}

// ---------------------------------------------------------------- card #81

export const DELETE_WORD = "EXCLUIR";

export async function requireConfirmation(request: Request) {
  const body = await request.json().catch(() => null);
  if (body?.confirm !== DELETE_WORD) throw new ResumeError(`Para excluir, envie a confirmação "${DELETE_WORD}".`, 422);
}

async function audit(userId: number, version: number, action: "deleted" | "restored" | "account_deleted" | "optimized") {
  await getAuthPool().execute("INSERT INTO portal_resume_audit (user_id, resume_version, action) VALUES (?, ?, ?)", [userId, version, action]);
}

/** Apaga de verdade: arquivo, texto lido, perfis. Fica só número e data. */
async function destroy(row: ResumeRow) {
  await removeResumeFile(row.stored_name);
  const [result] = await getAuthPool().execute<ResultSetHeader>("DELETE FROM portal_resumes WHERE id = ? AND user_id = ?", [row.id, row.user_id]);
  if (result.affectedRows === 1) await audit(row.user_id, row.version, "deleted");
}

export async function deleteResume(userId: number, id: number) {
  await destroy(await getResume(userId, id));
}

export async function deleteAllResumes(userId: number) {
  const rows = await listResumes(userId);
  for (const row of rows) await destroy(row);
  return rows.length;
}

/** Restaurar cria uma versão nova igual à antiga; o histórico não é reescrito. */
export async function restoreResume(userId: number, id: number) {
  const old = await getResume(userId, id);
  if (old.status !== "completed") throw new ResumeError("Só é possível restaurar uma versão processada.", 409);
  const bytes = await readResumeFile(old.stored_name);
  if (!bytes) throw new ResumeError("O arquivo dessa versão não foi encontrado.", 409);
  const newId = await createResume(userId, old.original_name, bytes, old.file_kind);
  await getAuthPool().execute(
    `UPDATE portal_resumes SET status = 'completed', extracted_text = ?, profile_json = ?, tips_json = ?, ai_score = ?,
            confirmed_json = ?, confirmed_at = ?, confirmed_revision = ?
     WHERE id = ? AND user_id = ?`,
    [old.extracted_text, old.profile_json, old.tips_json, old.ai_score, old.confirmed_json, old.confirmed_at, old.confirmed_revision, newId, userId],
  );
  await audit(userId, old.version, "restored");
  // A cópia de uma versão otimizada continua marcada como otimizada.
  if ((await optimizedVersions(userId)).has(old.version)) await markOptimized(userId, newId);
  return newId;
}

// ---------------------------------------------------------------- Fase 3.1

/** Versões cujo perfil foi otimizado (o arquivo continua o original). */
export async function optimizedVersions(userId: number) {
  const [rows] = await getAuthPool().execute<(RowDataPacket & { resume_version: number })[]>(
    "SELECT resume_version FROM portal_resume_audit WHERE user_id = ? AND action = 'optimized'",
    [userId],
  );
  return new Set(rows.map((row) => Number(row.resume_version)));
}

async function markOptimized(userId: number, id: number) {
  await audit(userId, (await getResume(userId, id)).version, "optimized");
}

/** Versão do próprio usuário que já foi confirmada; é a única que a 3.1 usa. */
export async function getConfirmedVersion(userId: number, id: number) {
  const row = await getResume(userId, id);
  const profile = parseJson<ResumeProfile>(row.confirmed_json);
  if (!profile) throw new ResumeError("Confirme seu currículo antes de continuar.", 409);
  return { row, profile };
}

/** Versão nova, já confirmada, com o mesmo arquivo; a anterior fica intacta. */
export async function createOptimizedVersion(userId: number, old: ResumeRow, profile: ResumeProfile) {
  const bytes = await readResumeFile(old.stored_name);
  if (!bytes) throw new ResumeError("O arquivo dessa versão não foi encontrado.", 409);
  const newId = await createResume(userId, old.original_name, bytes, old.file_kind);
  await getAuthPool().execute(
    `UPDATE portal_resumes SET status = 'completed', extracted_text = ?, profile_json = ?, tips_json = ?, ai_score = ?,
            confirmed_json = ?, confirmed_at = NOW(), confirmed_revision = 1
     WHERE id = ? AND user_id = ?`,
    [old.extracted_text, old.profile_json, old.tips_json, old.ai_score, JSON.stringify(profile), newId, userId],
  );
  await markOptimized(userId, newId);
  return newId;
}

/** Registro na exclusão da conta (os arquivos e linhas saem na rota da conta). */
export async function auditAccountDeletion(userId: number, versions: number[]) {
  try {
    for (const version of versions) await audit(userId, version, "account_deleted");
  } catch (error) {
    console.error("Resume audit failed:", error instanceof Error ? error.name : "UNKNOWN");
  }
}
