/**
 * Otimizar currículo: o lado do Next.js. O prompt, a chamada ao modelo e as travas contra
 * invenção ficam no serviço de IA (ai-service, optimize_service.py). Aqui: escolher o que pode
 * sair, montar o pedido, conferir a forma da resposta e aplicar o que a pessoa aceitou. Módulo puro.
 */
import { redact, resumeSourceText } from "./resume-guard";
import type { ResumeProfile } from "./resume-profile";

export const OPTIMIZE_DISCLAIMER =
  "As sugestões são um rascunho: confira cada uma antes de aceitar. Elas não indicam chance de contratação.";

export type Passage = { id: string; label: string; before: string; source: string };
export type Rewrite = { id: string; text: string };
export type Suggestion = { id: string; label: string; before: string; after: string };
export type Discarded = { id: string; label: string; reasons: string[] };

export function passages(profile: ResumeProfile): Passage[] {
  return [
    { id: "summary", label: "Resumo", before: profile.summary, source: resumeSourceText(profile) },
    ...profile.experience.map((e, i) => ({
      id: `experience:${i}`, label: `Experiência: ${e.title || e.company}`, before: e.description,
      source: [e.title, e.company, e.period, e.description].join("\n"),
    })),
    ...profile.projects.map((p, i) => ({
      id: `project:${i}`, label: `Projeto: ${p.name}`, before: p.description, source: `${p.name}\n${p.description}`,
    })),
  ].filter((p) => p.before.trim());
}

/** Trecho com nome, e-mail, telefone ou link não é enviado à IA. */
export const sendablePassages = (profile: ResumeProfile) =>
  passages(profile).filter((p) => redact(p.before, profile.name) === p.before);

const cut = (value: string, max: number) => value.slice(0, max);

/** O que sai para o serviço, dentro dos limites dele (acima disso o serviço recusa o pedido). */
export function buildOptimizeRequest(list: Passage[], job: { title: string; description: string } | null, name: string) {
  return {
    passages: list.slice(0, 60).map((p) => ({ id: p.id, label: cut(p.label, 200), before: cut(p.before, 6000), source: cut(p.source, 60_000) })),
    ...(job ? { job: { title: cut(job.title, 300), description: cut(job.description, 30_000) } } : {}),
    name: cut(name, 200),
  };
}

const isStrings = (value: unknown): value is string[] => Array.isArray(value) && value.every((v) => typeof v === "string");

/** Não confia no serviço: confere a forma e que cada sugestão fala de um trecho que existe. */
export function readOptimizeReview(value: unknown, list: Passage[]): { suggestions: Suggestion[]; discarded: Discarded[] } | null {
  const body = value as { suggestions?: unknown; discarded?: unknown } | null;
  if (!body || !Array.isArray(body.suggestions) || !Array.isArray(body.discarded)) return null;
  const known = new Map(list.map((p) => [p.id, p]));
  const suggestions: Suggestion[] = [];
  for (const item of body.suggestions as Record<string, unknown>[]) {
    const passage = typeof item?.id === "string" ? known.get(item.id) : undefined;
    if (!passage || typeof item.after !== "string" || !item.after.trim()) return null;
    suggestions.push({ id: passage.id, label: passage.label, before: passage.before, after: item.after });
  }
  const discarded: Discarded[] = [];
  for (const item of body.discarded as Record<string, unknown>[]) {
    const passage = typeof item?.id === "string" ? known.get(item.id) : undefined;
    if (!passage || !isStrings(item.reasons)) return null;
    discarded.push({ id: passage.id, label: passage.label, reasons: item.reasons.slice(0, 20) });
  }
  return { suggestions, discarded };
}

/** Forma das reescritas que voltam do navegador. As travas de conteúdo rodam no serviço. */
export function parseRewrites(value: unknown): Rewrite[] | null {
  const list = (value as { rewrites?: unknown } | null)?.rewrites;
  if (!Array.isArray(list) || list.length > 60) return null;
  const valid = list.every((r) => r && typeof r.id === "string" && typeof r.text === "string" && r.text.length <= 3000);
  return valid ? (list as Rewrite[]).map((r) => ({ id: r.id, text: r.text.trim() })) : null;
}

/** Aplica reescritas já validadas; o perfil recebido não é alterado. */
export function applyRewrites(profile: ResumeProfile, accepted: Rewrite[]): ResumeProfile {
  const next: ResumeProfile = {
    ...profile,
    experience: profile.experience.map((e) => ({ ...e })),
    projects: profile.projects.map((p) => ({ ...p })),
  };
  for (const { id, text } of accepted) {
    const [kind, index] = id.split(":");
    if (kind === "summary") next.summary = text;
    else if (kind === "experience" && next.experience[Number(index)]) next.experience[Number(index)].description = text;
    else if (kind === "project" && next.projects[Number(index)]) next.projects[Number(index)].description = text;
  }
  return next;
}
