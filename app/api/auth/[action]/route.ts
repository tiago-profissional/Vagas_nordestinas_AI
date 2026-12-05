import { createHash, randomBytes } from "node:crypto";
import { createTransport } from "nodemailer";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { NextResponse } from "next/server";

import {
  assertSessionConfiguration,
  authUserHasColumn,
  AUTH_SESSION_COOKIE,
  AuthConfigurationError,
  createSessionToken,
  getAuthPool,
  getAuthUserActiveCondition,
  getAuthUserSelectColumns,
  getSessionUser,
  hashPassword,
  passwordResetHash,
  sessionCookieOptions,
  toProfileData,
  toPublicUser,
  verifyPassword,
  type AuthUserRow,
} from "../../../lib/auth";
import {
  consumeRateLimit,
  getClientIp,
  tooManyRequestsResponse,
} from "../../../lib/rate-limit";
import { verifyTurnstile } from "../../../lib/turnstile";
import {
  parseLanguages,
  serializeLanguages,
  validateLanguages,
  validateSalary,
  validateSeniority,
} from "../../../lib/profile-extras";

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

function limited(key: string, limit: number, windowMs: number) {
  const result = consumeRateLimit(key, limit, windowMs);
  return result.allowed ? null : tooManyRequestsResponse(result.retryAfterSeconds);
}

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{ action: string }>;
};

type UserEmailRow = RowDataPacket & {
  id: number;
  email: string;
};

function jsonResponse(
  body: Record<string, unknown>,
  status = 200,
) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function clearSessionCookie(response: NextResponse) {
  const options = sessionCookieOptions();
  response.cookies.set(AUTH_SESSION_COOKIE, "", { ...options, maxAge: 0 });
  response.cookies.set("vn_token", "", { ...options, maxAge: 0 });
}

function setSessionCookie(response: NextResponse, user: AuthUserRow) {
  response.cookies.set(
    AUTH_SESSION_COOKIE,
    createSessionToken(user),
    sessionCookieOptions(),
  );
  response.cookies.set("vn_token", "", {
    ...sessionCookieOptions(),
    maxAge: 0,
  });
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

function logFailure(error: unknown) {
  if (error instanceof AuthConfigurationError) return;
  console.error("Next authentication handler failed:", safeErrorCode(error));
}

function failureResponse(error: unknown) {
  logFailure(error);
  const status = error instanceof AuthConfigurationError ? 503 : 500;
  return jsonResponse(
    { message: "Não foi possível concluir a solicitação. Tente novamente." },
    status,
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function readJson(request: Request) {
  try {
    const body: unknown = await request.json();
    return isRecord(body) ? body : null;
  } catch {
    return null;
  }
}

function normalizeEmail(value: unknown) {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  if (
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    return null;
  }
  return email;
}

function getMailer() {
  const host = process.env.SMTP_HOST?.trim();
  const port = Number(process.env.SMTP_PORT);
  const from = process.env.SMTP_FROM?.trim();
  const user = process.env.SMTP_USER?.trim();
  const password = process.env.SMTP_PASSWORD;

  if (
    !host ||
    !from ||
    !process.env.SMTP_PORT ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    Boolean(user) !== Boolean(password)
  ) {
    throw new AuthConfigurationError();
  }

  return {
    from,
    transporter: createTransport({
      host,
      port,
      secure: process.env.SMTP_SECURE
        ? /^(1|true|yes)$/i.test(process.env.SMTP_SECURE.trim())
        : port === 465,
      ...(user && password ? { auth: { user, pass: password } } : {}),
    }),
  };
}

function getResetUrl(token: string) {
  // Nunca usa Host/X-Forwarded-Host da requisição (host header injection).
  const baseUrl =
    process.env.APP_URL?.trim() || process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (!baseUrl) {
    throw new AuthConfigurationError();
  }
  let url: URL;
  try {
    url = new URL("/portal/reset-password", baseUrl);
  } catch {
    throw new AuthConfigurationError();
  }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new AuthConfigurationError();
  }
  url.searchParams.set("token", token);
  return url.toString();
}

async function handleSession(request: Request) {
  const user = await getSessionUser(request);
  if (!user) {
    const response = jsonResponse(
      { message: "Sessão inválida ou expirada." },
      401,
    );
    clearSessionCookie(response);
    return response;
  }
  return jsonResponse({
    success: true,
    user: toPublicUser(user),
    data: toProfileData(user),
  });
}

async function handleLogin(request: Request) {
  const body = await readJson(request);
  const email = normalizeEmail(body?.email);
  const password = body?.password;
  if (!email || typeof password !== "string" || password.length === 0) {
    return jsonResponse({ message: "Informe e-mail e senha válidos." }, 400);
  }

  const ip = getClientIp(request);
  const blocked =
    limited(`login:${ip}:${email}`, 5, 15 * MINUTE_MS) ??
    limited(`login-ip:${ip}`, 50, 15 * MINUTE_MS);
  if (blocked) return blocked;

  assertSessionConfiguration();
  const pool = getAuthPool();
  const userColumns = await getAuthUserSelectColumns();
  const activeCondition = await getAuthUserActiveCondition();
  const [users] = await pool.execute<AuthUserRow[]>(
    `SELECT ${userColumns}
     FROM users
     WHERE email = ? AND ${activeCondition}
     LIMIT 1`,
    [email],
  );
  const user = users[0];
  if (!user || !(await verifyPassword(password, user.password))) {
    return jsonResponse(
      { message: "E-mail ou senha inválidos." },
      401,
    );
  }

  const response = jsonResponse({
    success: true,
    user: toPublicUser(user),
  });
  setSessionCookie(response, user);
  return response;
}

async function handleRegister(request: Request) {
  const body = await readJson(request);
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const email = normalizeEmail(body?.email);
  const password = body?.password;
  const confirmPassword = body?.confirmPassword;

  const ip = getClientIp(request);
  const blocked = limited(`register:${ip}`, 5, HOUR_MS);
  if (blocked) return blocked;
  if (!(await verifyTurnstile(body?.turnstileToken, ip))) {
    return jsonResponse({ message: "Falha na verificação anti-robô." }, 400);
  }

  if (!name || name.length > 120 || !email) {
    return jsonResponse({ message: "Informe nome e e-mail válidos." }, 422);
  }
  if (
    typeof password !== "string" ||
    Buffer.byteLength(password, "utf8") < 8 ||
    Buffer.byteLength(password, "utf8") > 72
  ) {
    return jsonResponse(
      { message: "A senha deve ter entre 8 e 72 bytes." },
      422,
    );
  }
  if (password !== confirmPassword) {
    return jsonResponse(
      { message: "As senhas informadas não coincidem." },
      422,
    );
  }

  assertSessionConfiguration();
  const passwordHash = await hashPassword(password);
  const pool = getAuthPool();
  let userId: number;
  try {
    const [result] = await pool.execute<ResultSetHeader>(
      "INSERT INTO users (name, email, password) VALUES (?, ?, ?)",
      [name, email, passwordHash],
    );
    userId = result.insertId;
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "ER_DUP_ENTRY"
    ) {
      return jsonResponse(
        { message: "Este e-mail já está cadastrado." },
        409,
      );
    }
    throw error;
  }

  const userColumns = await getAuthUserSelectColumns();
  const activeCondition = await getAuthUserActiveCondition();
  const [users] = await pool.execute<AuthUserRow[]>(
    `SELECT ${userColumns}
     FROM users
     WHERE id = ? AND ${activeCondition}
     LIMIT 1`,
    [userId],
  );
  const user = users[0];
  if (!user) {
    return jsonResponse(
      { message: "Não foi possível criar a conta." },
      500,
    );
  }

  const response = jsonResponse(
    { success: true, user: toPublicUser(user) },
    201,
  );
  setSessionCookie(response, user);
  return response;
}

async function createPasswordReset(
  email: string,
  tokenHash: string,
) {
  const pool = getAuthPool();
  const activeCondition = await getAuthUserActiveCondition();
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [users] = await connection.execute<UserEmailRow[]>(
      `SELECT id, email FROM users
       WHERE email = ? AND ${activeCondition}
       LIMIT 1 FOR UPDATE`,
      [email],
    );
    const user = users[0];
    if (!user) {
      await connection.commit();
      return null;
    }

    await connection.execute(
      "DELETE FROM password_resets WHERE user_id = ?",
      [user.id],
    );
    await connection.execute(
      `INSERT INTO password_resets (user_id, token_hash, expires_at)
       VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 30 MINUTE))`,
      [user.id, tokenHash],
    );
    await connection.commit();
    return user.email;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function handleForgotPassword(request: Request) {
  const body = await readJson(request);
  const email = normalizeEmail(body?.email);
  if (!email) {
    return jsonResponse({ message: "Informe um e-mail válido." }, 400);
  }

  const ip = getClientIp(request);
  const blocked =
    limited(`forgot:${ip}`, 3, HOUR_MS) ??
    limited(`forgot-email:${email}`, 3, HOUR_MS);
  if (blocked) return blocked;
  if (!(await verifyTurnstile(body?.turnstileToken, ip))) {
    return jsonResponse({ message: "Falha na verificação anti-robô." }, 400);
  }

  const mailer = getMailer();
  const token = randomBytes(32).toString("hex");
  const tokenHash = passwordResetHash(token);
  const recipient = await createPasswordReset(email, tokenHash);

  if (recipient) {
    try {
      const resetUrl = getResetUrl(token);
      await mailer.transporter.sendMail({
        from: mailer.from,
        to: recipient,
        subject: "Recuperação de senha - Vagas Nordestinas",
        text: `Recebemos uma solicitação para redefinir sua senha.\n\nAcesse este link em até 30 minutos:\n${resetUrl}\n\nSe você não solicitou a alteração, ignore este e-mail.`,
      });
    } catch (error) {
      logFailure(error);
      try {
        await getAuthPool().execute(
          "DELETE FROM password_resets WHERE token_hash = ?",
          [tokenHash],
        );
      } catch (cleanupError) {
        logFailure(cleanupError);
      }
      // Resposta idêntica exista ou não o e-mail (evita enumeração por erro).
    }
  }

  return jsonResponse({
    success: true,
    message: "Se o e-mail estiver cadastrado, você receberá as instruções de recuperação.",
  });
}

async function handleResetPassword(request: Request) {
  const body = await readJson(request);
  const token = body?.token;
  const password = body?.password;
  const passwordConfirm = body?.passwordConfirm;

  if (typeof token !== "string" || !/^[a-f0-9]{64}$/i.test(token)) {
    return jsonResponse(
      { message: "Token inválido ou expirado." },
      400,
    );
  }
  if (
    typeof password !== "string" ||
    Buffer.byteLength(password, "utf8") < 8 ||
    Buffer.byteLength(password, "utf8") > 72
  ) {
    return jsonResponse(
      { message: "A senha deve ter entre 8 e 72 bytes." },
      400,
    );
  }
  if (password !== passwordConfirm) {
    return jsonResponse(
      { message: "As senhas informadas não coincidem." },
      400,
    );
  }

  const pool = getAuthPool();
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [resets] = await connection.execute<
      (RowDataPacket & { user_id: number })[]
    >(
      `SELECT user_id FROM password_resets
       WHERE token_hash = ?
         AND expires_at > UTC_TIMESTAMP()
         AND used_at IS NULL
       LIMIT 1 FOR UPDATE`,
      [passwordResetHash(token)],
    );
    const reset = resets[0];
    if (!reset) {
      await connection.rollback();
      return jsonResponse(
        { message: "Token inválido ou expirado." },
        400,
      );
    }

    const passwordHash = await hashPassword(password);
    const activeCondition = await getAuthUserActiveCondition();
    const hasUpdatedAt = await authUserHasColumn("updated_at");
    const [updated] = await connection.execute<ResultSetHeader>(
      `UPDATE users SET password = ?${hasUpdatedAt ? ", updated_at = CURRENT_TIMESTAMP" : ""}
       WHERE id = ? AND ${activeCondition}`,
      [passwordHash, reset.user_id],
    );
    if (updated.affectedRows !== 1) {
      await connection.rollback();
      return jsonResponse(
        { message: "Token inválido ou expirado." },
        400,
      );
    }

    await connection.execute(
      `UPDATE password_resets SET used_at = UTC_TIMESTAMP()
       WHERE user_id = ? AND used_at IS NULL`,
      [reset.user_id],
    );
    await connection.commit();

    const response = jsonResponse({
      success: true,
      message: "Senha redefinida com sucesso.",
    });
    clearSessionCookie(response);
    return response;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

function readSkills(value: unknown, fallback: string | null) {
  const skillsValue = value === undefined ? fallback : value;
  if (skillsValue === null || skillsValue === "") return [];
  let values: unknown;
  if (Array.isArray(skillsValue)) {
    values = skillsValue;
  } else if (typeof skillsValue === "string") {
    try {
      const parsed: unknown = JSON.parse(skillsValue);
      values = Array.isArray(parsed) ? parsed : skillsValue.split(",");
    } catch {
      values = skillsValue.split(",");
    }
  } else {
    values = null;
  }
  if (!Array.isArray(values)) {
    return null;
  }
  const stringValues = values.filter(
    (skill): skill is string => typeof skill === "string",
  );
  if (stringValues.length !== values.length) return null;
  const skills = [
    ...new Set(stringValues.map((skill) => skill.trim()).filter(Boolean)),
  ];
  if (skills.length > 30 || skills.some((skill) => skill.length > 40)) {
    return null;
  }
  return skills;
}

function readOptionalString(
  value: unknown,
  fallback: string | null,
  maxLength: number,
) {
  const candidate = value === undefined ? fallback : value;
  if (candidate === null || candidate === "") return null;
  if (typeof candidate !== "string") return undefined;
  const trimmed = candidate.trim();
  if (trimmed.length > maxLength) return undefined;
  return trimmed || null;
}

function readEnum(
  value: unknown,
  fallback: string | null,
  allowed: string[],
) {
  const candidate = value === undefined ? fallback : value;
  if (candidate === null || candidate === "") return null;
  return typeof candidate === "string" && allowed.includes(candidate)
    ? candidate
    : undefined;
}

function isValidDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

async function handleProfileUpdate(request: Request) {
  const user = await getSessionUser(request);
  if (!user) {
    const response = jsonResponse(
      { message: "Sessão inválida ou expirada." },
      401,
    );
    clearSessionCookie(response);
    return response;
  }

  const body = await readJson(request);
  if (!body) {
    return jsonResponse({ message: "Corpo JSON inválido." }, 400);
  }
  const personal = isRecord(body.personal_data) ? body.personal_data : {};
  const professional = isRecord(body.professional_preferences)
    ? body.professional_preferences
    : {};

  const name = readOptionalString(personal.name, user.name, 120);
  const email = normalizeEmail(
    personal.email === undefined ? user.email : personal.email,
  );
  const phone = readOptionalString(personal.phone, user.phone, 30);
  const city = readOptionalString(personal.city, user.city, 100);
  const state = readOptionalString(personal.state, user.state, 100);
  const bio = readOptionalString(personal.bio, user.bio, 5000);
  const desiredRole = readOptionalString(
    professional.desired_role,
    user.desired_role,
    255,
  );
  const workModel = readEnum(
    professional.work_model,
    user.work_model,
    ["Remoto", "Híbrido", "Presencial"],
  );
  const contractType = readEnum(
    professional.contract_type,
    user.contract_type,
    ["CLT", "PJ", "CLT ou PJ"],
  );
  const availability = readEnum(
    professional.availability,
    user.availability,
    ["Imediata", "15 dias", "30 dias", "A combinar"],
  );
  const skills = readSkills(professional.skills, user.skills);
  // Card #77: campos ausentes no corpo mantêm o valor atual.
  const languages =
    professional.languages === undefined
      ? parseLanguages(user.languages)
      : validateLanguages(professional.languages);
  const seniority =
    professional.seniority === undefined
      ? user.seniority ?? null
      : validateSeniority(professional.seniority);
  const salary = validateSalary(
    professional.salary_min === undefined ? user.salary_expectation : professional.salary_min,
    professional.salary_max === undefined ? user.salary_expectation_max : professional.salary_max,
    professional.salary_currency === undefined ? user.salary_currency : professional.salary_currency,
  );
  if (languages === null || seniority === undefined) {
    return jsonResponse({ message: "Idioma ou senioridade inválidos." }, 422);
  }
  if (!salary.ok) {
    return jsonResponse({ message: salary.message }, 422);
  }
  const fallbackBirthDate =
    user.birth_date instanceof Date
      ? user.birth_date.toISOString().slice(0, 10)
      : user.birth_date;
  const birthDateValue =
    personal.birth_date === undefined ? fallbackBirthDate : personal.birth_date;
  const birthDate =
    birthDateValue === null || birthDateValue === ""
      ? null
      : typeof birthDateValue === "string" && isValidDate(birthDateValue)
        ? birthDateValue
        : undefined;

  if (
    !name ||
    !email ||
    phone === undefined ||
    city === undefined ||
    state === undefined ||
    bio === undefined ||
    desiredRole === undefined ||
    workModel === undefined ||
    contractType === undefined ||
    availability === undefined ||
    skills === null ||
    birthDate === undefined
  ) {
    return jsonResponse(
      { message: "Um ou mais campos do perfil são inválidos." },
      422,
    );
  }

  const optionalUpdates = [
    ["phone", phone],
    ["city", city],
    ["state", state],
    ["bio", bio],
    ["birth_date", birthDate],
    ["desired_role", desiredRole],
    ["work_model", workModel],
    ["contract_type", contractType],
    ["availability", availability],
    ["skills", JSON.stringify(skills)],
    ["languages", serializeLanguages(languages)],
    ["seniority", seniority],
    ["salary_expectation", salary.value.min],
    ["salary_expectation_max", salary.value.max],
    ["salary_currency", salary.value.currency],
  ] as const;
  const optionalColumns = await Promise.all(
    optionalUpdates.map(([column]) => authUserHasColumn(column)),
  );
  if (
    optionalUpdates.some(
      ([column, value], index) =>
        !optionalColumns[index] &&
        value !== null &&
        value !== "" &&
        !(column === "skills" && value === "[]"),
    )
  ) {
    return jsonResponse(
      { message: "O banco atual não permite armazenar um ou mais campos do perfil." },
      503,
    );
  }

  const assignments = ["name = ?", "email = ?"];
  const profileValues: (string | number | null)[] = [name, email];
  optionalUpdates.forEach(([column, value], index) => {
    if (optionalColumns[index]) {
      assignments.push(`${column} = ?`);
      profileValues.push(value);
    }
  });
  const hasUpdatedAt = await authUserHasColumn("updated_at");
  if (hasUpdatedAt) assignments.push("updated_at = CURRENT_TIMESTAMP");
  profileValues.push(user.id);

  const pool = getAuthPool();
  const activeCondition = await getAuthUserActiveCondition();
  const [emailRows] = await pool.execute<RowDataPacket[]>(
    `SELECT id FROM users
     WHERE email = ? AND id <> ? AND ${activeCondition}
     LIMIT 1`,
    [email, user.id],
  );
  if (emailRows.length > 0) {
    return jsonResponse(
      { message: "Este e-mail já está em uso." },
      409,
    );
  }

  await pool.execute(
    `UPDATE users
     SET ${assignments.join(", ")}
     WHERE id = ? AND ${activeCondition}`,
    profileValues,
  );

  const userColumns = await getAuthUserSelectColumns();
  const updatedUserCondition = await getAuthUserActiveCondition();
  const [updatedUsers] = await pool.execute<AuthUserRow[]>(
    `SELECT ${userColumns}
     FROM users
     WHERE id = ? AND ${updatedUserCondition}
     LIMIT 1`,
    [user.id],
  );
  const updatedUser = updatedUsers[0];
  if (!updatedUser) {
    return jsonResponse(
      { message: "Não foi possível carregar o perfil atualizado." },
      500,
    );
  }

  return jsonResponse({
    success: true,
    data: toProfileData(updatedUser),
  });
}

export async function GET(request: Request, context: RouteContext) {
  const { action } = await context.params;
  if (action !== "session") {
    return jsonResponse({ message: "Rota não encontrada." }, 404);
  }

  try {
    return await handleSession(request);
  } catch (error) {
    return failureResponse(error);
  }
}

export async function POST(request: Request, context: RouteContext) {
  const { action } = await context.params;
  if (action === "logout") {
    const response = jsonResponse({ success: true });
    clearSessionCookie(response);
    return response;
  }

  try {
    if (action === "login") return await handleLogin(request);
    if (action === "register") return await handleRegister(request);
    if (action === "forgot-password") return await handleForgotPassword(request);
    if (action === "reset-password") return await handleResetPassword(request);
    return jsonResponse({ message: "Rota não encontrada." }, 404);
  } catch (error) {
    return failureResponse(error);
  }
}

export async function PUT(request: Request, context: RouteContext) {
  const { action } = await context.params;
  if (action !== "profile") {
    return jsonResponse({ message: "Rota não encontrada." }, 404);
  }

  try {
    return await handleProfileUpdate(request);
  } catch (error) {
    return failureResponse(error);
  }
}
