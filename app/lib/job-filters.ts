/**
 * Card #76: filtros e ordenação da busca de vagas. Módulo puro (sem
 * imports), usado pela tela (URL) e pelo servidor (SQL), testado em
 * scripts/tests/unit-76.mjs.
 *
 * Regras: valor inválido na URL é ignorado, sem erro. O SQL só recebe texto
 * do usuário como parâmetro; colunas e ordenação vêm de listas fechadas.
 */

export const NORDESTE_FIRST_STATES = [
  "AL", "BA", "CE", "MA", "PB", "PE", "PI", "RN", "SE",
  "AC", "AM", "AP", "DF", "ES", "GO", "MG", "MS", "MT", "PA", "PR", "RJ", "RO", "RR", "RS", "SC", "SP", "TO",
] as const;

// A tela filtra por sigla, mas o scraper grava o nome do estado por extenso.
const STATE_NAMES: Record<string, string> = {
  AC: "Acre", AL: "Alagoas", AM: "Amazonas", AP: "Amapá", BA: "Bahia", CE: "Ceará", DF: "Distrito Federal",
  ES: "Espírito Santo", GO: "Goiás", MA: "Maranhão", MG: "Minas Gerais", MS: "Mato Grosso do Sul",
  MT: "Mato Grosso", PA: "Pará", PB: "Paraíba", PE: "Pernambuco", PI: "Piauí", PR: "Paraná",
  RJ: "Rio de Janeiro", RN: "Rio Grande do Norte", RO: "Rondônia", RR: "Roraima", RS: "Rio Grande do Sul",
  SC: "Santa Catarina", SE: "Sergipe", SP: "São Paulo", TO: "Tocantins",
};

export const WORK_MODE_OPTIONS = { remote: "Remoto", hybrid: "Híbrido", onsite: "Presencial" } as const;
export const SENIORITY_FILTERS = {
  estagio: "Estágio", junior: "Júnior", pleno: "Pleno", senior: "Sênior", especialista: "Especialista",
} as const;
export const CONTRACT_FILTERS = {
  full_time: "Tempo integral", part_time: "Meio período", clt: "CLT", pj: "PJ", internship: "Estágio",
} as const;
export const PERIOD_FILTERS = { "1": "Últimas 24 horas", "7": "Últimos 7 dias", "30": "Últimos 30 dias" } as const;
export const SALARY_PRESENCE = { with: "Com salário informado", without: "Sem salário informado" } as const;
export const SORT_OPTIONS = { recent: "Mais recentes", relevance: "Relevância", salary: "Maior salário" } as const;

export const MAX_TECHS = 5;

export type JobFilters = {
  search: string;
  location: string;
  state: string;
  city: string;
  mode: string;
  seniority: string;
  employmentType: string;
  period: string;
  source: string;
  tech: string;
  minSalary: string;
  salary: string;
  sort: string;
  page: number;
};

export const EMPTY_JOB_FILTERS: JobFilters = {
  search: "", location: "", state: "", city: "", mode: "", seniority: "",
  employmentType: "", period: "", source: "", tech: "", minSalary: "", salary: "",
  sort: "recent", page: 1,
};

type ParamsReader = { get(name: string): string | null };

function clean(value: string | null, max: number) {
  return (value ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, max);
}

function oneOf(value: string | null, options: object) {
  return value !== null && Object.prototype.hasOwnProperty.call(options, value) ? value : "";
}

/** Lê a query string. Tudo que não for válido vira vazio. */
export function parseJobFilters(params: ParamsReader): JobFilters {
  const state = clean(params.get("state"), 2).toUpperCase();
  const source = clean(params.get("source"), 50);
  const minSalary = params.get("minSalary") ?? "";
  const page = params.get("page") ?? "";
  // "remote=true" é o parâmetro antigo e continua funcionando.
  const mode = oneOf(params.get("mode"), WORK_MODE_OPTIONS) || (params.get("remote") === "true" ? "remote" : "");
  return {
    search: clean(params.get("search"), 100),
    location: clean(params.get("location"), 100),
    state: (NORDESTE_FIRST_STATES as readonly string[]).includes(state) ? state : "",
    city: clean(params.get("city"), 100),
    mode,
    seniority: oneOf(params.get("seniority"), SENIORITY_FILTERS),
    employmentType: oneOf(params.get("employmentType"), CONTRACT_FILTERS),
    period: oneOf(params.get("period"), PERIOD_FILTERS),
    source: /^[\p{L}\p{N} ._-]{1,50}$/u.test(source) ? source : "",
    tech: clean(params.get("tech"), 100),
    minSalary: /^[1-9]\d{0,6}$/.test(minSalary) && Number(minSalary) <= 1_000_000 ? minSalary : "",
    salary: oneOf(params.get("salary"), SALARY_PRESENCE),
    sort: oneOf(params.get("sort"), SORT_OPTIONS) || "recent",
    page: /^[1-9]\d{0,5}$/.test(page) ? Number(page) : 1,
  };
}

/** Filtros -> query string, omitindo o que está no padrão. */
export function jobFiltersToQuery(filters: Partial<JobFilters>) {
  const params = new URLSearchParams();
  const all = { ...EMPTY_JOB_FILTERS, ...filters };
  for (const [key, value] of Object.entries(all)) {
    if (key === "page") {
      if (Number(value) > 1) params.set(key, String(value));
    } else if (key === "sort") {
      if (value !== "recent") params.set(key, String(value));
    } else if (String(value).trim()) {
      params.set(key, String(value));
    }
  }
  return params;
}

export function hasActiveJobFilters(filters: JobFilters) {
  return jobFiltersToQuery({ ...filters, page: 1, sort: "recent" }).toString() !== "";
}

export function parseTechs(value: string) {
  return value.split(",").map((t) => t.trim()).filter(Boolean).slice(0, MAX_TECHS);
}

/** Escapa curingas do LIKE para o texto do usuário valer literalmente. */
export function likePattern(value: string) {
  return `%${value.replace(/[\\%_]/g, "\\$&")}%`;
}

const MODE_VALUES: Record<string, string[]> = {
  remote: ["remote", "remoto"],
  hybrid: ["hybrid", "híbrido", "hibrido"],
  onsite: ["onsite", "on-site", "presencial"],
};

const CONTRACT_VALUES: Record<string, string[]> = {
  full_time: ["full_time", "full-time", "tempo integral"],
  part_time: ["part_time", "part-time", "meio período", "meio periodo"],
  clt: ["clt"],
  pj: ["pj"],
  internship: ["internship", "estágio", "estagio"],
};

const SENIORITY_PATTERNS: Record<string, string[]> = {
  estagio: ["%estág%", "%estag%", "%intern%", "%trainee%"],
  junior: ["%júnior%", "%junior%", "% jr%", "jr%"],
  pleno: ["%pleno%", "%mid-level%", "%mid level%", "%mid_level%"],
  senior: ["%sênior%", "%senior%", "% sr%", "sr%"],
  especialista: ["%especialista%", "%specialist%", "%staff%", "%principal%"],
};

export type JobColumns = { salary: boolean };

export type JobsQuery = {
  where: string;
  params: (string | number)[];
  orderBy: string;
  orderParams: (string | number)[];
};

const placeholders = (list: unknown[]) => list.map(() => "?").join(", ");

export function buildJobsQuery(filters: JobFilters, columns: JobColumns): JobsQuery {
  const conditions = ["title IS NOT NULL", "TRIM(title) <> ''"];
  const params: (string | number)[] = [];
  const add = (condition: string, ...values: (string | number)[]) => {
    conditions.push(condition);
    params.push(...values);
  };

  const search = filters.search.trim();
  if (search) add("(title LIKE ? OR company LIKE ?)", likePattern(search), likePattern(search));
  const location = filters.location.trim();
  if (location) add("(city LIKE ? OR state LIKE ?)", likePattern(location), likePattern(location));
  if (filters.state) add("UPPER(TRIM(state)) IN (?, ?)", filters.state, STATE_NAMES[filters.state].toUpperCase());
  if (filters.city.trim()) add("city LIKE ?", likePattern(filters.city.trim()));
  if (MODE_VALUES[filters.mode]) {
    const values = MODE_VALUES[filters.mode];
    add(`LOWER(TRIM(work_mode)) IN (${placeholders(values)})`, ...values);
  }
  if (SENIORITY_PATTERNS[filters.seniority]) {
    const patterns = SENIORITY_PATTERNS[filters.seniority];
    add(
      `(${patterns.map(() => "(LOWER(seniority) LIKE ? OR LOWER(title) LIKE ?)").join(" OR ")})`,
      ...patterns.flatMap((p) => [p, p]),
    );
  }
  if (CONTRACT_VALUES[filters.employmentType]) {
    const values = CONTRACT_VALUES[filters.employmentType];
    add(`LOWER(TRIM(employment_type)) IN (${placeholders(values)})`, ...values);
  }
  if (filters.period) {
    add("COALESCE(published_at, fetched_at) >= (NOW() - INTERVAL ? DAY)", Number(filters.period));
  }
  if (filters.source) add("source = ?", filters.source);
  const techs = parseTechs(filters.tech);
  if (techs.length) {
    add(
      `(${techs.map(() => "(title LIKE ? OR description LIKE ?)").join(" OR ")})`,
      ...techs.flatMap((t) => [likePattern(t), likePattern(t)]),
    );
  }
  if (columns.salary) {
    if (filters.minSalary) add("COALESCE(salary_max, salary_min) >= ?", Number(filters.minSalary));
    if (filters.salary === "with") add("COALESCE(salary_max, salary_min) > 0");
    if (filters.salary === "without") add("COALESCE(salary_max, salary_min, 0) = 0");
  }

  const recent = "COALESCE(published_at, fetched_at) DESC, id DESC";
  let orderBy = recent;
  const orderParams: (string | number)[] = [];
  const terms = [search, ...techs].filter(Boolean);
  if (filters.sort === "relevance" && terms.length) {
    orderBy = `(${terms
      .map(() => "(title LIKE ?) * 3 + (company LIKE ?) * 2 + COALESCE(description LIKE ?, 0)")
      .join(" + ")}) DESC, ${recent}`;
    orderParams.push(...terms.flatMap((t) => [likePattern(t), likePattern(t), likePattern(t)]));
  } else if (filters.sort === "salary" && columns.salary) {
    orderBy = `COALESCE(salary_max, salary_min, 0) DESC, ${recent}`;
  }

  return { where: `WHERE ${conditions.join(" AND ")}`, params, orderBy, orderParams };
}

export type FilterableJob = Record<string, unknown>;

const norm = (value: unknown) =>
  String(value ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** Mesmos filtros aplicados em memória (fonte alternativa, sem banco). */
export function filterJobsLocally<T extends FilterableJob>(jobs: T[], filters: JobFilters, now = new Date()): T[] {
  const matches = jobs.filter((job) => {
    const title = norm(job.title);
    const company = norm(job.company);
    const city = norm(job.city);
    const state = norm(job.state);
    const place = `${city} ${state} ${norm(job.location)}`;
    const body = `${title} ${norm(job.description)} ${norm(Array.isArray(job.skills) ? job.skills.join(" ") : job.skills)}`;
    if (filters.search.trim() && !title.includes(norm(filters.search)) && !company.includes(norm(filters.search))) return false;
    if (filters.location.trim() && !place.includes(norm(filters.location))) return false;
    if (filters.state && state !== norm(filters.state) && state !== norm(STATE_NAMES[filters.state])) return false;
    if (filters.city.trim() && !place.includes(norm(filters.city))) return false;
    if (MODE_VALUES[filters.mode]) {
      const mode = norm(job.work_mode ?? job.workModel ?? job.work_model);
      if (!MODE_VALUES[filters.mode].map(norm).includes(mode)) return false;
    }
    if (SENIORITY_PATTERNS[filters.seniority]) {
      const level = `${norm(job.seniority)} ${title}`;
      const words = SENIORITY_PATTERNS[filters.seniority].map((p) => norm(p.replace(/%/g, "")));
      if (!words.some((w) => new RegExp(`(^|[^a-z0-9])${w}`).test(level))) return false;
    }
    if (CONTRACT_VALUES[filters.employmentType]) {
      const type = norm(job.employment_type ?? job.contractType ?? job.type);
      if (!CONTRACT_VALUES[filters.employmentType].map(norm).includes(type)) return false;
    }
    if (filters.period) {
      const posted = new Date(String(job.published_at ?? job.posted_at ?? "")).getTime();
      if (!Number.isFinite(posted) || now.getTime() - posted > Number(filters.period) * 86_400_000) return false;
    }
    if (filters.source && norm(job.source) !== norm(filters.source)) return false;
    const techs = parseTechs(filters.tech).map(norm);
    if (techs.length && !techs.some((t) => body.includes(t))) return false;
    const salary = Number(job.salary_max ?? job.salary_min ?? 0) || 0;
    if (filters.minSalary && salary < Number(filters.minSalary)) return false;
    if (filters.salary === "with" && salary <= 0) return false;
    if (filters.salary === "without" && salary > 0) return false;
    return true;
  });

  const time = (job: T) => new Date(String(job.published_at ?? job.posted_at ?? "")).getTime() || 0;
  if (filters.sort === "salary") {
    return matches.sort((a, b) => (Number(b.salary_max ?? b.salary_min) || 0) - (Number(a.salary_max ?? a.salary_min) || 0));
  }
  if (filters.sort === "relevance") {
    const terms = [filters.search, ...parseTechs(filters.tech)].map(norm).filter(Boolean);
    const score = (job: T) => terms.reduce((sum, t) =>
      sum + (norm(job.title).includes(t) ? 3 : 0) + (norm(job.company).includes(t) ? 2 : 0) + (norm(job.description).includes(t) ? 1 : 0), 0);
    return matches.sort((a, b) => score(b) - score(a) || time(b) - time(a));
  }
  return matches.sort((a, b) => time(b) - time(a));
}
