import type { Metadata } from "next";
import type { RowDataPacket } from "mysql2/promise";

import { ACTIVE_JOB_BY_ID } from "./job-active";
import { fetchJob } from "./githubJobs";
import { getJobsPool } from "./jobs-db";
import { findPublicJob } from "./public-jobs";

/**
 * Card #53: link canônico e metadados (Open Graph / Twitter) da vaga, para o
 * link colado no WhatsApp/LinkedIn mostrar título e descrição.
 * Só usa dados públicos da vaga; nada do usuário entra na URL.
 */

const SITE_NAME = "Vagas Nordestinas";
const DEFAULT_DESCRIPTION =
  "Vagas de emprego no Nordeste e remotas, reunidas em um só lugar.";
const SHARE_IMAGE = {
  url: "/logo-vagas-nordestinas.png",
  width: 1454,
  height: 720,
  alt: "Vagas Nordestinas",
};

export type PublicJobSummary = {
  title: string;
  company: string;
  location: string;
  summary: string;
};

/** Origem pública do site. Nunca vem do Host da requisição. */
export function getSiteUrl() {
  const configured =
    process.env.APP_URL?.trim() || process.env.NEXT_PUBLIC_APP_URL?.trim();
  const fallback =
    process.env.NODE_ENV === "production"
      ? "https://vagasnordestinas.com"
      : "http://localhost:3000";
  try {
    const url = new URL(configured || fallback);
    if (["http:", "https:"].includes(url.protocol) && !url.username && !url.password) {
      return new URL(url.origin);
    }
  } catch {
    // cai no padrão abaixo
  }
  return new URL(fallback);
}

/** Caminho canônico da vaga dentro do portal. */
export function canonicalJobPath(jobId: string) {
  return `/portal/jobs/${encodeURIComponent(jobId)}`;
}

const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
};

/** Texto puro e curto a partir da descrição (que pode vir com HTML). */
export function toPlainSummary(value: unknown, maxLength = 200) {
  if (typeof value !== "string") return "";
  const text = value
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (match, entity: string) => {
      const lower = entity.toLowerCase();
      if (lower.startsWith("#x")) return safeChar(parseInt(lower.slice(2), 16), match);
      if (lower.startsWith("#")) return safeChar(parseInt(lower.slice(1), 10), match);
      return ENTITIES[lower] ?? match;
    })
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (text.length <= maxLength) return text;
  const cut = text.slice(0, maxLength - 1);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > maxLength * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

function safeChar(code: number, fallback: string) {
  return Number.isInteger(code) && code > 31 && code <= 0x10ffff && code !== 127
    ? String.fromCodePoint(code)
    : fallback;
}

type JobsTableRow = RowDataPacket & {
  title: string | null;
  company: string | null;
  city: string | null;
  state: string | null;
  work_mode: string | null;
  description: string | null;
};

async function findDatabaseJob(numericId: string): Promise<PublicJobSummary | null> {
  if (!/^\d{1,10}$/.test(numericId)) return null;
  const id = Number(numericId);
  if (!Number.isSafeInteger(id) || id < 1) return null;
  const pool = getJobsPool();
  if (!pool) return null;
  const [rows] = await pool.query<JobsTableRow[]>(
    `SELECT title, company, city, state, work_mode, description
     FROM jobs WHERE ${ACTIVE_JOB_BY_ID} LIMIT 1`,
    [id],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    title: row.title?.trim() || "Vaga",
    company: row.company?.trim() || "",
    location:
      [row.city, row.state].filter(Boolean).join(", ") || row.work_mode?.trim() || "",
    summary: toPlainSummary(row.description),
  };
}

async function findRecruiterJob(numericId: string): Promise<PublicJobSummary | null> {
  const pool = getJobsPool();
  if (!pool) return null;
  const row = await findPublicJob(pool, `recruiter-${numericId}`, 4000);
  if (!row) return null;
  return {
    title: row.title?.trim() || "Vaga",
    company: row.company?.trim() || "",
    location: [row.city, row.state].filter(Boolean).join(", ") || row.work_mode?.trim() || "",
    summary: toPlainSummary(row.description),
  };
}

async function findGithubJob(numericId: string): Promise<PublicJobSummary | null> {
  if (!/^\d{1,10}$/.test(numericId)) return null;
  const job = await fetchJob(Number(numericId));
  if (!job) return null;
  return {
    title: job.title?.trim() || "Vaga",
    company: "",
    location: job.workModel && job.workModel !== "Não informado" ? job.workModel : "",
    summary: toPlainSummary(job.description),
  };
}

/** Busca o resumo público de uma vaga pelo id do portal (mysql-12, recruiter-3, github-5...). */
export async function findPublicJobSummary(jobId: string) {
  if (jobId.length > 64) return null;
  if (jobId.startsWith("mysql-")) return findDatabaseJob(jobId.slice(6));
  if (jobId.startsWith("recruiter-")) return findRecruiterJob(jobId.slice(10));
  if (jobId.startsWith("github-")) return findGithubJob(jobId.slice(7));
  // employer-*: hoje só o dono vê a vaga, então não há o que expor no link.
  return null;
}

export function defaultPortalMetadata(): Metadata {
  return {
    metadataBase: getSiteUrl(),
    title: SITE_NAME,
    description: DEFAULT_DESCRIPTION,
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      locale: "pt_BR",
      title: SITE_NAME,
      description: DEFAULT_DESCRIPTION,
      images: [SHARE_IMAGE],
    },
    twitter: {
      card: "summary_large_image",
      title: SITE_NAME,
      description: DEFAULT_DESCRIPTION,
      images: [SHARE_IMAGE.url],
    },
  };
}

/** Metadados da página de uma vaga; se a vaga não for achada, os do portal. */
export async function jobShareMetadata(jobId: string): Promise<Metadata> {
  const base = defaultPortalMetadata();
  const canonical = canonicalJobPath(jobId);
  let job: PublicJobSummary | null = null;
  try {
    job = await findPublicJobSummary(jobId);
  } catch (error) {
    // Metadados nunca podem derrubar a página.
    const code =
      typeof error === "object" && error !== null && "code" in error &&
      typeof error.code === "string" && /^[A-Z0-9_]+$/.test(error.code)
        ? error.code
        : "UNKNOWN";
    console.error("Job share metadata failed:", code);
  }
  if (!job) {
    return { ...base, alternates: { canonical } };
  }

  const heading = job.company ? `${job.title} · ${job.company}` : job.title;
  const facts = [job.company, job.location].filter(Boolean).join(" · ");
  const description =
    [facts, job.summary].filter(Boolean).join(" — ").slice(0, 300) ||
    DEFAULT_DESCRIPTION;
  const title = `${heading} | ${SITE_NAME}`;

  return {
    ...base,
    title,
    description,
    alternates: { canonical },
    openGraph: {
      ...base.openGraph,
      type: "website",
      url: canonical,
      title: heading,
      description,
    },
    twitter: {
      ...base.twitter,
      title: heading,
      description,
    },
  };
}
