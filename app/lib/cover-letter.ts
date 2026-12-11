/**
 * Carta de apresentação: o lado do Next.js. O prompt, a chamada ao modelo e a revisão frase a
 * frase (nada sem origem no currículo) ficam no serviço de IA (ai-service, letter_service.py).
 * Aqui: montar o pedido, conferir a forma da resposta, o modelo sem IA e a montagem final. Módulo puro.
 */
import { compareWithJob } from "./resume-compare";
import { NAME_MARKER, resumeSourceText } from "./resume-guard";
import type { ResumeProfile } from "./resume-profile";

export const LETTER_DISCLAIMER =
  "A carta é um rascunho: leia, corrija e só envie o que for verdade. Ela não indica chance de contratação.";
export const LETTER_LANGUAGES = { pt: "português do Brasil", en: "inglês" } as const;
export type Language = keyof typeof LETTER_LANGUAGES;
export const isLanguage = (value: unknown): value is Language => value === "pt" || value === "en";

type Job = { title: string; company: string; description: string };

/** O que sai para o serviço: o currículo sem contato (nome vira marcador) e a vaga, dentro dos limites dele. */
export function buildLetterRequest(profile: ResumeProfile, job: Job, language: Language) {
  return {
    resume_text: resumeSourceText(profile).slice(0, 60_000) || "(sem texto)",
    job: { title: job.title.slice(0, 300), company: job.company.slice(0, 300), description: job.description.slice(0, 30_000) },
    language,
    name: profile.name.slice(0, 200),
  };
}

export type LetterCheck = { paragraphs: string[]; removed: { sentence: string; reasons: string[] }[] };

/** Não confia no serviço: confere a forma. null = usa o modelo sem IA. */
export function readLetterCheck(value: unknown): LetterCheck | null {
  const body = value as { paragraphs?: unknown; removed?: unknown } | null;
  if (!body || !Array.isArray(body.paragraphs) || !Array.isArray(body.removed)) return null;
  if (body.paragraphs.length > 6 || !body.paragraphs.every((p) => typeof p === "string" && p.length <= 1500)) return null;
  const removed: LetterCheck["removed"] = [];
  for (const item of body.removed as Record<string, unknown>[]) {
    if (typeof item?.sentence !== "string" || !Array.isArray(item.reasons) || !item.reasons.every((r) => typeof r === "string")) return null;
    removed.push({ sentence: item.sentence, reasons: item.reasons as string[] });
  }
  return { paragraphs: body.paragraphs as string[], removed };
}


/** Modelo sem IA: só junta dados do currículo confirmado e da vaga. */
export function templateLetter(profile: ResumeProfile, job: Job, language: Language) {
  const pt = language === "pt";
  const present = compareWithJob(profile, job).present.map((r) => r.term);
  const skills = (present.length ? present : profile.skills.slice(0, 6)).join(", ");
  const work = profile.experience[0];
  const study = profile.education[0];
  const at = (company: string) => (company ? `${pt ? " na " : " at "}${company}` : "");
  return [
    pt ? `Escrevo para me candidatar à vaga de ${job.title}${at(job.company)}.` : `I am writing to apply for the ${job.title} position${at(job.company)}.`,
    work ? `${pt ? "Entre as experiências do meu currículo está a de" : "My resume includes my work as"} ${work.title || (pt ? "profissional" : "a professional")}${at(work.company)}${work.period ? ` (${work.period})` : ""}.` : "",
    skills
      ? present.length
        ? `${pt ? "Do que a vaga cita, meu currículo traz" : "Among the items in your posting, my resume lists"}: ${skills}.`
        : `${pt ? "Meu currículo traz" : "My resume lists"}: ${skills}.`
      : "",
    study ? `${pt ? "Formação" : "Education"}: ${[study.course, study.institution].filter(Boolean).join(", ")}.` : "",
    pt ? "Fico à disposição para conversar." : "I would be glad to talk further.",
  ].filter(Boolean);
}

/** Saudação, corpo e assinatura; o nome só entra aqui, no servidor. */
export function assembleLetter(paragraphs: string[], name: string, language: Language) {
  const pt = language === "pt";
  const person = name.trim() || (pt ? "(seu nome)" : "(your name)");
  return [pt ? "Prezados(as)," : "Dear hiring team,", ...paragraphs, `${pt ? "Atenciosamente" : "Sincerely"},\n${person}`]
    .join("\n\n")
    .split(NAME_MARKER)
    .join(person);
}
