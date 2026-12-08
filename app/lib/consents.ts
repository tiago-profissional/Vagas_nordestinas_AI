import type { RowDataPacket } from "mysql2/promise";

import { getAuthPool } from "./auth";

/**
 * Consentimentos de uso de dados (LGPD), separados do aceite dos Termos.
 * Tabela portal_user_consents: cada aceite ou revogação é uma linha nova,
 * então fica registrado quando aconteceu. O estado atual é a linha mais
 * recente. Sem nenhuma linha = não consentiu (opt-in).
 *
 * history          -> guardar o histórico de vagas vistas (#55)
 * recommendations  -> usar perfil e atividade para sugerir vagas (#57)
 * alerts           -> receber alertas de vagas por e-mail (#57)
 * resume_ai        -> enviar o currículo ao Google Gemini (análise, otimização e carta)
 */
export const CONSENT_TYPES = ["history", "recommendations", "alerts", "resume_ai"] as const;
export type ConsentType = (typeof CONSENT_TYPES)[number];

export function isConsentType(value: unknown): value is ConsentType {
  return typeof value === "string" && (CONSENT_TYPES as readonly string[]).includes(value);
}

type ConsentRow = RowDataPacket & {
  consent_type: string;
  granted: number;
  created_at: Date | string;
};

export type ConsentState = {
  granted: boolean;
  updated_at: Date | string | null;
};

/** Estado atual de todos os tipos de consentimento do usuário. */
export async function getConsents(userId: number) {
  const [rows] = await getAuthPool().execute<ConsentRow[]>(
    `SELECT c.consent_type, c.granted, c.created_at
     FROM portal_user_consents c
     JOIN (
       SELECT consent_type, MAX(id) AS last_id
       FROM portal_user_consents
       WHERE user_id = ?
       GROUP BY consent_type
     ) latest ON latest.last_id = c.id`,
    [userId],
  );
  const result = {} as Record<ConsentType, ConsentState>;
  for (const type of CONSENT_TYPES) {
    result[type] = { granted: false, updated_at: null };
  }
  for (const row of rows) {
    if (isConsentType(row.consent_type)) {
      result[row.consent_type] = {
        granted: Number(row.granted) === 1,
        updated_at: row.created_at,
      };
    }
  }
  return result;
}

export async function hasConsent(userId: number, type: ConsentType) {
  const [rows] = await getAuthPool().execute<ConsentRow[]>(
    `SELECT consent_type, granted, created_at
     FROM portal_user_consents
     WHERE user_id = ? AND consent_type = ?
     ORDER BY id DESC
     LIMIT 1`,
    [userId, type],
  );
  return Number(rows[0]?.granted) === 1;
}

/** Sem o "sim" (ou se a consulta falhar), nada do currículo sai para a IA. */
export const allowsResumeAi = (userId: number) => hasConsent(userId, "resume_ai").catch(() => false);

/** Registra um aceite ou uma revogação. Não grava se o estado não mudou. */
export async function setConsent(userId: number, type: ConsentType, granted: boolean) {
  if ((await hasConsent(userId, type)) === granted) return false;
  await getAuthPool().execute(
    `INSERT INTO portal_user_consents (user_id, consent_type, granted)
     VALUES (?, ?, ?)`,
    [userId, type, granted ? 1 : 0],
  );
  return true;
}
