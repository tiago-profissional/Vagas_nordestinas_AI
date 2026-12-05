/**
 * Card #77: idiomas, senioridade e pretensão salarial. Módulo puro (sem
 * imports), usado no servidor e no formulário; testado em unit-77.mjs.
 * Todos os campos são opcionais e privados: só aparecem para o próprio dono.
 */

export const LANGUAGES = {
  pt: "Português", en: "Inglês", es: "Espanhol", fr: "Francês",
  de: "Alemão", it: "Italiano", libras: "Libras",
} as const;

export const LANGUAGE_LEVELS = {
  basico: "Básico", intermediario: "Intermediário", avancado: "Avançado",
  fluente: "Fluente", nativo: "Nativo",
} as const;

export const SENIORITY_OPTIONS = {
  estagio: "Estágio", junior: "Júnior", pleno: "Pleno",
  senior: "Sênior", especialista: "Especialista",
} as const;

export const CURRENCIES = { BRL: "Real (R$)", USD: "Dólar (US$)", EUR: "Euro (€)" } as const;

export const MAX_SALARY = 1_000_000;

export type LanguageEntry = { code: keyof typeof LANGUAGES; level: keyof typeof LANGUAGE_LEVELS };

const has = (object: object, key: unknown): key is string =>
  typeof key === "string" && Object.prototype.hasOwnProperty.call(object, key);

/** Lista válida, sem idioma repetido; null = entrada inválida. */
export function validateLanguages(value: unknown): LanguageEntry[] | null {
  if (value === null || value === "") return [];
  if (!Array.isArray(value) || value.length > Object.keys(LANGUAGES).length) return null;
  const seen = new Set<string>();
  const result: LanguageEntry[] = [];
  for (const item of value) {
    if (typeof item !== "object" || item === null) return null;
    const { code, level } = item as { code?: unknown; level?: unknown };
    if (!has(LANGUAGES, code) || !has(LANGUAGE_LEVELS, level) || seen.has(code)) return null;
    seen.add(code);
    result.push({ code, level } as LanguageEntry);
  }
  return result;
}

export function serializeLanguages(list: LanguageEntry[]) {
  return list.length ? list.map((l) => `${l.code}:${l.level}`).join(",") : null;
}

/** Lê o texto do banco; ignora pares que não estejam na lista fechada. */
export function parseLanguages(value: unknown): LanguageEntry[] {
  if (typeof value !== "string" || !value) return [];
  const result: LanguageEntry[] = [];
  for (const part of value.split(",")) {
    const [code, level] = part.split(":");
    if (has(LANGUAGES, code) && has(LANGUAGE_LEVELS, level) && !result.some((l) => l.code === code)) {
      result.push({ code, level } as LanguageEntry);
    }
  }
  return result;
}

/** null = limpar; undefined = inválido. */
export function validateSeniority(value: unknown): string | null | undefined {
  if (value === null || value === "") return null;
  return has(SENIORITY_OPTIONS, value) ? value : undefined;
}

export type Salary = { min: number | null; max: number | null; currency: string | null };

export function validateSalary(rawMin: unknown, rawMax: unknown, rawCurrency: unknown):
  { ok: true; value: Salary } | { ok: false; message: string } {
  const read = (value: unknown) => {
    if (value === null || value === undefined || value === "") return null;
    return typeof value === "number" && Number.isInteger(value) && value > 0 && value <= MAX_SALARY
      ? value : undefined;
  };
  const min = read(rawMin);
  const max = read(rawMax);
  if (min === undefined || max === undefined) {
    return { ok: false, message: "Salário deve ser um número inteiro entre 1 e 1.000.000." };
  }
  if (min !== null && max !== null && min > max) {
    return { ok: false, message: "O salário mínimo não pode ser maior que o máximo." };
  }
  if (min === null && max === null) return { ok: true, value: { min: null, max: null, currency: null } };
  const currency = rawCurrency === null || rawCurrency === undefined || rawCurrency === "" ? "BRL" : rawCurrency;
  if (!has(CURRENCIES, currency)) return { ok: false, message: "Moeda inválida." };
  return { ok: true, value: { min, max, currency } };
}
