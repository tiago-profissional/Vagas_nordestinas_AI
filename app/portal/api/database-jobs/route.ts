import { NextResponse } from "next/server";
import { createPool, type Pool, type PoolOptions, type RowDataPacket } from "mysql2/promise";

import { requiresCredit } from "../../../lib/source-credit";

type ScraperJobRow = RowDataPacket & {
  id: number;
  title: string | null;
  company: string | null;
  work_mode: string | null;
  employment_type: string | null;
  city: string | null;
  state: string | null;
  source?: string;
  source_url?: string;
  apply_url?: string | null;
  description?: string | null;
  seniority?: string | null;
  published_at?: Date | string | null;
  fetched_at?: Date | string;
};

const JOBS_PAGE_SIZE = 30;

const globalForMysql = globalThis as typeof globalThis & {
  mysqlJobsPool?: Pool;
};

function getPoolOptions(): PoolOptions | null {
  const host = process.env.DB_HOST?.trim();
  const database = process.env.DB_NAME?.trim();
  const user = process.env.DB_USER?.trim();
  const password = process.env.DB_PASSWORD;
  const port = Number(process.env.DB_PORT);

  if (!host || !database || !user || !password || !process.env.DB_PORT) {
    return null;
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("DB_PORT inválida.");
  }

  const sslEnabled = /^(1|true|yes)$/i.test(process.env.DB_SSL?.trim() || "");
  const sslCa = process.env.DB_SSL_CA?.trim();

  return {
    host,
    port,
    database,
    user,
    password,
    waitForConnections: true,
    connectionLimit: 5,
    connectTimeout: 5000,
    ...(sslEnabled
      ? { ssl: { ...(sslCa ? { ca: sslCa } : {}), rejectUnauthorized: true } }
      : {}),
  };
}

function getPool() {
  if (globalForMysql.mysqlJobsPool) return globalForMysql.mysqlJobsPool;

  const options = getPoolOptions();
  if (!options) return null;

  globalForMysql.mysqlJobsPool = createPool(options);
  return globalForMysql.mysqlJobsPool;
}

function toPortalJob(row: ScraperJobRow) {
  const location = [row.city, row.state].filter(Boolean).join(", ");
  const url = row.apply_url || row.source_url;
  return {
    id: `mysql-${row.id}`,
    title: row.title || "Título não informado",
    company: row.company || "Empresa não informada",
    city: row.city || "",
    state: row.state || "",
    location: location || row.work_mode || "Local não informado",
    salary_min: null,
    salary_max: null,
    employment_type: row.employment_type || "",
    work_mode: row.work_mode || "",
    seniority: row.seniority || "",
    skills: "[]",
    posted_at: row.published_at || row.fetched_at,
    description: row.description,
    url,
    apply_url: url,
    source: row.source || "Job scraper",
    externalSource: true,
    // Fonte que exige crédito: a tela liga o nome dela à página original.
    ...(requiresCredit(row.source) ? { source_url: row.source_url } : {}),
  };
}

function getJobSelect() {
  return `SELECT id, source, source_url, apply_url, title, company, description,
                 work_mode, seniority, employment_type, city, state,
                 published_at, fetched_at
          FROM jobs`;
}

function getJobCardSelect() {
  return `SELECT id, title, company, work_mode, employment_type, city, state,
                 source, source_url, apply_url
          FROM jobs`;
}

// A lista só leva a fonte e os links das vagas que exigem crédito; as outras
// seguem como antes, porque a candidatura usa o valor de `source`.
function toPortalCard(row: ScraperJobRow) {
  if (requiresCredit(row.source)) return toPortalJob(row);
  return toPortalJob({ ...row, source: undefined, source_url: undefined, apply_url: undefined });
}

export async function GET(request: Request) {
  try {
    const pool = getPool();
    if (!pool) {
      return NextResponse.json({ configured: false });
    }

    const { searchParams } = new URL(request.url);
    const requestedId = searchParams.get("id");
    let rows: ScraperJobRow[];

    if (requestedId !== null) {
      const id = Number(requestedId);
      if (!Number.isSafeInteger(id) || id < 1) {
        return NextResponse.json({ error: "ID da vaga inválido." }, { status: 400 });
      }

      const [result] = await pool.query<ScraperJobRow[]>(
        `${getJobSelect()} WHERE id = ? LIMIT 1`,
        [id],
      );
      rows = result;
      return NextResponse.json({
        configured: true,
        jobs: rows.map(toPortalJob),
      });
    } else {
      const requestedPage = Number(searchParams.get("page") || 1);
      if (!Number.isSafeInteger(requestedPage) || requestedPage < 1) {
        return NextResponse.json({ error: "Página inválida." }, { status: 400 });
      }

      const offset = (requestedPage - 1) * JOBS_PAGE_SIZE;
      if (!Number.isSafeInteger(offset)) {
        return NextResponse.json({ error: "Página inválida." }, { status: 400 });
      }

      const conditions = [
        "title IS NOT NULL",
        "TRIM(title) <> ''",
      ];
      const parameters: (string | number)[] = [];
      const search = searchParams.get("search")?.trim();
      const location = searchParams.get("location")?.trim();
      const remoteOnly = searchParams.get("remote") === "true";
      const employmentType = searchParams.get("employmentType");

      if (search) {
        conditions.push("(title LIKE ? OR company LIKE ?)");
        parameters.push(`%${search}%`, `%${search}%`);
      }
      if (location) {
        conditions.push("(city LIKE ? OR state LIKE ?)");
        parameters.push(`%${location}%`, `%${location}%`);
      }
      if (remoteOnly) {
        conditions.push("LOWER(TRIM(work_mode)) IN ('remote', 'remoto')");
      }
      if (employmentType === "full_time") {
        conditions.push(
          "LOWER(TRIM(employment_type)) IN ('full_time', 'full-time', 'tempo integral')",
        );
      } else if (employmentType === "part_time") {
        conditions.push(
          "LOWER(TRIM(employment_type)) IN ('part_time', 'part-time', 'meio período', 'meio periodo')",
        );
      } else if (employmentType) {
        return NextResponse.json(
          { error: "Tipo de contratação inválido." },
          { status: 400 },
        );
      }

      const whereClause = `WHERE ${conditions.join(" AND ")}`;
      const [countRows] = await pool.query<(RowDataPacket & { totalCount: number })[]>(
        `SELECT COUNT(*) AS totalCount FROM jobs ${whereClause}`,
        parameters,
      );
      const totalCount = Number(countRows[0]?.totalCount || 0);
      const [result] = await pool.query<ScraperJobRow[]>(
        `${getJobCardSelect()} ${whereClause}
         ORDER BY id DESC
         LIMIT ${JOBS_PAGE_SIZE} OFFSET ?`,
        [...parameters, offset],
      );
      rows = result;

      return NextResponse.json({
        configured: true,
        jobs: rows.map(toPortalCard),
        page: requestedPage,
        pageSize: JOBS_PAGE_SIZE,
        totalCount,
        totalPages: Math.ceil(totalCount / JOBS_PAGE_SIZE),
        databasePaginated: true,
      });
    }

    return NextResponse.json({
      configured: true,
      jobs: rows.map(toPortalJob),
    });
  } catch (error) {
    console.error(
      "Portal MySQL job lookup failed:",
      error instanceof Error ? error.name : "UnknownError",
    );
    return NextResponse.json(
      { error: "Não foi possível consultar as vagas no banco de dados." },
      { status: 503 },
    );
  }
}
