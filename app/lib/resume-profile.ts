/**
 * Cards #78/#59: formato do perfil extraído do currículo. Módulo puro (sem
 * imports), testado em scripts/tests/unit-78.mjs.
 */
export type ResumeExperience = { title: string; company: string; period: string; current: boolean; description: string };
export type ResumeEducation = { course: string; institution: string; period: string };
export type ResumeProject = { name: string; description: string };

export type ResumeProfile = {
  name: string;
  email: string;
  phone: string;
  location: string;
  summary: string;
  totalExperience: string;
  skills: string[];
  languages: string[];
  experience: ResumeExperience[];
  education: ResumeEducation[];
  projects: ResumeProject[];
};

export type ResumeTip = { text: string; status: "success" | "warning" };

export const RESUME_STATUSES = ["queued", "processing", "completed", "failed"] as const;
export type ResumeStatusName = (typeof RESUME_STATUSES)[number];

export const RESUME_ERRORS = {
  empty: "O documento está vazio. Envie um arquivo com o texto do currículo.",
  unreadable: "Não conseguimos ler o currículo. Envie um documento com texto selecionável e organizado (não uma foto).",
  too_large: "O currículo é grande demais. Envie um arquivo menor.",
  pdf_needs_ai: "A leitura de PDF está indisponível agora. Envie o currículo em DOCX.",
  ai_failed: "A análise não terminou. Tente de novo em alguns minutos.",
  needs_consent: "Para ler um PDF é preciso autorizar o uso da IA. Autorize e tente de novo, ou envie o currículo em DOCX.",
  file_missing: "O arquivo não foi encontrado. Envie o currículo novamente.",
  timeout: "O processamento demorou demais. Tente de novo.",
  internal: "Não foi possível processar o currículo. Tente de novo.",
} as const;
export type ResumeErrorCode = keyof typeof RESUME_ERRORS;

export const emptyProfile = (): ResumeProfile => ({
  name: "", email: "", phone: "", location: "", summary: "", totalExperience: "",
  skills: [], languages: [], experience: [], education: [], projects: [],
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

class Invalid extends Error {}

function str(value: unknown, max: number, multiline = false) {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") throw new Invalid();
  const cleaned = value.replace(multiline ? /[\u0000-\u0008\u000b-\u001f\u007f]/g : /[\u0000-\u001f\u007f]/g, " ").trim();
  if (cleaned.length > max) throw new Invalid();
  return /^não informad[oa]$/i.test(cleaned) ? "" : cleaned;
}

function list<T>(value: unknown, max: number, map: (item: unknown) => T): T[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > max) throw new Invalid();
  return value.map(map);
}

const record = (value: unknown) => {
  if (!isRecord(value)) throw new Invalid();
  return value;
};

function words(value: unknown, max: number) {
  const seen = new Set<string>();
  return list(value, max, (item) => str(item, 60)).filter((item) => {
    const key = item.toLowerCase();
    if (!item || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Valida e normaliza. Tipo errado ou tamanho acima do limite devolve null. */
export function normalizeProfile(value: unknown): ResumeProfile | null {
  try {
    const v = record(value);
    return {
      name: str(v.name, 120),
      email: str(v.email, 254),
      phone: str(v.phone, 40),
      location: str(v.location, 120),
      summary: str(v.summary, 2000, true),
      totalExperience: str(v.totalExperience, 80),
      skills: words(v.skills, 80),
      languages: words(v.languages, 20),
      experience: list(v.experience, 30, (item) => {
        const e = record(item);
        return {
          title: str(e.title, 160), company: str(e.company, 160), period: str(e.period, 80),
          current: e.current === true, description: str(e.description, 2000, true),
        };
      }).filter((e) => e.title || e.company || e.description),
      education: list(v.education, 20, (item) => {
        const e = record(item);
        return { course: str(e.course, 160), institution: str(e.institution, 160), period: str(e.period, 80) };
      }).filter((e) => e.course || e.institution),
      projects: list(v.projects, 20, (item) => {
        const e = record(item);
        return { name: str(e.name, 160), description: str(e.description, 2000, true) };
      }).filter((e) => e.name || e.description),
    };
  } catch (error) {
    if (error instanceof Invalid) return null;
    throw error;
  }
}

/** Resposta da IA: só é aceita se passar no mesmo formato. */
export function parseAiResult(value: unknown): { profile: ResumeProfile; tips: ResumeTip[]; score: number | null } | null {
  if (!isRecord(value) || !Array.isArray(value.skills) || !Array.isArray(value.experience)) return null;
  const profile = normalizeProfile(value);
  if (!profile) return null;
  const tips = (Array.isArray(value.aiAnalysis) ? value.aiAnalysis : [])
    .filter((t): t is Record<string, unknown> => isRecord(t) && typeof t.text === "string")
    .slice(0, 6)
    .map((t) => ({ text: String(t.text).slice(0, 400), status: t.status === "warning" ? "warning" as const : "success" as const }));
  const score = typeof value.score === "number" && Number.isFinite(value.score)
    ? Math.max(0, Math.min(100, Math.round(value.score)))
    : null;
  return { profile, tips, score };
}

export function checkResumeText(text: string): ResumeErrorCode | null {
  const trimmed = text.trim();
  if (trimmed.length < 30) return "empty";
  const visible = trimmed.replace(/\s/g, "");
  const letters = visible.match(/\p{L}/gu)?.length ?? 0;
  const realWords = trimmed.split(/\s+/).filter((w) => /^\p{L}{2,}[.,;:]?$/u.test(w)).length;
  return letters / visible.length < 0.5 || realWords < 5 ? "unreadable" : null;
}

const plain = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const SECTIONS: [string, RegExp][] = [
  ["experience", /^(experiencias?( profissiona(l|is))?|historico profissional)$/],
  ["education", /^(formacao( academica)?|educacao|escolaridade)$/],
  ["skills", /^(habilidades( tecnicas)?|competencias|skills|conhecimentos|tecnologias)$/],
  ["languages", /^(idiomas|linguas)$/],
  ["projects", /^projetos( pessoais)?$/],
  ["summary", /^(resumo( profissional)?|objetivo|perfil( profissional)?|sobre( mim)?)$/],
];

const BULLET = /^\s*([•·▪*-]|\d+[.)])\s+/;
const PERIOD = /((jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-z]*\.?\s*(de\s*)?|\d{2}\/)?(19|20)\d{2}(\s*(-|–|a|até)\s*(atual|presente|((jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-z]*\.?\s*(de\s*)?|\d{2}\/)?(19|20)\d{2}))?/i;

type Block = { first: string; second: string; period: string; description: string };

function blocks(lines: string[]) {
  const found: Block[] = [];
  for (const raw of lines) {
    const bullet = BULLET.test(raw);
    let line = raw.replace(BULLET, "").trim();
    const current = found[found.length - 1];
    if (bullet && current) {
      current.description += `${current.description ? "\n" : ""}${line}`;
      continue;
    }
    const period = line.match(PERIOD)?.[0] ?? "";
    line = line.replace(period, "").replace(/[\s|()–,-]+$/, "").replace(/^[\s|()–,-]+/, "").trim();
    if (!line) {
      if (current && !current.period) current.period = period;
      continue;
    }
    if (current && line.length > 100) {
      current.description += `${current.description ? "\n" : ""}${line}`;
      continue;
    }
    const [first, ...rest] = line.split(/\s+[-–|]\s+|\s+@\s+/);
    found.push({ first: first.slice(0, 160), second: rest.join(" - ").slice(0, 160), period: period.slice(0, 80), description: "" });
  }
  return found;
}

/** Leitura sem IA: só copia o que está escrito no texto, nada é inventado. */
export function extractProfileFromText(text: string): ResumeProfile | null {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const sections: Record<string, string[]> = {};
  const header: string[] = [];
  let active = "";
  for (const line of lines) {
    const title = plain(line).replace(/[:\s]+$/, "");
    const match = line.length <= 40 ? SECTIONS.find(([, pattern]) => pattern.test(title)) : undefined;
    if (match) { active = match[0]; sections[active] ??= []; continue; }
    if (active) sections[active].push(line);
    else header.push(line);
  }
  const top = header.length ? header : lines.slice(0, 8);
  const split = (key: string) => (sections[key] ?? [])
    .flatMap((l) => l.replace(BULLET, "").split(/[,;•|]/))
    .map((s) => s.trim().replace(/\.$/, ""))
    .filter((s) => s && s.length <= 60);

  const profile = normalizeProfile({
    name: top.find((l) => l.length <= 80 && !/[@\d:]/.test(l) && /^\p{L}[\p{L}'.-]*(\s+\p{L}[\p{L}'.-]*){1,6}$/u.test(l)) ?? "",
    email: text.match(/[\w.+-]{1,64}@[\w-]{1,64}(\.[\w-]{1,64})+/)?.[0] ?? "",
    phone: text.match(/(\+?55\s?)?\(?\b\d{2}\)?\s?9?\d{4}[-\s]?\d{4}\b/)?.[0] ?? "",
    location: top.join("\n").match(/\p{Lu}[\p{L} ]{2,40}\s*[-,/]\s*(AL|BA|CE|MA|PB|PE|PI|RN|SE|SP|RJ|MG|DF|PR|RS|SC|GO|PA|AM|ES|MT|MS|TO|RO|RR|AC|AP)\b/u)?.[0] ?? "",
    summary: (sections.summary ?? []).join("\n").slice(0, 2000),
    skills: [...new Set(split("skills"))].slice(0, 80),
    languages: split("languages").slice(0, 20),
    experience: blocks(sections.experience ?? []).slice(0, 30).map((b) => ({
      title: b.first, company: b.second, period: b.period, current: /atual|presente/i.test(b.period), description: b.description.slice(0, 2000),
    })),
    education: blocks(sections.education ?? []).slice(0, 20).map((b) => ({ course: b.first, institution: b.second, period: b.period })),
    projects: blocks(sections.projects ?? []).slice(0, 20).map((b) => ({ name: b.first, description: [b.second, b.description].filter(Boolean).join("\n").slice(0, 2000) })),
  });
  if (!profile) return null;
  const hasSomething = profile.email || profile.skills.length || profile.experience.length || profile.education.length;
  return hasSomething ? profile : null;
}

// ---------------------------------------------------------------- card #59

export const PROFILE_LABELS: Record<keyof ResumeProfile, string> = {
  name: "Nome", email: "E-mail", phone: "Telefone", location: "Cidade/estado", summary: "Resumo",
  totalExperience: "Tempo total de experiência", skills: "Habilidades", languages: "Idiomas",
  experience: "Experiências", education: "Formação", projects: "Projetos",
};

/** Texto legível de um campo, para mostrar antes e depois. */
export function describeField(profile: ResumeProfile, key: keyof ResumeProfile): string {
  if (key === "skills" || key === "languages") return profile[key].join(", ");
  if (key === "experience") {
    return profile.experience
      .map((e) => [[e.title, e.company, e.period, e.current ? "atual" : ""].filter(Boolean).join(" · "), e.description].filter(Boolean).join("\n"))
      .join("\n\n");
  }
  if (key === "education") return profile.education.map((e) => [e.course, e.institution, e.period].filter(Boolean).join(" · ")).join("\n");
  if (key === "projects") return profile.projects.map((p) => [p.name, p.description].filter(Boolean).join(": ")).join("\n");
  return profile[key];
}

export type ProfileChange = { field: keyof ResumeProfile; label: string; before: string; after: string };

export function diffProfiles(before: ResumeProfile, after: ResumeProfile): ProfileChange[] {
  return (Object.keys(PROFILE_LABELS) as (keyof ResumeProfile)[])
    .map((field) => ({ field, label: PROFILE_LABELS[field], before: describeField(before, field), after: describeField(after, field) }))
    .filter((change) => change.before !== change.after);
}

/** Corpo do PATCH de confirmação. Sem `confirm: true` nada é gravado. */
export function validateConfirmation(body: unknown): { profile: ResumeProfile; revision: number } | { error: string } {
  if (!isRecord(body)) return { error: "Corpo JSON inválido." };
  if (body.confirm !== true) return { error: "Confirme o perfil para salvar." };
  if (!Number.isInteger(body.revision) || (body.revision as number) < 0) return { error: "Informe a revisão do perfil." };
  const profile = normalizeProfile(body.profile);
  if (!profile) return { error: "Algum campo está em formato inválido ou grande demais." };
  if (!profile.name) return { error: "Informe o nome antes de confirmar." };
  if (profile.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.email)) return { error: "E-mail inválido." };
  return { profile, revision: body.revision as number };
}
