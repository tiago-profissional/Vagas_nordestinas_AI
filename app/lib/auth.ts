import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import {
  createPool,
  type Pool,
  type PoolOptions,
  type RowDataPacket,
} from "mysql2/promise";
import bcrypt from "bcryptjs";
import { parseLanguages } from "./profile-extras";

export const AUTH_SESSION_COOKIE = "vn_next_session";
export const AUTH_SESSION_MAX_AGE = 60 * 60 * 24 * 7;

export class AuthConfigurationError extends Error {
  constructor() {
    super("A autenticação não está configurada.");
    this.name = "AuthConfigurationError";
  }
}

export type AuthUserRow = RowDataPacket & {
  id: number;
  name: string;
  email: string;
  password: string;
  role: string | null;
  avatar_url: string | null;
  phone: string | null;
  city: string | null;
  state: string | null;
  bio: string | null;
  birth_date: Date | string | null;
  desired_role: string | null;
  work_model: string | null;
  contract_type: string | null;
  availability: string | null;
  skills: string | null;
  languages: string | null;
  seniority: string | null;
  salary_expectation: number | null;
  salary_expectation_max: number | null;
  salary_currency: string | null;
  allow_recruiters: number | boolean | null;
  email_recommendations: number | boolean | null;
};

type SessionClaims = {
  sub: number;
  exp: number;
  version: string;
};

type GlobalWithAuthPool = typeof globalThis & {
  nextAuthPool?: Pool;
  nextAuthUserColumns?: Promise<Set<string>>;
};

const globalWithAuthPool = globalThis as GlobalWithAuthPool;
const OPTIONAL_AUTH_USER_COLUMNS = [
  "role",
  "avatar_url",
  "phone",
  "city",
  "state",
  "bio",
  "birth_date",
  "desired_role",
  "work_model",
  "contract_type",
  "availability",
  "skills",
  "languages",
  "seniority",
  "salary_expectation",
  "salary_expectation_max",
  "salary_currency",
  "allow_recruiters",
  "email_recommendations",
  "deleted_at",
  "updated_at",
] as const;

function getSessionSecret() {
  const secret = process.env.AUTH_SESSION_SECRET;
  if (!secret || Buffer.byteLength(secret, "utf8") < 32) {
    throw new AuthConfigurationError();
  }
  return secret;
}

export function assertSessionConfiguration() {
  getSessionSecret();
}

export function getAuthPool() {
  if (globalWithAuthPool.nextAuthPool) return globalWithAuthPool.nextAuthPool;

  const host = process.env.DB_HOST?.trim();
  const database = process.env.DB_NAME?.trim();
  const user = process.env.DB_USER?.trim();
  const password = process.env.DB_PASSWORD;
  const port = Number(process.env.DB_PORT);

  if (!host || !database || !user || !password || !process.env.DB_PORT) {
    throw new AuthConfigurationError();
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new AuthConfigurationError();
  }

  // Aceita DB_SSL e o nome alternativo DB_USE_SSL.
  const sslEnabled = /^(1|true|yes)$/i.test(
    (process.env.DB_SSL ?? process.env.DB_USE_SSL)?.trim() || "",
  );
  const sslCa = process.env.DB_SSL_CA?.trim();
  const options: PoolOptions = {
    host,
    port,
    database,
    user,
    password,
    waitForConnections: true,
    connectionLimit: 5,
    connectTimeout: 5000,
    timezone: "Z",
    ...(sslEnabled
      ? { ssl: { ...(sslCa ? { ca: sslCa } : {}), rejectUnauthorized: true } }
      : {}),
  };

  globalWithAuthPool.nextAuthPool = createPool(options);
  return globalWithAuthPool.nextAuthPool;
}

async function getAuthUserColumns() {
  if (!globalWithAuthPool.nextAuthUserColumns) {
    globalWithAuthPool.nextAuthUserColumns = getAuthPool()
      .execute<RowDataPacket[]>(
        `SELECT COLUMN_NAME
         FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE()
           AND TABLE_NAME = 'users'
           AND COLUMN_NAME IN (${OPTIONAL_AUTH_USER_COLUMNS.map(() => "?").join(", ")})`,
        [...OPTIONAL_AUTH_USER_COLUMNS],
      )
      .then(([columns]) => new Set(columns.map((column) => String(column.COLUMN_NAME))));
  }

  try {
    return await globalWithAuthPool.nextAuthUserColumns;
  } catch (error) {
    globalWithAuthPool.nextAuthUserColumns = undefined;
    throw error;
  }
}

export async function authUserHasColumn(
  column: (typeof OPTIONAL_AUTH_USER_COLUMNS)[number],
) {
  return (await getAuthUserColumns()).has(column);
}

export async function authUserHasBioColumn() {
  return authUserHasColumn("bio");
}

export async function getAuthUserActiveCondition() {
  return (await authUserHasColumn("deleted_at"))
    ? "deleted_at IS NULL"
    : "1 = 1";
}

export async function getAuthUserSelectColumns() {
  const columns = await getAuthUserColumns();
  const optionalColumns = OPTIONAL_AUTH_USER_COLUMNS
    .filter((column) => column !== "deleted_at" && column !== "updated_at")
    .map((column) => columns.has(column) ? column : `NULL AS ${column}`);
  return `id, name, email, password, ${optionalColumns.join(", ")}`;
}

function sessionVersion(passwordHash: string) {
  return createHmac("sha256", getSessionSecret())
    .update(`session-version:${passwordHash}`)
    .digest("base64url");
}

export function createSessionToken(user: Pick<AuthUserRow, "id" | "password">) {
  const payload: SessionClaims = {
    sub: user.id,
    exp: Math.floor(Date.now() / 1000) + AUTH_SESSION_MAX_AGE,
    version: sessionVersion(user.password),
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = createHmac("sha256", getSessionSecret())
    .update(encodedPayload)
    .digest("base64url");
  return `${encodedPayload}.${signature}`;
}

function constantTimeEqual(left: string, right: string) {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return (
    leftBuffer.length === rightBuffer.length &&
    timingSafeEqual(leftBuffer, rightBuffer)
  );
}

function decodeSessionToken(token: string): SessionClaims | null {
  const [encodedPayload, signature, extra] = token.split(".");
  if (!encodedPayload || !signature || extra) return null;

  const expectedSignature = createHmac("sha256", getSessionSecret())
    .update(encodedPayload)
    .digest("base64url");
  if (!constantTimeEqual(signature, expectedSignature)) return null;

  try {
    const payload: unknown = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8"),
    );
    if (
      typeof payload !== "object" ||
      payload === null ||
      !("sub" in payload) ||
      !("exp" in payload) ||
      !("version" in payload) ||
      typeof payload.sub !== "number" ||
      !Number.isSafeInteger(payload.sub) ||
      payload.sub < 1 ||
      typeof payload.exp !== "number" ||
      payload.exp <= Math.floor(Date.now() / 1000) ||
      typeof payload.version !== "string"
    ) {
      return null;
    }
    return payload as SessionClaims;
  } catch {
    return null;
  }
}

function readSessionCookie(request: Request) {
  const cookie = request.headers
    .get("cookie")
    ?.split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith(`${AUTH_SESSION_COOKIE}=`));
  if (!cookie) return null;

  try {
    return decodeURIComponent(cookie.slice(AUTH_SESSION_COOKIE.length + 1));
  } catch {
    return null;
  }
}

export async function getSessionUser(request: Request) {
  const token = readSessionCookie(request);
  if (!token) return null;

  const claims = decodeSessionToken(token);
  if (!claims) return null;

  const pool = getAuthPool();
  const userColumns = await getAuthUserSelectColumns();
  const activeCondition = await getAuthUserActiveCondition();
  const [users] = await pool.execute<AuthUserRow[]>(
    `SELECT ${userColumns}
     FROM users
     WHERE id = ? AND ${activeCondition}
     LIMIT 1`,
    [claims.sub],
  );
  const user = users[0];
  if (!user || !constantTimeEqual(claims.version, sessionVersion(user.password))) {
    return null;
  }
  return user;
}

export function toPublicUser(user: AuthUserRow) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role || "user",
    avatar_url: user.avatar_url,
  };
}

function parseSkills(value: string | null) {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed)
      ? parsed.filter((skill): skill is string => typeof skill === "string")
      : [];
  } catch {
    return value.split(",").map((skill) => skill.trim()).filter(Boolean);
  }
}

function dateValue(value: Date | string | null) {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

export function toProfileData(user: AuthUserRow) {
  const skills = parseSkills(user.skills);
  let completion = 0;

  for (const field of [
    user.name,
    user.email,
    user.phone,
    user.city,
    user.state,
    user.birth_date,
    user.desired_role,
    user.avatar_url,
  ]) {
    if (field) completion += 10;
  }
  for (const field of [user.work_model, user.contract_type, user.availability]) {
    if (field) completion += 5;
  }
  if (skills.length > 0) completion += 5;
  completion = Math.min(100, completion);

  return {
    personal_data: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role || "user",
      phone: user.phone || "",
      city: user.city || "",
      state: user.state || "",
      bio: user.bio || "",
      birth_date: dateValue(user.birth_date),
      avatar_url: user.avatar_url,
    },
    professional_preferences: {
      desired_role: user.desired_role || "",
      work_model: user.work_model || "",
      contract_type: user.contract_type || "",
      availability: user.availability || "",
      skills,
      // Card #77: só o próprio dono recebe estes dados (rota de sessão/perfil).
      languages: parseLanguages(user.languages),
      seniority: user.seniority || "",
      salary_min: user.salary_expectation ?? null,
      salary_max: user.salary_expectation_max ?? null,
      salary_currency: user.salary_currency || "BRL",
    },
    account_privacy: {
      allow_recruiters: Boolean(user.allow_recruiters),
      email_recommendations: Boolean(user.email_recommendations),
    },
    profile_completion: completion,
    meta: { profile_completion_percentage: completion },
  };
}

export async function hashPassword(password: string) {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, passwordHash: string) {
  return bcrypt.compare(password, passwordHash);
}

export function passwordResetHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: AUTH_SESSION_MAX_AGE,
  };
}
