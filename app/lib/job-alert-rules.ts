/**
 * Card #57: regras dos alertas de vagas. Módulo puro (sem imports),
 * testado em scripts/tests/unit-57.mjs.
 */

export const ALERT_FREQUENCIES = ["daily", "weekly"] as const;
export const ALERT_CHANNELS = ["email"] as const;
export const ALERT_WORK_MODELS = ["remote", "hybrid", "onsite"] as const;
export const ALERT_SENIORITIES = ["estagio", "junior", "pleno", "senior", "especialista"] as const;
export const MAX_ALERTS_PER_USER = 10;
export const MAX_ALERT_SALARY = 1_000_000;

export type AlertInput = {
  name: string;
  keywords: string;
  location: string;
  work_model: (typeof ALERT_WORK_MODELS)[number] | null;
  seniority: (typeof ALERT_SENIORITIES)[number] | null;
  min_salary: number | null;
  frequency: (typeof ALERT_FREQUENCIES)[number];
  channel: (typeof ALERT_CHANNELS)[number];
};

export type AlertValidation = { ok: true; value: AlertInput } | { ok: false; message: string };

function text(value: unknown, max: number): string | null {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") return null;
  const clean = value.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, " ")
    .replace(/\s+/g, " ").trim();
  return clean.length > max ? null : clean;
}

function option<T extends string>(value: unknown, list: readonly T[]): T | null | undefined {
  if (value === undefined || value === null || value === "") return null;
  return typeof value === "string" && (list as readonly string[]).includes(value) ? (value as T) : undefined;
}

export function validateAlertInput(raw: unknown): AlertValidation {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return { ok: false, message: "Dados do alerta inválidos." };
  }
  const data = raw as Record<string, unknown>;
  const name = text(data.name, 120);
  if (!name) return { ok: false, message: "Dê um nome ao alerta (até 120 caracteres)." };
  const keywords = text(data.keywords, 255);
  if (keywords === null) return { ok: false, message: "Palavras-chave inválidas (até 255 caracteres)." };
  const location = text(data.location, 255);
  if (location === null) return { ok: false, message: "Local inválido (até 255 caracteres)." };
  const workModel = option(data.work_model, ALERT_WORK_MODELS);
  if (workModel === undefined) return { ok: false, message: "Modalidade inválida." };
  const seniority = option(data.seniority, ALERT_SENIORITIES);
  if (seniority === undefined) return { ok: false, message: "Senioridade inválida." };
  let minSalary: number | null = null;
  if (data.min_salary !== undefined && data.min_salary !== null && data.min_salary !== "") {
    const number = typeof data.min_salary === "number" ? data.min_salary : Number.NaN;
    if (!Number.isInteger(number) || number < 0 || number > MAX_ALERT_SALARY) {
      return { ok: false, message: "Salário mínimo inválido." };
    }
    minSalary = number;
  }
  const frequency = option(data.frequency, ALERT_FREQUENCIES);
  if (!frequency) return { ok: false, message: "Frequência inválida." };
  const channel = data.channel === undefined ? "email" : option(data.channel, ALERT_CHANNELS);
  if (!channel) return { ok: false, message: "Canal inválido." };
  if (!keywords && !location && !workModel && !seniority && minSalary === null) {
    return { ok: false, message: "Escolha pelo menos um filtro para o alerta." };
  }
  return {
    ok: true,
    value: { name, keywords, location, work_model: workModel, seniority, min_salary: minSalary, frequency, channel },
  };
}

export type AlertFilters = Pick<AlertInput, "keywords" | "location" | "work_model" | "seniority" | "min_salary">;

export type AlertJob = {
  title?: string | null;
  company?: string | null;
  description?: string | null;
  city?: string | null;
  state?: string | null;
  location?: string | null;
  work_mode?: string | null;
  seniority?: string | null;
  salary_max?: number | null;
  salary_min?: number | null;
};

export function normalize(value: unknown) {
  return String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

const WORK_MODEL_WORDS: Record<(typeof ALERT_WORK_MODELS)[number], string[]> = {
  remote: ["remoto", "remote", "home office", "anywhere"],
  hybrid: ["hibrido", "hybrid"],
  onsite: ["presencial", "onsite", "on-site"],
};

const SENIORITY_WORDS: Record<(typeof ALERT_SENIORITIES)[number], string[]> = {
  estagio: ["estagio", "estagiario", "intern", "trainee"],
  junior: ["junior", "jr"],
  pleno: ["pleno", "mid", "mid-level"],
  senior: ["senior", "sr"],
  especialista: ["especialista", "specialist", "staff", "principal"],
};

function hasWord(haystack: string, word: string) {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${escaped}($|[^a-z0-9])`).test(haystack);
}

/**
 * Critério do card: alerta só envia vaga DENTRO dos filtros salvos.
 * Todos os filtros preenchidos precisam bater. Palavras-chave separadas por
 * vírgula: basta uma delas. Sem salário na vaga, não passa num filtro de
 * salário (não dá para afirmar que atende).
 */
export function jobMatchesAlert(job: AlertJob, alert: AlertFilters) {
  const words = normalize(alert.keywords).split(",").map((w) => w.trim()).filter(Boolean);
  if (words.length) {
    const body = normalize(`${job.title} ${job.company} ${job.description}`);
    if (!words.some((word) => hasWord(body, word))) return false;
  }
  if (alert.location) {
    const place = normalize(`${job.location ?? ""} ${job.city ?? ""} ${job.state ?? ""}`);
    if (!hasWord(place, normalize(alert.location))) return false;
  }
  if (alert.work_model) {
    const mode = normalize(`${job.work_mode ?? ""} ${job.location ?? ""}`);
    if (!WORK_MODEL_WORDS[alert.work_model].some((word) => hasWord(mode, word))) return false;
  }
  if (alert.seniority) {
    const level = normalize(`${job.seniority ?? ""} ${job.title ?? ""}`);
    if (!SENIORITY_WORDS[alert.seniority].some((word) => hasWord(level, word))) return false;
  }
  if (alert.min_salary !== null && alert.min_salary !== undefined) {
    const best = Number(job.salary_max ?? job.salary_min ?? Number.NaN);
    if (!Number.isFinite(best) || best < alert.min_salary) return false;
  }
  return true;
}

/** Um alerta está "na hora" de ser enviado? */
export function isAlertDue(
  alert: { active: boolean; frequency: string; last_sent_at: Date | string | null },
  now: Date,
) {
  if (!alert.active) return false;
  if (!alert.last_sent_at) return true;
  const last = new Date(alert.last_sent_at).getTime();
  if (Number.isNaN(last)) return true;
  const days = alert.frequency === "daily" ? 1 : 7;
  return now.getTime() - last >= days * 24 * 60 * 60 * 1000;
}
