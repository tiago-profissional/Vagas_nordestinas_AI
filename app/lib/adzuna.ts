/**
 * Reconhece vagas vindas da Adzuna. Vagas salvas, histórico e candidaturas não
 * guardam a fonte, só o link; por isso o endereço também vale. Módulo puro,
 * testado em scripts/tests/unit-adzuna.mjs.
 */
export function isFromAdzuna(source?: string | null, url?: string | null) {
  if (source?.trim().toLowerCase() === "adzuna") return true;
  try {
    return /(^|\.)adzuna\.(com\.br|com|co\.uk)$/.test(new URL(url ?? "").hostname);
  } catch {
    return false;
  }
}
