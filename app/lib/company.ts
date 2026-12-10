/**
 * Empresa e membros (servidor): consultas, transações e respostas de erro.
 * As regras puras (papéis, quem gerencia o quê, validação) estão em company-rules.ts.
 *
 * Toda mudança que mexe em membros trava a linha da empresa (SELECT ... FOR UPDATE) ANTES
 * de ler os vínculos, sempre nessa ordem, para duas operações simultâneas (por exemplo, o
 * dono e um membro excluindo a conta ao mesmo tempo) não se cruzarem nem travarem uma à outra.
 */
import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { NextResponse } from "next/server";

import { AuthConfigurationError, getAuthPool, getAuthUserActiveCondition, getSessionUser } from "./auth";
import {
  COMPANY_ROLE,
  COMPANY_STATUS,
  parseCompanyRole,
  pickNextOwner,
  type CompanyInput,
  type CompanyMembership,
  type CompanyRole,
} from "./company-rules";

export class CompanyError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "CompanyError";
  }
}

type Executor = Pick<PoolConnection, "execute">;
const asExecutor = (pool: Pool) => pool as unknown as Executor;

// ---- As tabelas existem? (migration aplicada). Sem elas o site segue como antes.
let setupCache: { at: number; ready: boolean } | null = null;
const READY_TTL_MS = 60_000;
const NOT_READY_TTL_MS = 5_000;

export async function companiesReady(): Promise<boolean> {
  if (setupCache && Date.now() - setupCache.at < (setupCache.ready ? READY_TTL_MS : NOT_READY_TTL_MS)) {
    return setupCache.ready;
  }
  const [rows] = await getAuthPool().query<(RowDataPacket & { total: number })[]>(
    `SELECT
       (SELECT COUNT(*) FROM information_schema.TABLES
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('companies', 'company_members', 'company_events'))
       + (SELECT COUNT(*) FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'employer_jobs' AND COLUMN_NAME = 'company_id') AS total`,
  );
  const ready = Number(rows[0]?.total) === 4;
  setupCache = { at: Date.now(), ready };
  return ready;
}

export function resetCompanySetup() {
  setupCache = null;
}

/** Quem pode usar as rotas de empresa: recrutador ou admin logado, com a migration aplicada. */
export async function requireCompanyUser(request: Request) {
  const user = await getSessionUser(request);
  if (!user) throw new CompanyError("Faça login para gerenciar sua empresa.", 401);
  if (!["recruiter", "admin"].includes(user.role || "")) {
    throw new CompanyError("Apenas recrutadores e administradores podem gerenciar empresas.", 403);
  }
  if (!(await companiesReady())) {
    throw new CompanyError("O cadastro de empresas ainda não está configurado. Tente novamente mais tarde.", 503);
  }
  return user;
}

export async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new CompanyError("Corpo JSON inválido.", 400);
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new CompanyError("Corpo JSON inválido.", 400);
  }
  return body as Record<string, unknown>;
}

// ---- Consultas
type MembershipRow = RowDataPacket & { company_id: number; role: string };

/** Vínculo da pessoa com a empresa; null se não houver (ou se as tabelas não existirem). */
export async function findMembership(userId: number, executor?: Executor): Promise<CompanyMembership | null> {
  if (!executor && !(await companiesReady())) return null;
  const [rows] = await (executor ?? asExecutor(getAuthPool())).execute<MembershipRow[]>(
    "SELECT company_id, role FROM company_members WHERE user_id = ? LIMIT 1",
    [userId],
  );
  const role = parseCompanyRole(rows[0]?.role);
  return rows[0] && role ? { company_id: Number(rows[0].company_id), role } : null;
}

type CompanyRow = RowDataPacket & {
  id: number;
  name: string;
  domain: string | null;
  description: string | null;
  status: string;
  created_at: Date | string;
  updated_at: Date | string;
};

const COMPANY_COLUMNS = "id, name, domain, description, status, created_at, updated_at";

function toPublicCompany(row: CompanyRow) {
  return {
    id: row.id,
    name: row.name,
    domain: row.domain,
    // O domínio não é verificado nesta versão (sem aprovação nem prova de posse).
    domain_verified: false,
    description: row.description ?? "",
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

/** Empresa da pessoa, o papel dela e os membros. E-mail dos membros só para o dono. */
export async function getCompanyView(userId: number) {
  const pool = getAuthPool();
  const membership = await findMembership(userId);
  if (!membership) return { company: null, role: null, members: [] };
  const [companyRows] = await pool.execute<CompanyRow[]>(
    `SELECT ${COMPANY_COLUMNS} FROM companies WHERE id = ? LIMIT 1`,
    [membership.company_id],
  );
  const company = companyRows[0];
  if (!company) return { company: null, role: null, members: [] };
  const [memberRows] = await pool.execute<(RowDataPacket & { user_id: number; role: string; created_at: Date | string; name: string; email: string })[]>(
    `SELECT cm.user_id, cm.role, cm.created_at, u.name, u.email
     FROM company_members cm JOIN users u ON u.id = cm.user_id
     WHERE cm.company_id = ?
     ORDER BY (cm.role = 'owner') DESC, cm.created_at ASC, cm.id ASC`,
    [membership.company_id],
  );
  const isOwner = membership.role === COMPANY_ROLE.owner;
  return {
    company: toPublicCompany(company),
    role: membership.role,
    members: memberRows.map((row) => ({
      user_id: row.user_id,
      name: row.name,
      role: row.role,
      joined_at: row.created_at,
      is_me: row.user_id === userId,
      ...(isOwner ? { email: row.email } : {}),
    })),
  };
}

// ---- Transações
async function inTransaction<T>(work: (connection: PoolConnection) => Promise<T>): Promise<T> {
  const connection = await getAuthPool().getConnection();
  try {
    await connection.beginTransaction();
    const result = await work(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback().catch(() => undefined);
    throw error;
  } finally {
    connection.release();
  }
}

/** Trava a linha da empresa. Sempre a primeira coisa de qualquer mudança de membros. */
export async function lockCompany(executor: Executor, companyId: number) {
  const [rows] = await executor.execute<CompanyRow[]>(
    `SELECT ${COMPANY_COLUMNS} FROM companies WHERE id = ? LIMIT 1 FOR UPDATE`,
    [companyId],
  );
  return rows[0] ?? null;
}

export async function recordCompanyEvent(
  executor: Executor,
  companyId: number,
  actorUserId: number | null,
  action: string,
  targetUserId: number | null = null,
) {
  await executor.execute(
    "INSERT INTO company_events (company_id, actor_user_id, action, target_user_id) VALUES (?, ?, ?, ?)",
    [companyId, actorUserId, action, targetUserId],
  );
}

function isDuplicateKey(error: unknown) {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ER_DUP_ENTRY";
}

/**
 * Tira a pessoa da empresa. As vagas da empresa que ela respondia passam ao novo
 * responsável NA MESMA TRANSAÇÃO (o acesso já não depende do user_id, só do vínculo).
 */
async function releaseMember(executor: Executor, companyId: number, userId: number, newResponsibleId: number) {
  await executor.execute("UPDATE employer_jobs SET user_id = ? WHERE company_id = ? AND user_id = ?", [
    newResponsibleId,
    companyId,
    userId,
  ]);
  await executor.execute("DELETE FROM company_members WHERE company_id = ? AND user_id = ?", [companyId, userId]);
}

async function currentOwnerId(executor: Executor, companyId: number) {
  const [rows] = await executor.execute<(RowDataPacket & { user_id: number })[]>(
    "SELECT user_id FROM company_members WHERE company_id = ? AND role = 'owner' LIMIT 1",
    [companyId],
  );
  if (!rows[0]) throw new Error("company_without_owner");
  return Number(rows[0].user_id);
}

/** Lê o vínculo da pessoa depois de travar a empresa dela; null se não tiver. */
async function lockOwnCompany(connection: PoolConnection, userId: number) {
  const first = await findMembership(userId, connection);
  if (!first) return null;
  await lockCompany(connection, first.company_id);
  // Relê com a empresa travada: o vínculo pode ter mudado enquanto esperava.
  const [rows] = await connection.execute<MembershipRow[]>(
    "SELECT company_id, role FROM company_members WHERE user_id = ? LIMIT 1 FOR UPDATE",
    [userId],
  );
  const role = parseCompanyRole(rows[0]?.role);
  if (!rows[0] || !role || Number(rows[0].company_id) !== first.company_id) return null;
  return { company_id: first.company_id, role } as CompanyMembership;
}

function requireOwner(membership: CompanyMembership | null): asserts membership is CompanyMembership {
  if (!membership) throw new CompanyError("Você ainda não tem uma empresa.", 404);
  if (membership.role !== COMPANY_ROLE.owner) {
    throw new CompanyError("Apenas o dono da empresa pode fazer isso.", 403);
  }
}

// ---- Operações
export async function createCompany(userId: number, input: CompanyInput) {
  try {
    await inTransaction(async (connection) => {
      const [existing] = await connection.execute<RowDataPacket[]>(
        "SELECT 1 FROM company_members WHERE user_id = ? LIMIT 1 FOR UPDATE",
        [userId],
      );
      if (existing.length > 0) throw new CompanyError("Você já pertence a uma empresa.", 409);
      const [result] = await connection.execute<ResultSetHeader>(
        "INSERT INTO companies (name, domain, description) VALUES (?, ?, ?)",
        [input.name, input.domain, input.description || null],
      );
      await connection.execute("INSERT INTO company_members (company_id, user_id, role) VALUES (?, ?, 'owner')", [
        result.insertId,
        userId,
      ]);
      await recordCompanyEvent(connection, result.insertId, userId, "create");
    });
  } catch (error) {
    if (isDuplicateKey(error)) throw new CompanyError("Você já pertence a uma empresa.", 409);
    throw error;
  }
}

export async function updateCompany(userId: number, build: (current: CompanyInput) => CompanyInput) {
  await inTransaction(async (connection) => {
    const membership = await lockOwnCompany(connection, userId);
    requireOwner(membership);
    const company = await lockCompany(connection, membership.company_id);
    if (!company) throw new CompanyError("Empresa não encontrada.", 404);
    const next = build({ name: company.name, domain: company.domain, description: company.description ?? "" });
    await connection.execute("UPDATE companies SET name = ?, domain = ?, description = ? WHERE id = ?", [
      next.name,
      next.domain,
      next.description || null,
      membership.company_id,
    ]);
    await recordCompanyEvent(connection, membership.company_id, userId, "update");
  });
}

export async function setCompanyStatus(userId: number, action: "deactivate" | "reactivate") {
  await inTransaction(async (connection) => {
    const membership = await lockOwnCompany(connection, userId);
    requireOwner(membership);
    const company = await lockCompany(connection, membership.company_id);
    if (!company) throw new CompanyError("Empresa não encontrada.", 404);
    const next = action === "deactivate" ? COMPANY_STATUS.inactive : COMPANY_STATUS.active;
    if (company.status === next) throw new CompanyError(`A empresa já está ${next}.`, 409);
    await connection.execute("UPDATE companies SET status = ? WHERE id = ?", [next, membership.company_id]);
    await recordCompanyEvent(connection, membership.company_id, userId, action);
  });
}

const GENERIC_ADD_FAILURE =
  "Não foi possível adicionar essa conta. Confira o e-mail: ela precisa existir, ser de recrutador e não pertencer a outra empresa.";

/** O dono adiciona uma conta que já existe (sem e-mail de convite). Toda falha tem a mesma resposta. */
export async function addMember(ownerId: number, rawEmail: unknown) {
  const email = typeof rawEmail === "string" ? rawEmail.trim().toLowerCase() : "";
  if (!email || email.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new CompanyError("Informe um e-mail válido.", 422);
  }
  const activeCondition = await getAuthUserActiveCondition();
  return inTransaction(async (connection) => {
    const membership = await lockOwnCompany(connection, ownerId);
    requireOwner(membership);
    const [users] = await connection.execute<(RowDataPacket & { id: number; name: string; role: string | null })[]>(
      `SELECT id, name, role FROM users WHERE email = ? AND ${activeCondition} LIMIT 1`,
      [email],
    );
    const target = users[0];
    if (!target || !["recruiter", "admin"].includes(target.role || "")) {
      throw new CompanyError(GENERIC_ADD_FAILURE, 404);
    }
    try {
      await connection.execute("INSERT INTO company_members (company_id, user_id, role) VALUES (?, ?, 'recruiter')", [
        membership.company_id,
        target.id,
      ]);
    } catch (error) {
      if (isDuplicateKey(error)) throw new CompanyError(GENERIC_ADD_FAILURE, 404);
      throw error;
    }
    await recordCompanyEvent(connection, membership.company_id, ownerId, "add", target.id);
    return { user_id: target.id, name: target.name, role: COMPANY_ROLE.recruiter as CompanyRole };
  });
}

export async function removeMember(ownerId: number, targetUserId: number) {
  await inTransaction(async (connection) => {
    const membership = await lockOwnCompany(connection, ownerId);
    requireOwner(membership);
    const [targets] = await connection.execute<MembershipRow[]>(
      "SELECT company_id, role FROM company_members WHERE company_id = ? AND user_id = ? LIMIT 1 FOR UPDATE",
      [membership.company_id, targetUserId],
    );
    if (!targets[0] || targets[0].role !== COMPANY_ROLE.recruiter) {
      throw new CompanyError("Membro não encontrado.", 404);
    }
    await releaseMember(connection, membership.company_id, targetUserId, ownerId);
    await recordCompanyEvent(connection, membership.company_id, ownerId, "remove", targetUserId);
  });
}

export async function leaveCompany(userId: number) {
  await inTransaction(async (connection) => {
    const membership = await lockOwnCompany(connection, userId);
    if (!membership) throw new CompanyError("Você não pertence a uma empresa.", 404);
    if (membership.role === COMPANY_ROLE.owner) {
      throw new CompanyError("O dono precisa transferir a titularidade da empresa antes de sair.", 409);
    }
    const ownerId = await currentOwnerId(connection, membership.company_id);
    await releaseMember(connection, membership.company_id, userId, ownerId);
    await recordCompanyEvent(connection, membership.company_id, userId, "leave", userId);
  });
}

export async function transferOwnership(ownerId: number, targetUserId: number) {
  await inTransaction(async (connection) => {
    const membership = await lockOwnCompany(connection, ownerId);
    requireOwner(membership);
    const [targets] = await connection.execute<MembershipRow[]>(
      "SELECT company_id, role FROM company_members WHERE company_id = ? AND user_id = ? LIMIT 1 FOR UPDATE",
      [membership.company_id, targetUserId],
    );
    if (!targets[0] || targets[0].role !== COMPANY_ROLE.recruiter) {
      throw new CompanyError("Escolha um recrutador da sua empresa.", 404);
    }
    await connection.execute("UPDATE company_members SET role = 'recruiter' WHERE company_id = ? AND user_id = ?", [
      membership.company_id,
      ownerId,
    ]);
    await connection.execute("UPDATE company_members SET role = 'owner' WHERE company_id = ? AND user_id = ?", [
      membership.company_id,
      targetUserId,
    ]);
    await recordCompanyEvent(connection, membership.company_id, ownerId, "transfer", targetUserId);
  });
}

/** Passa vagas AVULSAS do dono (as dele, sem empresa) para a empresa. O nome salvo em cada vaga não muda. */
export async function attachOwnJobs(ownerId: number, jobIds: number[]) {
  return inTransaction(async (connection) => {
    const membership = await lockOwnCompany(connection, ownerId);
    requireOwner(membership);
    if (jobIds.length === 0) return 0;
    const [result] = await connection.execute<ResultSetHeader>(
      `UPDATE employer_jobs SET company_id = ?
       WHERE user_id = ? AND company_id IS NULL AND id IN (${jobIds.map(() => "?").join(", ")})`,
      [membership.company_id, ownerId, ...jobIds],
    );
    if (result.affectedRows > 0) await recordCompanyEvent(connection, membership.company_id, ownerId, "attach");
    return result.affectedRows;
  });
}

/**
 * Exclusão de conta: resolve o vínculo ANTES de apagar o usuário, na mesma transação.
 * - recrutador: sai; as vagas da empresa que ele respondia passam ao dono;
 * - dono com outros membros: o membro mais antigo vira dono; vagas passam a ele;
 * - dono sozinho: a empresa é apagada de verdade, com as vagas dela, membros e registros.
 * As vagas avulsas dele não entram aqui: o ON DELETE CASCADE do usuário as apaga.
 */
export async function detachUserFromCompany(connection: PoolConnection, userId: number) {
  const membership = await lockOwnCompany(connection, userId);
  if (!membership) return { outcome: "none" as const };

  if (membership.role === COMPANY_ROLE.owner) {
    const [rows] = await connection.execute<(RowDataPacket & { id: number; user_id: number; joined_at: number })[]>(
      "SELECT id, user_id, UNIX_TIMESTAMP(created_at) AS joined_at FROM company_members WHERE company_id = ? FOR UPDATE",
      [membership.company_id],
    );
    const next = pickNextOwner(
      rows.map((row) => ({ id: Number(row.id), user_id: Number(row.user_id), joined_at: Number(row.joined_at) })),
      userId,
    );
    if (!next) {
      await connection.execute("DELETE FROM companies WHERE id = ?", [membership.company_id]);
      return { outcome: "company_deleted" as const };
    }
    await connection.execute("UPDATE company_members SET role = 'owner' WHERE company_id = ? AND user_id = ?", [
      membership.company_id,
      next.user_id,
    ]);
    await releaseMember(connection, membership.company_id, userId, next.user_id);
    await recordCompanyEvent(connection, membership.company_id, userId, "transfer", next.user_id);
    return { outcome: "ownership_moved" as const };
  }

  const ownerId = await currentOwnerId(connection, membership.company_id);
  await releaseMember(connection, membership.company_id, userId, ownerId);
  await recordCompanyEvent(connection, membership.company_id, userId, "leave", userId);
  return { outcome: "left" as const };
}

// ---- Respostas de erro
function safeErrorCode(error: unknown) {
  if (typeof error === "object" && error !== null && "code" in error && typeof error.code === "string" && /^[A-Z0-9_]+$/.test(error.code)) {
    return error.code;
  }
  return "UNKNOWN";
}

export function companyErrorResponse(error: unknown) {
  const headers = { "Cache-Control": "no-store" };
  if (error instanceof CompanyError) {
    return NextResponse.json({ message: error.message }, { status: error.status, headers });
  }
  if (error instanceof AuthConfigurationError) {
    return NextResponse.json({ message: "O serviço de empresas não está configurado." }, { status: 503, headers });
  }
  console.error("Company API failed:", safeErrorCode(error));
  return NextResponse.json({ message: "Não foi possível concluir a solicitação. Tente novamente." }, { status: 500, headers });
}
