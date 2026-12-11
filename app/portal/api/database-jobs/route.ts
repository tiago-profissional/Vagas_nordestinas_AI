import { NextResponse } from "next/server";
import type { Pool, RowDataPacket } from "mysql2/promise";

import { getJobAreas } from "../../../lib/job-areas";
import { getJobsPool as getPool } from "../../../lib/jobs-db";
import { ACTIVE_JOB_BY_ID, ACTIVE_JOB_CONDITION } from "@/app/lib/job-active";
import { buildJobsQuery, parseJobFilters } from "@/app/lib/job-filters";
import { publicRecruiterCondition } from "../../../lib/company-rules";
import { jobAcceptsPortalApplications } from "../../../lib/portal-apply";
import {
  getPublicSetup,
  hasActiveRecruiterJobs,
  jobsFrom,
  originSelect,
  parsePublicJobId,
  publicJobId,
  RECRUITER_SOURCE,
  type JobOrigin,
} from "@/app/lib/public-jobs";

type ScraperJobRow = RowDataPacket & {
  id: number;
  origin?: JobOrigin;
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
  category?: string | null;
};

const JOBS_PAGE_SIZE = 30;

function toPortalJob(row: ScraperJobRow) {
  const location = [row.city, row.state].filter(Boolean).join(", ");
  const url = row.apply_url || row.source_url;
  return {
    id: publicJobId(row.origin === "recruiter" ? "recruiter" : "mysql", row.id),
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
    area: row.category || "",
    skills: "[]",
    posted_at: row.published_at || row.fetched_at,
    description: row.description,
    url,
    apply_url: url,
    source: row.source || "Job scraper",
    externalSource: true,
  };
}

function getJobSelect(category: boolean) {
  return `SELECT id, source, source_url, apply_url, title, company, description,
                 work_mode, seniority, employment_type, city, state,
                 published_at, fetched_at${category ? ", category" : ""}
          FROM jobs`;
}

// Vaga de recrutador: só as públicas (Ativa, e de empresa Ativa), e nunca o dono (user_id).
const recruiterSelect = (companies: boolean) => `SELECT id, 'recruiter' AS origin, '${RECRUITER_SOURCE}' AS source, url AS source_url,
                                 url AS apply_url, title, company, description, work_mode, employment_type,
                                 city, state, created_at AS published_at, created_at AS fetched_at,
                                 salary_min, salary_max
                          FROM employer_jobs WHERE ${publicRecruiterCondition(companies)}`;

function getJobCardSelect({ salary, category }: JobFacets, recruiter: boolean, from: string) {
  return `SELECT id, ${originSelect(recruiter)}, title, company, work_mode, seniority, employment_type, city, state,
                 source, published_at, fetched_at${salary ? ", salary_min, salary_max" : ""}${category ? ", category" : ""}
          FROM ${from}`;
}

type JobFacets = { salary: boolean; category: boolean; sources: string[]; areas: string[] };
const FACETS_TTL_MS = 5 * 60 * 1000;
let facetsCache: { at: number; value: JobFacets } | null = null;

// O que a tabela jobs oferece para filtrar: só mostramos salário e área se o
// banco tiver as colunas, e as fontes e áreas são as que realmente existem.
async function getFacets(pool: Pool): Promise<JobFacets> {
  if (facetsCache && Date.now() - facetsCache.at < FACETS_TTL_MS) return facetsCache.value;
  const [columns] = await pool.query<(RowDataPacket & { name: string })[]>(
    `SELECT column_name AS name FROM information_schema.columns
     WHERE table_schema = DATABASE() AND table_name = 'jobs'
       AND column_name IN ('salary_min', 'salary_max')`,
  );
  const names = new Set(columns.map((row) => String(row.name).toLowerCase()));
  const { category, areas } = await getJobAreas(pool);
  const [sources] = await pool.query<(RowDataPacket & { source: string })[]>(
    `SELECT DISTINCT source FROM jobs
     WHERE source IS NOT NULL AND TRIM(source) <> '' AND ${ACTIVE_JOB_CONDITION}
     ORDER BY source LIMIT 30`,
  );
  const value = {
    salary: names.has("salary_min") && names.has("salary_max"),
    category,
    sources: sources.map((row) => String(row.source)),
    areas,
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
      const ref = parsePublicJobId(requestedId);
      if (!ref) {
        return NextResponse.json({ error: "ID da vaga inválido." }, { status: 400 });
      }

      const { category } = await getFacets(pool);
      const detailSetup = ref.origin === "recruiter" ? await getPublicSetup(pool) : null;
      if (detailSetup && !detailSetup.recruiter) {
        rows = [];
      } else if (detailSetup) {
        [rows] = await pool.query<ScraperJobRow[]>(`${recruiterSelect(detailSetup.companies)} AND id = ? LIMIT 1`, [ref.id]);
      } else {
        [rows] = await pool.query<ScraperJobRow[]>(`${getJobSelect(category)} WHERE ${ACTIVE_JOB_BY_ID} LIMIT 1`, [ref.id]);
      }
      // Vaga de recrutador: avisa se ela recebe candidatura pelo portal (a tela troca o botão).
      const acceptsApplications = detailSetup && rows[0] ? await jobAcceptsPortalApplications(pool, rows[0].id) : false;
      return NextResponse.json({
        configured: true,
        jobs: rows.map((row) => (detailSetup ? { ...toPortalJob(row), accepts_portal_applications: acceptsApplications } : toPortalJob(row))),
      });
    }

    // Valores inválidos na URL são ignorados (card #76).
    const filters = parseJobFilters(searchParams);
    const offset = (filters.page - 1) * JOBS_PAGE_SIZE;
    const cached = await getFacets(pool);
    // Só junta as duas tabelas quando há vaga de recrutador ativa (checagem barata, sem cache):
    // sem elas, a busca é a mesma de antes e igualmente rápida.
    const setup = await getPublicSetup(pool);
    const recruiter = await hasActiveRecruiterJobs(pool, setup);
    const facets = { ...cached, sources: recruiter ? [...cached.sources, RECRUITER_SOURCE].sort() : cached.sources };
    const query = buildJobsQuery(filters, { ...facets, origin: recruiter });
    // A descrição só entra na união se a ordenação a lê.
    const from = jobsFrom({ ...setup, recruiter }, {
      salary: facets.salary,
      category: facets.category,
      description: query.needsDescription,
    });
    const [countRows] = await pool.query<(RowDataPacket & { totalCount: number })[]>(
      `SELECT COUNT(*) AS totalCount FROM ${from} ${query.where}`,
      query.params,
    );
    const totalCount = Number(countRows[0]?.totalCount || 0);
    [rows] = await pool.query<ScraperJobRow[]>(
      `${getJobCardSelect(facets, recruiter, from)} ${query.where}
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
