import { randomBytes } from "node:crypto";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";

import {
  getAuthPool,
  getAuthUserActiveCondition,
  getAuthUserSelectColumns,
  hashPassword,
  type AuthUserRow,
} from "./auth";
import type { OAuthIdentity, OAuthProvider } from "./oauth";

export async function findAuthUserById(userId: number) {
  const columns = await getAuthUserSelectColumns();
  const active = await getAuthUserActiveCondition();
  const [rows] = await getAuthPool().execute<AuthUserRow[]>(
    `SELECT ${columns} FROM users WHERE id = ? AND ${active} LIMIT 1`,
    [userId],
  );
  return rows[0] ?? null;
}

export async function findLinkedUserId(provider: OAuthProvider, providerUserId: string) {
  const [rows] = await getAuthPool().execute<(RowDataPacket & { user_id: number })[]>(
    "SELECT user_id FROM portal_oauth_accounts WHERE provider = ? AND provider_user_id = ? LIMIT 1",
    [provider, providerUserId],
  );
  return rows[0]?.user_id ?? null;
}

export async function listLinkedProviders(userId: number) {
  const [rows] = await getAuthPool().execute<(RowDataPacket & { provider: string })[]>(
    "SELECT provider FROM portal_oauth_accounts WHERE user_id = ?",
    [userId],
  );
  return rows.map((row) => row.provider);
}

/** Inclui contas desativadas: o e-mail continua ocupado. */
export async function isEmailTaken(email: string) {
  const [rows] = await getAuthPool().execute<RowDataPacket[]>(
    "SELECT id FROM users WHERE email = ? LIMIT 1",
    [email],
  );
  return rows.length > 0;
}

export async function linkAccount(userId: number, provider: OAuthProvider, identity: OAuthIdentity) {
  await getAuthPool().execute(
    "INSERT INTO portal_oauth_accounts (user_id, provider, provider_user_id, email) VALUES (?, ?, ?, ?)",
    [userId, provider, identity.providerUserId, identity.email],
  );
}

/** Conta nova sem senha utilizável (a pessoa pode criar uma em "Esqueci a senha"). */
export async function createSocialUser(provider: OAuthProvider, identity: OAuthIdentity) {
  const passwordHash = await hashPassword(randomBytes(48).toString("base64url"));
  const connection = await getAuthPool().getConnection();
  try {
    await connection.beginTransaction();
    const [result] = await connection.execute<ResultSetHeader>(
      "INSERT INTO users (name, email, password) VALUES (?, ?, ?)",
      [identity.name, identity.email, passwordHash],
    );
    await connection.execute(
      "INSERT INTO portal_oauth_accounts (user_id, provider, provider_user_id, email) VALUES (?, ?, ?, ?)",
      [result.insertId, provider, identity.providerUserId, identity.email],
    );
    await connection.commit();
    return result.insertId;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
