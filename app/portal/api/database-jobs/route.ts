import { NextResponse } from "next/server";
import { createPool, type Pool, type PoolOptions, type RowDataPacket } from "mysql2/promise";
import { buildJobsQuery, parseJobFilters } from "@/app/lib/job-filters";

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
  salary_min?: number | string | null;
  salary_max?: number | string | null;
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
    salary_min: Number(row.salary_min) || null,
    salary_max: Number(row.salary_max) || null,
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
  };
}

function getJobSelect() {
  return `SELECT id, source, source_url, apply_url, title, company, description,
                 work_mode, seniority, employment_type, city, state,
                 published_at, fetched_at
          FROM jobs`;
}

function getJobCardSelect(salary: boolean) {
  return `SELECT id, title, company, work_mode, seniority, employment_type, city, state,
                 source, published_at, fetched_at${salary ? ", salary_min, salary_max" : ""}
          FROM jobs`;
}

type JobFacets = { salary: boolean; sources: string[] };
const FACETS_TTL_MS = 5 * 60 * 1000;
let facetsCache: { at: number; value: JobFacets } | null = null;

// O que a tabela jobs oferece para filtrar: só mostramos salário se o banco
// tiver as colunas, e as fontes são as que realmente existem.
async function getFacets(pool: Pool): Promise<JobFacets> {
  if (facetsCache && Date.now() - facetsCache.at < FACETS_TTL_MS) return facetsCache.value;
  const [columns] = await pool.query<(RowDataPacket & { total: number })[]>(
    `SELECT COUNT(*) AS total FROM information_schema.columns
     WHERE table_schema = DATABASE() AND table_name = 'jobs'
       AND column_name IN ('salary_min', 'salary_max')`,
  );
  const [sources] = await pool.query<(RowDataPacket & { source: string })[]>(
    "SELECT DISTINCT source FROM jobs WHERE source IS NOT NULL AND TRIM(source) <> '' ORDER BY source LIMIT 30",
  );
  const value = {
    salary: Number(columns[0]?.total) === 2,
    sources: sources.map((row) => String(row.source)),
  };
  facetsCache = { at: Date.now(), value };
  return value;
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
    }

    // Valores inválidos na URL são ignorados (card #76).
    const filters = parseJobFilters(searchParams);
    const offset = (filters.page - 1) * JOBS_PAGE_SIZE;
    const facets = await getFacets(pool);
    const query = buildJobsQuery(filters, { salary: facets.salary });
    const [countRows] = await pool.query<(RowDataPacket & { totalCount: number })[]>(
      `SELECT COUNT(*) AS totalCount FROM jobs ${query.where}`,
      query.params,
    );
    const totalCount = Number(countRows[0]?.totalCount || 0);
    [rows] = await pool.query<ScraperJobRow[]>(
      `${getJobCardSelect(facets.salary)} ${query.where}
       ORDER BY ${query.orderBy}
       LIMIT ${JOBS_PAGE_SIZE} OFFSET ?`,
      [...query.params, ...query.orderParams, offset],
    );

    return NextResponse.json({
      configured: true,
      jobs: rows.map(toPortalJob),
      page: filters.page,
      pageSize: JOBS_PAGE_SIZE,
      totalCount,
      totalPages: Math.ceil(totalCount / JOBS_PAGE_SIZE),
      databasePaginated: true,
      facets,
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
