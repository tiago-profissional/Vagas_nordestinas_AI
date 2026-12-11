/**
 * Fase 3.1: dados pessoais e diferença entre textos. Módulo puro.
 *
 * As travas contra invenção da IA (número, habilidade, nome e cargo que não estão no currículo)
 * vivem no serviço de IA: ai-service/app/guards/invention.py.
 */
import type { ResumeProfile } from "./resume-profile";

export const NAME_MARKER = "[[NOME]]";

// ---------------------------------------------------------------- dados pessoais

const EMAIL = /[^\s@<>]+@[^\s@<>]+\.[a-z]{2,}/gi;
const PHONE = /(?:\(\d{2}\)\s*|\+\d{1,3}[\s-]*)(?:\d[\s-]*){7,10}\d|\b9\d{4}-?\d{4}\b|\b\d{10,13}\b/g;
const LINK = /(?:https?:\/\/|www\.|linkedin\.com|github\.com)\S*/gi;
const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\x5c]/g, "\x5c$&");

/** Tira nome, e-mail, telefone e links antes de qualquer texto sair para a IA. */
export function redact(text: string, name: string) {
  let out = text.replace(EMAIL, "[e-mail]").replace(LINK, "[link]").replace(PHONE, "[telefone]");
  const full = name.trim();
  const first = full.split(/\s+/)[0] ?? "";
  for (const part of [full, first]) {
    if (part.length < 3) continue;
    out = out.replace(new RegExp(`(?<![\\p{L}])${escapeRegex(part)}(?![\\p{L}])`, "giu"), NAME_MARKER);
  }
  return out;
}

/** Currículo em texto, sem os campos de contato. */
export function resumeSourceText(profile: ResumeProfile) {
  return redact(
    [
      profile.summary,
      profile.totalExperience,
      profile.skills.join(", "),
      profile.languages.join(", "),
      ...profile.experience.map((e) => [e.title, e.company, e.period, e.description].join("\n")),
      ...profile.education.map((e) => [e.course, e.institution, e.period].join("\n")),
      ...profile.projects.map((p) => [p.name, p.description].join("\n")),
    ].filter(Boolean).join("\n"),
    profile.name,
  );
}

// ---------------------------------------------------------------- antes x depois

export type DiffPart = { text: string; type: "same" | "added" | "removed" };

/** Diferença palavra por palavra, para a tela destacar o que mudou. */
export function diffWords(before: string, after: string): DiffPart[] {
  const a = before.split(/(\s+)/).filter(Boolean);
  const b = after.split(/(\s+)/).filter(Boolean);
  const table = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      table[i][j] = a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const parts: DiffPart[] = [];
  const push = (text: string, type: DiffPart["type"]) => {
    const last = parts[parts.length - 1];
    if (last?.type === type) last.text += text;
    else parts.push({ text, type });
  };
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) { push(a[i], "same"); i++; j++; }
    else if (j >= b.length || (i < a.length && table[i + 1][j] >= table[i][j + 1])) push(a[i++], "removed");
    else push(b[j++], "added");
  }
  return parts;
}
