/**
 * Vagas públicas do portal: as coletadas (tabela `jobs`) e as publicadas por
 * recrutadores (tabela `employer_jobs`, só as ativas), vistas como uma lista só.
 *
 * - Id público: `mysql-<n>` (coletada) e `recruiter-<n>` (recrutador). O id
 *   privado `employer-<n>` continua só para o dono, em /api/my-jobs.
 * - Nunca sai daqui o dono da vaga (user_id) nem a vaga que não está ativa.
 * - "Ativa" tem dois sentidos: vaga coletada vale pela regra de job-active.ts (link http/https e
 *   vista nos últimos 45 dias); vaga de recrutador vale enquanto o status for "Ativa", sem prazo
 *   e sem exigir link.
 * - Sem a tabela employer_jobs (migration não aplicada), tudo segue como antes.
 */
import type { Pool, RowDataPacket } from "mysql2/promise";

import { publicRecruiterCondition } from "./company-rules";
import { ACTIVE_JOB_BY_ID, ACTIVE_JOB_CONDITION } from "./job-active";

export type JobOrigin = "mysql" | "recruiter";

export const RECRUITER_SOURCE = "Recrutador";

const REF_PATTERN = /^(?:(mysql|recruiter)-)?([1-9]\d{0,9})$/;

/** "mysql-12", "recruiter-3" ou só "12" (que é sempre vaga coletada). */
export function parsePublicJobId(value: string): { origin: JobOrigin; id: number } | null {
  const match = REF_PATTERN.exec(value);
  if (!match) return null;
  return { origin: (match[1] as JobOrigin | undefined) ?? "mysql", id: Number(match[2]) };
}

export const publicJobId = (origin: JobOrigin, id: number | string) => `${origin}-${id}`;

export type SourceColumns = { salary: boolean; category: boolean; description: boolean };

export type Setup = {
  recruiter: boolean;
  /** Existem as tabelas de empresa: vaga de empresa Inativa deixa de ser pública. */
  companies: boolean;
  /** Quando as tabelas têm collations diferentes, o texto do recrutador é convertido. */
  convert: { charset: string; collation: string } | null;
};

const SETUP_TTL_MS = 5 * 60 * 1000;
let setupCache: { at: number; value: Setup } | null = null;

type ColumnInfo = RowDataPacket & { table_name: string; charset: string | null; collation: string | null };

const SAFE_NAME = /^[a-z0-9_]+$/i;

/** Existe a tabela de vagas de recrutadores? E o texto dela tem a mesma collation da `jobs`? */
export async function getPublicSetup(pool: Pool): Promise<Setup> {
  // Sem as tabelas de empresa, olha de novo em 30 s (a migration pode ser aplicada com o servidor no ar).
  if (setupCache && Date.now() - setupCache.at < (setupCache.value.companies ? SETUP_TTL_MS : 30_000)) return setupCache.value;
  const [rows] = await pool.query<ColumnInfo[]>(
    `SELECT table_name AS table_name, character_set_name AS charset, collation_name AS collation
     FROM information_schema.columns
     WHERE table_schema = DATABASE() AND column_name = 'title' AND table_name IN ('jobs', 'employer_jobs')`,
  );
  const byTable = new Map(rows.map((row) => [String(row.table_name).toLowerCase(), row]));
  const mine = byTable.get("employer_jobs");
  const theirs = byTable.get("jobs");
  let convert: Setup["convert"] = null;
  if (mine && theirs && theirs.charset && theirs.collation
    && SAFE_NAME.test(theirs.charset) && SAFE_NAME.test(theirs.collation)
    && (mine.collation !== theirs.collation || mine.charset !== theirs.charset)) {
    convert = { charset: theirs.charset, collation: theirs.collation };
  }
  const [companyRows] = await pool.query<(RowDataPacket & { total: number })[]>(
    `SELECT
       (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'companies')
       + (SELECT COUNT(*) FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'employer_jobs' AND COLUMN_NAME = 'company_id') AS total`,
  );
  const value = { recruiter: Boolean(mine), companies: Boolean(mine) && Number(companyRows[0]?.total) === 2, convert };
  setupCache = { at: Date.now(), value };
  return value;
}

/** Só para os testes: esquece o que foi descoberto sobre as tabelas. */
export function resetPublicSetup() {
  setupCache = null;
}

/**
 * Trecho do FROM com todas as vagas públicas, sempre com o apelido `jobs` e as
 * colunas id, origin, title, company, work_mode, seniority, employment_type,
 * city, state, source, published_at, fetched_at, salary_min, salary_max,
 * category (e description, se pedida). Sem recrutadores, é a própria tabela.
 */
export function jobsFrom(setup: Setup, columns: SourceColumns) {
  if (!setup.recruiter) return "jobs";
  const text = (name: string) =>
    setup.convert ? `CONVERT(${name} USING ${setup.convert.charset}) COLLATE ${setup.convert.collation}` : name;
  const collected = [
    "'mysql' AS origin", "id", "title", "company", "work_mode", "seniority", "employment_type", "city", "state",
    "source", "published_at", "fetched_at",
    columns.salary ? "salary_min" : "NULL AS salary_min",
    columns.salary ? "salary_max" : "NULL AS salary_max",
    columns.category ? "category" : "NULL AS category",
    ...(columns.description ? ["description"] : []),
  ];
  const recruiter = [
    "'recruiter'", "id", text("title"), text("company"), text("work_mode"), "NULL", text("employment_type"),
    text("city"), text("state"), `'${RECRUITER_SOURCE}'`, "created_at", "created_at", "salary_min", "salary_max", "NULL",
    ...(columns.description ? [text("description")] : []),
  ];
  return `(SELECT ${collected.join(", ")} FROM jobs WHERE ${ACTIVE_JOB_CONDITION}
    UNION ALL
    SELECT ${recruiter.join(", ")} FROM employer_jobs WHERE ${publicRecruiterCondition(setup.companies)}) AS jobs`;
}

/** Valor da coluna `origin` para a lista: a própria coluna na união, texto fixo sem recrutadores. */
export const originSelect = (recruiter: boolean) => (recruiter ? "origin" : "'mysql' AS origin");

/** Há vaga de recrutador ativa? (Para oferecer "Recrutador" como fonte.) */
export async function hasActiveRecruiterJobs(pool: Pool, setup: Setup) {
  if (!setup.recruiter) return false;
  const [rows] = await pool.query<RowDataPacket[]>(`SELECT 1 FROM employer_jobs WHERE ${publicRecruiterCondition(setup.companies)} LIMIT 1`);
  return rows.length > 0;
}

export type PublicJobText = {
  origin: JobOrigin;
  id: number;
  title: string | null;
  company: string | null;
  description: string | null;
  city: string | null;
  state: string | null;
  work_mode: string | null;
  employment_type: string | null;
  url: string | null;
};

type TextRow = RowDataPacket & Omit<PublicJobText, "origin" | "id"> & { id: number };

/** Uma vaga pública pelo id (mysql-12, recruiter-3 ou 12), para a IA, o link e a comparação. */
export async function findPublicJob(pool: Pool, reference: string, descriptionLimit = 60_000): Promise<PublicJobText | null> {
  const ref = parsePublicJobId(reference);
  if (!ref) return null;
  if (ref.origin === "recruiter") {
    const setup = await getPublicSetup(pool);
    if (!setup.recruiter) return null;
    const [rows] = await pool.query<TextRow[]>(
      `SELECT id, title, company, LEFT(description, ${descriptionLimit}) AS description, city, state, work_mode,
              employment_type, url
       FROM employer_jobs WHERE id = ? AND ${publicRecruiterCondition(setup.companies)} LIMIT 1`,
      [ref.id],
    );
    return rows[0] ? { ...rows[0], origin: "recruiter" } : null;
  }
  const [rows] = await pool.query<TextRow[]>(
    `SELECT id, title, company, LEFT(description, ${descriptionLimit}) AS description, city, state, work_mode,
            employment_type, COALESCE(NULLIF(apply_url, ''), source_url) AS url
     FROM jobs WHERE ${ACTIVE_JOB_BY_ID} LIMIT 1`,
    [ref.id],
  );
  return rows[0] ? { ...rows[0], origin: "mysql" } : null;
}
