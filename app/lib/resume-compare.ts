/**
 * Card #80: currículo x vaga, por comparação de termos. Regras fixas, sem IA e
 * sem promessa de contratação. Nenhuma sugestão acrescenta algo que não esteja
 * escrito no próprio currículo. Módulo puro.
 */
import type { ResumeProfile } from "./resume-profile";

export const COMPARE_DISCLAIMER =
  "A comparação procura termos da vaga no texto do currículo. Ela não mede sua capacidade nem indica chance de contratação.";

// [nome exibido, ...outras formas de escrever]
export const TERMS: string[][] = [
  ["JavaScript", "js"], ["TypeScript"], ["React", "react.js", "reactjs"], ["Next.js", "nextjs"], ["Node.js", "node", "nodejs"],
  ["Angular"], ["Vue", "vue.js", "vuejs"], ["HTML", "html5"], ["CSS", "css3"], ["Python"], ["Django"], ["Java"], ["Spring"],
  ["PHP"], ["Laravel"], ["C#", ".net", "asp.net"], ["C++"], ["Golang"], ["Ruby"], ["Kotlin"], ["Swift"], ["Flutter"],
  ["SQL"], ["MySQL", "mariadb"], ["PostgreSQL", "postgres"], ["MongoDB"], ["Redis"], ["Git", "github", "gitlab"],
  ["Docker"], ["Kubernetes"], ["AWS"], ["Azure"], ["Linux"], ["Excel"], ["Power BI", "powerbi"], ["SAP"], ["Figma"],
  ["Photoshop"], ["Scrum"], ["Kanban"], ["Inglês", "english"], ["Espanhol"], ["Atendimento ao cliente", "atendimento"],
  ["Vendas"], ["Marketing"], ["Contabilidade"], ["Logística"], ["Recursos humanos", "rh"], ["Pacote Office", "office"],
  ["CNH"], ["Ensino superior", "superior completo", "graduação"], ["Ensino médio"],
];

const plain = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const WORD_CHAR = /[a-z0-9+#]/;
let lastRaw = "";
let lastPlain = "";
const plainCached = (value: string) => {
  if (value !== lastRaw) [lastRaw, lastPlain] = [value, plain(value)];
  return lastPlain;
};

/** Termo inteiro: "java" não é achado dentro de "javascript". */
export function containsTerm(text: string, term: string) {
  const haystack = plainCached(text);
  const needle = plain(term.trim());
  if (!needle) return false;
  for (let at = haystack.indexOf(needle); at >= 0; at = haystack.indexOf(needle, at + 1)) {
    const before = haystack[at - 1] ?? " ";
    const after = haystack[at + needle.length] ?? " ";
    if (!WORD_CHAR.test(before) && !WORD_CHAR.test(after)) return true;
  }
  return false;
}

const hasAny = (text: string, forms: string[]) => forms.some((form) => containsTerm(text, form));

/** Onde o currículo cita algo, fora da lista de habilidades. */
function passages(profile: ResumeProfile) {
  return [
    { where: "Resumo", text: profile.summary },
    ...profile.experience.map((e) => ({ where: `Experiência: ${e.title || e.company}`, text: `${e.title}\n${e.description}` })),
    ...profile.projects.map((p) => ({ where: `Projeto: ${p.name}`, text: `${p.name}\n${p.description}` })),
    ...profile.education.map((e) => ({ where: "Formação", text: `${e.course} ${e.institution}` })),
    { where: "Idiomas", text: profile.languages.join("\n") },
  ];
}

export type Requirement = { term: string; found: boolean; where: string };
export type Suggestion = { id: string; kind: "add_skill" | "reorder_skills"; title: string; reason: string; skill?: string };
export type Comparison = { present: Requirement[]; absent: Requirement[]; suggestions: Suggestion[]; disclaimer: string };

export function compareWithJob(profile: ResumeProfile, job: { title: string; description: string }): Comparison {
  const jobText = `${job.title}\n${job.description.replace(/<[^>]*>/g, " ")}`;
  const known = TERMS.filter((forms) => hasAny(jobText, forms));
  // Habilidades da pessoa que a vaga cita, mesmo fora do dicionário.
  for (const skill of profile.skills) {
    if (containsTerm(jobText, skill) && !known.some((forms) => forms.some((f) => plain(f) === plain(skill)))) known.push([skill]);
  }

  const requirements = known.map((forms) => {
    const inSkills = profile.skills.some((s) => hasAny(s, forms));
    const passage = passages(profile).find((p) => hasAny(p.text, forms));
    return { forms, inSkills, passage, term: forms[0] };
  });
  const toPublic = (r: (typeof requirements)[number]): Requirement => ({
    term: r.term, found: r.inSkills || Boolean(r.passage), where: r.inSkills ? "Habilidades" : r.passage?.where ?? "",
  });

  const suggestions: Suggestion[] = requirements
    .filter((r) => !r.inSkills && r.passage)
    .map((r) => ({
      id: `add:${r.term}`, kind: "add_skill" as const, skill: r.term,
      title: `Colocar "${r.term}" na lista de habilidades`,
      reason: `A vaga cita esse termo e ele já aparece no seu currículo em "${r.passage!.where}", mas não na lista.`,
    }));
  const ordered = orderSkills(profile.skills, requirements.map((r) => r.forms));
  if (ordered.join("\n") !== profile.skills.join("\n")) {
    suggestions.push({
      id: "reorder", kind: "reorder_skills", title: "Mostrar primeiro as habilidades que a vaga cita",
      reason: "Só muda a ordem: nada é incluído nem removido.",
    });
  }
  const list = requirements.map(toPublic);
  return { present: list.filter((r) => r.found), absent: list.filter((r) => !r.found), suggestions, disclaimer: COMPARE_DISCLAIMER };
}

function orderSkills(skills: string[], wanted: string[][]) {
  const cited = (skill: string) => wanted.some((forms) => hasAny(skill, forms));
  return [...skills.filter(cited), ...skills.filter((s) => !cited(s))];
}

/** Aplica só as sugestões aceitas; o perfil recebido não é alterado. */
export function applySuggestions(profile: ResumeProfile, job: { title: string; description: string }, acceptedIds: string[]): ResumeProfile {
  const comparison = compareWithJob(profile, job);
  const accepted = comparison.suggestions.filter((s) => acceptedIds.includes(s.id));
  let skills = [...profile.skills];
  for (const s of accepted) if (s.skill) skills.push(s.skill);
  skills = skills.slice(0, 80);
  if (accepted.some((s) => s.kind === "reorder_skills")) {
    const wanted = comparison.present.map((r) => TERMS.find((f) => f[0] === r.term) ?? [r.term]);
    skills = orderSkills(skills, wanted);
  }
  return { ...profile, skills };
}

/** Cobertura dos termos da vaga. O mínimo de 3 evita "100%" quando a vaga cita um termo só. */
export function matchScore(present: number, absent: number) {
  const total = present + absent;
  return total === 0 ? 0 : Math.round((100 * present) / Math.max(total, 3));
}

const stripHtml = (value: string) => value.replace(/<(br|\/p|\/li|\/h\d)[^>]*>/gi, "\n").replace(/<[^>]*>/g, " ");

/** Primeira frase do texto que cita o termo, para mostrar como evidência. */
export function excerptFor(text: string, forms: string[]) {
  const sentence = stripHtml(text).split(/\n|(?<=[.!?;])\s+/).find((part) => hasAny(part, forms));
  const clean = (sentence ?? "").replace(/\s+/g, " ").trim();
  return clean.length > 220 ? clean.slice(0, 217) + "..." : clean;
}

export type Evidence = { skill: string; resume_excerpt: string; resume_source: string; job_excerpt: string; job_source: string };

/** Para cada termo encontrado, o trecho real do currículo e o da vaga. */
export function explainMatch(profile: ResumeProfile, job: { title: string; description: string }) {
  const comparison = compareWithJob(profile, job);
  const evidence: Evidence[] = comparison.present.map((requirement) => {
    const forms = TERMS.find((f) => f[0] === requirement.term) ?? [requirement.term];
    const passage = passages(profile).find((p) => hasAny(p.text, forms));
    const inTitle = hasAny(job.title, forms);
    return {
      skill: requirement.term,
      resume_source: passage?.where ?? "Habilidades",
      resume_excerpt: passage ? excerptFor(passage.text, forms) : profile.skills.find((s) => hasAny(s, forms)) ?? requirement.term,
      job_source: inTitle ? "Título" : "Descrição",
      job_excerpt: inTitle ? job.title : excerptFor(job.description, forms),
    };
  });
  return {
    score: matchScore(comparison.present.length, comparison.absent.length),
    matched_skills: evidence,
    missing_gaps: comparison.absent.map((r) => r.term),
    disclaimer: comparison.disclaimer,
  };
}

export type Explanation = {
  score: number;
  matched_skills: Evidence[];
  missing_gaps: string[];
  disclaimer: string;
  components?: Record<string, number>;
  engine: "python" | "rules";
};

const EVIDENCE_FIELDS = ["skill", "resume_excerpt", "resume_source", "job_excerpt", "job_source"] as const;

/** Resposta do serviço de IA (/ai/match/explain). Não confia nele: confere a forma. null = usa as regras. */
export function readExplanation(value: unknown): Explanation | null {
  const body = value as Record<string, unknown> | null;
  if (!body || !Number.isInteger(body.score) || (body.score as number) < 0 || (body.score as number) > 100) return null;
  if (!Array.isArray(body.matched_skills) || body.matched_skills.length > 100) return null;
  if (!Array.isArray(body.missing_gaps) || !body.missing_gaps.every((g) => typeof g === "string") || typeof body.disclaimer !== "string") return null;
  const matched: Evidence[] = [];
  for (const item of body.matched_skills as Record<string, unknown>[]) {
    if (!item || !EVIDENCE_FIELDS.every((field) => typeof item[field] === "string")) return null;
    matched.push(Object.fromEntries(EVIDENCE_FIELDS.map((field) => [field, item[field]])) as Evidence);
  }
  const raw = body.components && typeof body.components === "object" ? (body.components as Record<string, unknown>) : {};
  const components = Object.fromEntries(Object.entries(raw).filter(([, v]) => typeof v === "number" && v >= 0 && v <= 1)) as Record<string, number>;
  return { score: body.score as number, matched_skills: matched, missing_gaps: body.missing_gaps as string[], disclaimer: body.disclaimer, components, engine: "python" };
}
