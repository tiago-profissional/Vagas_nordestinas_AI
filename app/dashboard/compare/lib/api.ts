import type { JobFilters, RankedJob, Resume } from "../data/types";
import type { Evidence } from "../../../lib/resume-compare";

export const EMPTY_FILTERS: JobFilters = {
  q: "",
  area: "",
  location: "",
  mode: "",
  seniority: "",
  contract: "",
  modeUnknown: true,
  seniorityUnknown: true,
  contractUnknown: true,
  sort: "match",
};

export interface JobExplanation {
  /** "python" = nota do serviço de IA (termos + semelhança de texto); "rules" = só termos. */
  engine?: "python" | "rules";
  components?: Record<string, number>;
  score: number;
  matched_skills: Evidence[];
  missing_gaps: string[];
  disclaimer: string;
}

export class CompareError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function get<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal, credentials: "same-origin" });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    throw new CompareError(data?.message || "Não foi possível carregar a comparação.", response.status);
  }
  return data as T;
}

// Currículo confirmado (null se ainda não houver), as 5 vagas mais próximas e as áreas existentes
export function fetchMatches(filters: JobFilters, signal?: AbortSignal) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value === false) params.set(key, "0"); // "não incluir" precisa ir; o padrão é incluir
    else if (typeof value === "string" && value) params.set(key, value); // filtro vazio não vai na URL
  }
  return get<{ resume: Resume | null; jobs: RankedJob[]; areas: string[]; engine?: "python" | "rules" }>(`/api/compare?${params}`, signal);
}

export function fetchJobExplanation(jobId: string, signal?: AbortSignal) {
  return get<JobExplanation>(`/api/compare/${encodeURIComponent(jobId)}`, signal);
}
