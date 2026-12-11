/**
 * Página "Comparar currículo com vaga" (/dashboard/compare): vagas do banco
 * ordenadas pela cobertura dos termos no currículo CONFIRMADO. Só leitura.
 */
import type { RowDataPacket } from "mysql2/promise";

import type { Contract, JobFilters as CompareFilters, RankedJob, Seniority, WorkMode } from "../dashboard/compare/data/types";
import { callAiService } from "./ai-service";
import { getAuthPool } from "./auth";
import { getJobAreas } from "./job-areas";
import { buildJobsQuery, likePattern, parseJobFilters } from "./job-filters";
import { findPublicJob, getPublicSetup, hasActiveRecruiterJobs, jobsFrom, originSelect, publicJobId, type JobOrigin } from "./public-jobs";
import { compareWithJob, matchScore } from "./resume-compare";
import type { ResumeProfile } from "./resume-profile";

const CANDIDATES = 100;
const TOP = 5;

type JobRow = RowDataPacket & {
  id: number; origin?: JobOrigin; title: string | null; company: string | null; description: string | null;
  city: string | null; state: string | null; work_mode: string | null; seniority: string | null; employment_type: string | null;
  source: string | null; category?: string | null; confirmed?: number | string | null;
};

const columns = (origin: string) => `id, ${origin}, title, company, LEFT(description, 8000) AS description, city, state, work_mode, seniority, employment_type, source`;
const MODES: Record<string, string> = { remoto: "remote", hibrido: "hybrid", presencial: "onsite" };
const CONTRACTS: Record<string, string> = { clt: "clt", pj: "pj", estagio: "internship" };

const lower = (value: string | null) => (value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

function toMode(value: string | null): WorkMode {
  const text = lower(value);
  if (/remot/.test(text)) return "remoto";
  if (/hybrid|hibrid/.test(text)) return "hibrido";
  return /on.?site|presencial/.test(text) ? "presencial" : "nao_informado";
}

function toSeniority(row: JobRow): Seniority {
  const text = lower(`${row.seniority ?? ""} ${row.title ?? ""}`);
  if (/\b(senior|sr)\b/.test(text)) return "senior";
  if (/\b(pleno|mid.?level)\b/.test(text)) return "pleno";
  return /\b(junior|jr)\b/.test(text) ? "junior" : "nao_informado";
}

function toContract(value: string | null): Contract {
  const text = lower(value);
  if (text === "clt" || text === "pj") return text;
  return /intern|estag/.test(text) ? "estagio" : "nao_informado";
}

const asText = (html: string | null) => (html ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
const jobText = (row: { title: string | null; company: string | null; description: string | null }) => ({ title: row.title ?? "", company: row.company ?? "", description: row.description ?? "" });

/** Só o que a comparação lê, dentro dos limites do serviço. Sem nome, e-mail, telefone nem foto. */
export function toMatchProfile(profile: ResumeProfile) {
  const cut = (value: string, max: number) => (value ?? "").slice(0, max);
  return {
    summary: cut(profile.summary, 6000),
    skills: profile.skills.slice(0, 200).map((s) => cut(s, 120)),
    languages: profile.languages.slice(0, 30).map((s) => cut(s, 120)),
    experience: profile.experience.slice(0, 60).map((e) => ({ title: cut(e.title, 300), company: cut(e.company, 300), description: cut(e.description, 6000) })),
    projects: profile.projects.slice(0, 40).map((p) => ({ name: cut(p.name, 300), description: cut(p.description, 6000) })),
    education: profile.education.slice(0, 30).map((e) => ({ course: cut(e.course, 300), institution: cut(e.institution, 300) })),
  };
}

type ServiceRank = { id: string; score: number; present: string[]; absent: string[] };

/** Segunda etapa do ranking: o serviço de IA refaz a nota (termos + semelhança de texto) das melhores vagas. null = plano B. */
async function refineWithService(profile: ResumeProfile, candidates: { id: string; title: string; description: string }[]): Promise<Map<string, ServiceRank> | null> {
  if (!candidates.length) return null;
  const result = await callAiService<{ jobs?: ServiceRank[] }>("/ai/match/rank", { profile: toMatchProfile(profile), jobs: candidates }, 15_000);
  if (!result.ok || !Array.isArray(result.data.jobs)) return null;
  const valid = result.data.jobs.every((j) => typeof j?.id === "string" && Number.isInteger(j.score) && j.score >= 0 && j.score <= 100 && Array.isArray(j.present) && Array.isArray(j.absent));
  return valid ? new Map(result.data.jobs.map((j) => [j.id, j])) : null;
}

const SERVICE_BATCH = 60;

export async function rankJobs(profile: ResumeProfile, params: URLSearchParams): Promise<{ jobs: RankedJob[]; areas: string[]; engine: "python" | "rules" }> {
  const sort: CompareFilters["sort"] = params.get("sort") === "recentes" ? "recentes" : "match";
  const filters = parseJobFilters(new URLSearchParams({
    search: params.get("q") ?? "",
    location: params.get("location") ?? "",
    area: params.get("area") ?? "",
    mode: MODES[params.get("mode") ?? ""] ?? "",
    seniority: params.get("seniority") ?? "",
    employmentType: CONTRACTS[params.get("contract") ?? ""] ?? "",
    modeUnknown: params.get("modeUnknown") ?? "",
    seniorityUnknown: params.get("seniorityUnknown") ?? "",
    contractUnknown: params.get("contractUnknown") ?? "",
  }));
  const pool = getAuthPool();
  const { category, areas } = await getJobAreas(pool);
  // Vagas de recrutadores entram na mesma lista (id recruiter-<n>).
  const base = await getPublicSetup(pool);
  const setup = { ...base, recruiter: await hasActiveRecruiterJobs(pool, base) };
  const query = buildJobsQuery(filters, { salary: false, category, origin: setup.recruiter });
  const from = jobsFrom(setup, { salary: false, category, description: true });
  // Para "mais compatíveis", o banco todo é pré-ordenado pelas habilidades da pessoa.
  // Quem confirma os filtros escolhidos (e não só "não informa") vem antes de tudo.
  const skills = sort === "match" ? profile.skills.slice(0, 15) : [];
  const confirmFirst = query.confirmed !== "0" ? `${query.confirmed} DESC, ` : "";
  const skillOrder = skills.length ? `(${skills.map(() => "COALESCE(title LIKE ? OR description LIKE ?, 0)").join(" + ")}) DESC, ` : "";
  const [rows] = await pool.query<JobRow[]>(
    `SELECT ${columns(originSelect(setup.recruiter))}${category ? ", category" : ""}, ${query.confirmed} AS confirmed FROM ${from} ${query.where}
     ORDER BY ${confirmFirst}${skillOrder}${query.sortBy} LIMIT ${CANDIDATES}`,
    [
      ...query.confirmedParams, ...query.params,
      ...(confirmFirst ? query.confirmedParams : []),
      ...skills.flatMap((s) => [likePattern(s), likePattern(s)]), ...query.sortParams,
    ],
  );

  const ranked = rows.map((row) => {
    const { present, absent } = compareWithJob(profile, jobText(row));
    const description = asText(row.description);
    return {
      confirmed: Number(row.confirmed) || 0,
      job: {
        id: publicJobId(row.origin === "recruiter" ? "recruiter" : "mysql", row.id),
        title: row.title ?? "",
        company: row.company || "Empresa não informada",
        city: row.city ?? "",
        state: row.state ?? "",
        area: row.category ?? "",
        source: row.source ?? "",
        mode: toMode(row.work_mode),
        seniority: toSeniority(row),
        contract: toContract(row.employment_type),
        skills: [],
        description: description.length > 180 ? `${description.slice(0, 177)}...` : description,
      },
      score: matchScore(present.length, absent.length),
      matched: present.map((r) => r.term),
      missing: absent.map((r) => r.term),
    };
  });
  // A ordenação do JS é estável: empates mantêm a ordem que veio do banco.
  if (sort === "match") ranked.sort((a, b) => b.confirmed - a.confirmed || b.score - a.score || b.matched.length - a.matched.length);

  // Duas etapas: o banco e os termos escolhem os melhores candidatos; o serviço de IA refaz a nota deles.
  let engine: "python" | "rules" = "rules";
  if (sort === "match") {
    const texts = new Map(rows.map((row) => [publicJobId(row.origin === "recruiter" ? "recruiter" : "mysql", row.id), jobText(row)]));
    const batch = ranked.slice(0, SERVICE_BATCH);
    const refined = await refineWithService(profile, batch.map((r) => ({ id: r.job.id, title: r.job.title, description: (texts.get(r.job.id)?.description ?? "").slice(0, 6000) })));
    if (refined) {
      engine = "python";
      for (const item of batch) {
        const better = refined.get(item.job.id);
        if (better) Object.assign(item, { score: better.score, matched: better.present, missing: better.absent });
      }
      batch.sort((a, b) => b.confirmed - a.confirmed || b.score - a.score || b.matched.length - a.matched.length);
      ranked.splice(0, batch.length, ...batch);
    }
  }
  return { jobs: ranked.slice(0, TOP).map(({ confirmed, ...rest }) => { void confirmed; return rest; }), areas, engine };
}

export async function findJobText(jobId: string) {
  const job = await findPublicJob(getAuthPool(), jobId, 8000);
  return job ? jobText(job) : null;
}
