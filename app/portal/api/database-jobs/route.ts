import { NextResponse } from "next/server";
import { createPool, type Pool, type PoolOptions, type RowDataPacket } from "mysql2/promise";

type GithubJobRow = RowDataPacket & {
  id: number;
  external_id: number | null;
  title: string | null;
  company: string | null;
  salary_min: number | string | null;
  salary_max: number | string | null;
  employment_types: string | string[] | null;
  location_text: string | null;
  url: string | null;
  skills: string | null;
  work_model: string | null;
  seniority: string | null;
  posted_by: string | null;
  posted_at: Date | string | null;
  description: string | null;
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

function normalizeEmploymentTypes(value: GithubJobRow["employment_types"]) {
  if (Array.isArray(value)) return value.join(", ");
  if (typeof value !== "string" || !value) return "";

  try {
    const parsed: unknown = JSON.parse(value);
    if (Array.isArray(parsed)) {
      return parsed.filter((item): item is string => typeof item === "string").join(", ");
    }
  } catch {
    return value;
  }
  return value;
}

function toPortalJob(row: GithubJobRow) {
  const location = row.location_text || "";
  return {
    id: `mysql-${row.external_id ?? row.id}`,
    title: row.title || "Título não informado",
    company: row.company || row.posted_by || "Empresa não informada",
    city: location,
    state: "",
    location: location || row.work_model || "Local não informado",
    salary_min: row.salary_min,
    salary_max: row.salary_max,
    employment_type: normalizeEmploymentTypes(row.employment_types),
    work_mode: row.work_model || "",
    seniority: row.seniority || "",
    skills: row.skills || "[]",
    posted_by: row.posted_by,
    posted_at: row.posted_at,
    description: row.description,
    url: row.url,
    apply_url: row.url,
    source: "GitHub",
    externalSource: true,
  };
}

function getJobSelect() {
  return `SELECT id, external_id, title, company, salary_min, salary_max,
                 employment_types, location_text, url, skills, work_model,
                 seniority, posted_by, posted_at, description
          FROM github_jobs`;
}

export async function GET(request: Request) {
  try {
    const pool = getPool();
    if (!pool) {
      return NextResponse.json({ configured: false });
    }

    const { searchParams } = new URL(request.url);
    const requestedId = searchParams.get("id");
    let rows: GithubJobRow[];

    if (requestedId !== null) {
      const id = Number(requestedId);
      if (!Number.isSafeInteger(id) || id < 1) {
        return NextResponse.json({ error: "ID da vaga inválido." }, { status: 400 });
      }

      const [result] = await pool.query<GithubJobRow[]>(
        `${getJobSelect()} WHERE COALESCE(external_id, id) = ? LIMIT 1`,
        [id],
      );
      rows = result;
    } else {
      const requestedLimit = Number(searchParams.get("limit")) || 100;
      const limit = Math.min(Math.max(Math.trunc(requestedLimit), 1), 100);
      const [result] = await pool.query<GithubJobRow[]>(
        `${getJobSelect()}
         WHERE title IS NOT NULL AND TRIM(title) <> ''
         ORDER BY posted_at DESC, id DESC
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
