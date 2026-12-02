import { NextResponse } from "next/server";
import { createPool, type Pool, type PoolOptions, type RowDataPacket } from "mysql2/promise";

type ScraperJobRow = RowDataPacket & {
  id: number;
  source: string;
  source_url: string;
  apply_url: string | null;
  title: string | null;
  company: string | null;
  description: string | null;
  work_mode: string | null;
  seniority: string | null;
  employment_type: string | null;
  city: string | null;
  state: string | null;
  published_at: Date | string | null;
  fetched_at: Date | string;
};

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
  };
}

function getJobSelect() {
  return `SELECT id, source, source_url, apply_url, title, company, description,
                 work_mode, seniority, employment_type, city, state,
                 published_at, fetched_at
          FROM jobs`;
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
    } else {
      const requestedLimit = Number(searchParams.get("limit")) || 100;
      const limit = Math.min(Math.max(Math.trunc(requestedLimit), 1), 100);
      const [result] = await pool.query<ScraperJobRow[]>(
        `${getJobSelect()}
         WHERE title IS NOT NULL AND TRIM(title) <> ''
         ORDER BY COALESCE(published_at, fetched_at) DESC, id DESC
         LIMIT ?`,
        [limit],
      );
      rows = result;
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
