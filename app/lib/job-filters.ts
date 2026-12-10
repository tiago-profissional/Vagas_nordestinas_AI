/**
 * Card #76: filtros e ordenação da busca de vagas. Módulo puro (só importa
 * a regra de vaga ativa), usado pela tela (URL) e pelo servidor (SQL), testado em
 * scripts/tests/unit-76.mjs.
 *
 * Regras: valor inválido na URL é ignorado, sem erro. O SQL só recebe texto
 * do usuário como parâmetro; colunas e ordenação vêm de listas fechadas.
 */

import { ACTIVE_JOB_CONDITION } from "./job-active";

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
  area: string;
  minSalary: string;
  salary: string;
  /** "Incluir vagas que não informam" de cada filtro; ligado por padrão. */
  modeUnknown: boolean;
  seniorityUnknown: boolean;
  contractUnknown: boolean;
  sort: string;
  page: number;
};

export const EMPTY_JOB_FILTERS: JobFilters = {
  search: "", location: "", state: "", city: "", mode: "", seniority: "",
  employmentType: "", period: "", source: "", area: "", minSalary: "", salary: "",
  modeUnknown: true, seniorityUnknown: true, contractUnknown: true,
  sort: "recent", page: 1,
};

// Cada opção "incluir" só vale (e só vai para a URL) com o seu filtro escolhido.
const UNKNOWN_FLAGS = { modeUnknown: "mode", seniorityUnknown: "seniority", contractUnknown: "employmentType" } as const;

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
  const area = clean(params.get("area"), 50);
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
    area: /^[\p{L}\p{N} ._&/,()+-]{1,50}$/u.test(area) ? area : "",
    minSalary: /^[1-9]\d{0,6}$/.test(minSalary) && Number(minSalary) <= 1_000_000 ? minSalary : "",
    salary: oneOf(params.get("salary"), SALARY_PRESENCE),
    modeUnknown: params.get("modeUnknown") !== "0",
    seniorityUnknown: params.get("seniorityUnknown") !== "0",
    contractUnknown: params.get("contractUnknown") !== "0",
    sort: oneOf(params.get("sort"), SORT_OPTIONS) || "recent",
    page: /^[1-9]\d{0,5}$/.test(page) ? Number(page) : 1,
  };
}

/** Filtros -> query string, omitindo o que está no padrão. */
export function jobFiltersToQuery(filters: Partial<JobFilters>) {
  const params = new URLSearchParams();
  const all = { ...EMPTY_JOB_FILTERS, ...filters };
  for (const [key, value] of Object.entries(all)) {
    if (key in UNKNOWN_FLAGS) {
      if (value === false && all[UNKNOWN_FLAGS[key as keyof typeof UNKNOWN_FLAGS]]) params.set(key, "0");
    } else if (key === "page") {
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

// Palavras inteiras: "Internet" não é estágio e "Internação" também não.
const SENIORITY_WORDS: Record<string, string> = {
  estagio: "estágio|estagio|estagiário|estagiario|estagiária|estagiaria|intern|internship|trainee",
  junior: "júnior|junior|jr",
  pleno: "pleno|plena|mid[-_ ]?level",
  senior: "sênior|senior|sr",
  especialista: "especialista|specialist",
};
// No título, "principal" e "staff" têm outro sentido fora da tecnologia.
const SENIORITY_COLUMN_ONLY: Record<string, string> = { especialista: "|staff|principal" };

// Mesma expressão no MariaDB, no MySQL 8 e no JavaScript.
const wordPattern = (words: string) => `(^|[^a-z0-9])(${words})s?([^a-z0-9]|$)`;
const ANY_LEVEL_IN_TITLE = wordPattern(Object.values(SENIORITY_WORDS).join("|"));

// O que conta como "a vaga não informa". Nenhum valor é suposto no lugar.
const UNKNOWN_VALUES = ["", "não informado", "nao informado", "nao_informado", "unknown", "not_specified"];

/** `origin`: a lista junta vagas coletadas e de recrutadores (ids repetem entre as duas tabelas). */
export type JobColumns = { salary: boolean; category?: boolean; origin?: boolean };

export type JobsQuery = {
  where: string;
  params: (string | number)[];
  /** Ordem completa: primeiro quem confirma o filtro, depois a ordenação escolhida. */
  orderBy: string;
  orderParams: (string | number)[];
  /** Só a ordenação escolhida (recentes, relevância, salário), sem o "confirma o filtro". */
  sortBy: string;
  sortParams: (string | number)[];
  /** Quantos dos filtros escolhidos a vaga confirma (0 se nenhum aceita "não informa"). */
  confirmed: string;
  confirmedParams: (string | number)[];
  /** A ordenação lê a descrição: a lista precisa trazer essa coluna. */
  needsDescription: boolean;
};

const placeholders = (list: unknown[]) => list.map(() => "?").join(", ");

export function buildJobsQuery(filters: JobFilters, columns: JobColumns): JobsQuery {
  // Só vagas ativas (45 dias em UTC, URL http/https): ver job-active.ts
  // Com a união (`origin`), a regra de ativa já está dentro do ramo `jobs` da união: a vaga de
  // recrutador não tem source_url nem prazo de 45 dias, só o status "Ativa".
  const conditions = ["title IS NOT NULL", "TRIM(title) <> ''"];
  if (!columns.origin) conditions.push(ACTIVE_JOB_CONDITION);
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
  // Filtros que aceitam vaga sem o dado: a vaga que CONFIRMA o valor vai na frente.
  const confirms: { sql: string; params: (string | number)[] }[] = [];
  const addValues = (column: string, accepted: string[], includeUnknown: boolean) => {
    const known = `LOWER(TRIM(COALESCE(${column}, ''))) IN (${placeholders(accepted)})`;
    if (!includeUnknown) return add(known, ...accepted);
    const values = [...accepted, ...UNKNOWN_VALUES];
    add(`LOWER(TRIM(COALESCE(${column}, ''))) IN (${placeholders(values)})`, ...values);
    confirms.push({ sql: known, params: accepted });
  };

  if (MODE_VALUES[filters.mode]) addValues("work_mode", MODE_VALUES[filters.mode], filters.modeUnknown);
  if (SENIORITY_WORDS[filters.seniority]) {
    const inTitle = SENIORITY_WORDS[filters.seniority];
    const inColumn = inTitle + (SENIORITY_COLUMN_ONLY[filters.seniority] ?? "");
    const known = "(LOWER(COALESCE(seniority, '')) REGEXP ? OR LOWER(title) REGEXP ?)";
    const knownParams = [wordPattern(inColumn), wordPattern(inTitle)];
    if (filters.seniorityUnknown) {
      // Não informa: campo vazio E nenhum nível escrito no título.
      add(
        `(${known} OR (LOWER(TRIM(COALESCE(seniority, ''))) IN (${placeholders(UNKNOWN_VALUES)}) AND LOWER(title) NOT REGEXP ?))`,
        ...knownParams, ...UNKNOWN_VALUES, ANY_LEVEL_IN_TITLE,
      );
      confirms.push({ sql: known, params: knownParams });
    } else {
      add(known, ...knownParams);
    }
  }
  if (CONTRACT_VALUES[filters.employmentType]) {
    addValues("employment_type", CONTRACT_VALUES[filters.employmentType], filters.contractUnknown);
  }
  if (filters.period) {
    add("COALESCE(published_at, fetched_at) >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL ? DAY)", Number(filters.period));
  }
  if (filters.source) add("source = ?", filters.source);
  // A área só existe depois da migration que cria jobs.category.
  if (filters.area && columns.category) add("category = ?", filters.area);
  if (columns.salary) {
    if (filters.minSalary) add("COALESCE(salary_max, salary_min) >= ?", Number(filters.minSalary));
    if (filters.salary === "with") add("COALESCE(salary_max, salary_min) > 0");
    if (filters.salary === "without") add("COALESCE(salary_max, salary_min, 0) = 0");
  }

  const recent = `COALESCE(published_at, fetched_at) DESC, id DESC${columns.origin ? ", origin DESC" : ""}`;
  let sortBy = recent;
  const sortParams: (string | number)[] = [];
  const terms = [search].filter(Boolean);
  if (filters.sort === "relevance" && terms.length) {
    sortBy = `(${terms
      .map(() => "(title LIKE ?) * 3 + (company LIKE ?) * 2 + COALESCE(description LIKE ?, 0)")
      .join(" + ")}) DESC, ${recent}`;
    sortParams.push(...terms.flatMap((t) => [likePattern(t), likePattern(t), likePattern(t)]));
  } else if (filters.sort === "salary" && columns.salary) {
    sortBy = `COALESCE(salary_max, salary_min, 0) DESC, ${recent}`;
  }

  const confirmed = confirms.length ? `(${confirms.map((c) => `(${c.sql})`).join(" + ")})` : "0";
  const confirmedParams = confirms.flatMap((c) => c.params);
  return {
    where: `WHERE ${conditions.join(" AND ")}`,
    params,
    orderBy: confirms.length ? `${confirmed} DESC, ${sortBy}` : sortBy,
    orderParams: confirms.length ? [...confirmedParams, ...sortParams] : sortParams,
    sortBy,
    sortParams,
    confirmed,
    confirmedParams,
    needsDescription: sortParams.length > 0,
  };
}

export type FilterableJob = Record<string, unknown>;

const norm = (value: unknown) =>
  String(value ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

const unknown = (value: string) => UNKNOWN_VALUES.map(norm).includes(value);
const accepts = (value: string, accepted: string[], includeUnknown: boolean) =>
  accepted.map(norm).includes(value) || (includeUnknown && unknown(value));

const wordTest = (pattern: string, text: string) => new RegExp(norm(pattern)).test(text);

/** Quantos dos filtros (que aceitam "não informa") a vaga realmente confirma. */
function confirmedCount(job: FilterableJob, filters: JobFilters) {
  let count = 0;
  if (MODE_VALUES[filters.mode] && filters.modeUnknown) {
    count += MODE_VALUES[filters.mode].map(norm).includes(norm(job.work_mode ?? job.workModel ?? job.work_model)) ? 1 : 0;
  }
  if (SENIORITY_WORDS[filters.seniority] && filters.seniorityUnknown) {
    const words = SENIORITY_WORDS[filters.seniority];
    const column = wordTest(wordPattern(words + (SENIORITY_COLUMN_ONLY[filters.seniority] ?? "")), norm(job.seniority));
    count += column || wordTest(wordPattern(words), norm(job.title)) ? 1 : 0;
  }
  if (CONTRACT_VALUES[filters.employmentType] && filters.contractUnknown) {
    count += CONTRACT_VALUES[filters.employmentType].map(norm).includes(norm(job.employment_type ?? job.contractType ?? job.type)) ? 1 : 0;
  }
  return count;
}

/** Mesmos filtros aplicados em memória (fonte alternativa, sem banco). */
export function filterJobsLocally<T extends FilterableJob>(jobs: T[], filters: JobFilters, now = new Date()): T[] {
  const matches = jobs.filter((job) => {
    const title = norm(job.title);
    const company = norm(job.company);
    const city = norm(job.city);
    const state = norm(job.state);
    const place = `${city} ${state} ${norm(job.location)}`;
    if (filters.search.trim() && !title.includes(norm(filters.search)) && !company.includes(norm(filters.search))) return false;
    if (filters.location.trim() && !place.includes(norm(filters.location))) return false;
    if (filters.state && state !== norm(filters.state) && state !== norm(STATE_NAMES[filters.state])) return false;
    if (filters.city.trim() && !place.includes(norm(filters.city))) return false;
    if (MODE_VALUES[filters.mode]) {
      const mode = norm(job.work_mode ?? job.workModel ?? job.work_model);
      if (!accepts(mode, MODE_VALUES[filters.mode], filters.modeUnknown)) return false;
    }
    if (SENIORITY_WORDS[filters.seniority]) {
      const column = norm(job.seniority);
      const words = SENIORITY_WORDS[filters.seniority];
      const known = new RegExp(norm(wordPattern(words + (SENIORITY_COLUMN_ONLY[filters.seniority] ?? "")))).test(column)
        || new RegExp(norm(wordPattern(words))).test(title);
      const silent = unknown(column) && !new RegExp(norm(ANY_LEVEL_IN_TITLE)).test(title);
      if (!known && !(filters.seniorityUnknown && silent)) return false;
    }
    if (CONTRACT_VALUES[filters.employmentType]) {
      const type = norm(job.employment_type ?? job.contractType ?? job.type);
      if (!accepts(type, CONTRACT_VALUES[filters.employmentType], filters.contractUnknown)) return false;
    }
    if (filters.period) {
      const posted = new Date(String(job.published_at ?? job.posted_at ?? "")).getTime();
      if (!Number.isFinite(posted) || now.getTime() - posted > Number(filters.period) * 86_400_000) return false;
    }
    if (filters.source && norm(job.source) !== norm(filters.source)) return false;
    if (filters.area && norm(job.area) !== norm(filters.area)) return false;
    const salary = Number(job.salary_max ?? job.salary_min ?? 0) || 0;
    if (filters.minSalary && salary < Number(filters.minSalary)) return false;
    if (filters.salary === "with" && salary <= 0) return false;
    if (filters.salary === "without" && salary > 0) return false;
    return true;
  });

  // Quem confirma o filtro vem primeiro; dentro de cada grupo vale a ordenação escolhida.
  const time = (job: T) => new Date(String(job.published_at ?? job.posted_at ?? "")).getTime() || 0;
  const first = (a: T, b: T) => confirmedCount(b, filters) - confirmedCount(a, filters);
  if (filters.sort === "salary") {
    return matches.sort((a, b) => first(a, b) || (Number(b.salary_max ?? b.salary_min) || 0) - (Number(a.salary_max ?? a.salary_min) || 0));
  }
  if (filters.sort === "relevance") {
    const terms = [filters.search].map(norm).filter(Boolean);
    const score = (job: T) => terms.reduce((sum, t) =>
      sum + (norm(job.title).includes(t) ? 3 : 0) + (norm(job.company).includes(t) ? 2 : 0) + (norm(job.description).includes(t) ? 1 : 0), 0);
    return matches.sort((a, b) => first(a, b) || score(b) - score(a) || time(b) - time(a));
  }
  return matches.sort((a, b) => first(a, b) || time(b) - time(a));
}

/** Algum filtro escolhido aceita vaga sem o dado: a lista vem em dois grupos. */
export function hasUnknownGroup(filters: JobFilters) {
  return Boolean(
    (MODE_VALUES[filters.mode] && filters.modeUnknown)
    || (SENIORITY_WORDS[filters.seniority] && filters.seniorityUnknown)
    || (CONTRACT_VALUES[filters.employmentType] && filters.contractUnknown),
  );
}
