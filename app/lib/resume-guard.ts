/**
 * Fase 3.1: travas contra invenção da IA. Módulo puro.
 *
 * Todo número, habilidade, nome próprio e afirmação de cargo, nível ou
 * resultado que a IA escrever precisa existir no texto de origem. Não pega
 * invenção sem nome nem número ("sou muito dedicado"): por isso a pessoa
 * sempre revisa antes de usar.
 */
import { containsTerm, TERMS } from "./resume-compare";
import type { ResumeProfile } from "./resume-profile";

export const NAME_MARKER = "[[NOME]]";
export const MAX_GROWTH = 1.3;

const plain = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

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

// ---------------------------------------------------------------- o que a IA não pode inventar

const EXTRA_TERMS: string[][] = [
  ["API", "APIs"], ["REST"], ["GraphQL"], ["CI/CD"], ["DevOps"], ["Terraform"], ["Jenkins"], ["Selenium"], ["Jest"],
  ["Cypress"], ["Tailwind"], ["Express"], ["NestJS"], ["FastAPI"], ["Flask"], ["Rails"], ["Pandas"], ["TensorFlow"],
  ["machine learning", "aprendizado de máquina"], ["inteligência artificial", "artificial intelligence"],
  ["testes automatizados", "automated tests", "automated testing"], ["microsserviços", "microservices"],
  ["nuvem", "cloud"], ["acessibilidade", "accessibility"], ["design system"],
];

const NUMBER_WORDS = new Set(("dois duas tres quatro cinco seis sete oito nove dez onze doze quinze vinte trinta quarenta cinquenta " +
  "cem centenas mil milhares milhao milhoes dezenas dobro dobrei triplo tripliquei metade two three four five six seven eight nine ten " +
  "eleven twelve fifteen twenty thirty forty fifty hundred hundreds thousand thousands million millions dozens double doubled triple tripled half").split(" "));

// [o que é, como aparece (sem acento)]
const ROLE_CLAIMS: [string, RegExp][] = [
  ["liderança", /\b(lider\w*|lead|leads|leading|leader\w*|led)\b/],
  ["gestão", /\b(gerenci\w*|gerente\w*|gestor\w*|gestao|manag\w*)\b/],
  ["coordenação", /\b(coorden\w*|coordinat\w*)\b/],
  ["direção ou supervisão", /\b(diretor\w*|director\w*|chefe|chefi\w*|supervis\w*|head of)\b/],
  ["nível sênior", /\b(senior)\b/],
  ["nível pleno", /\b(pleno|mid-level)\b/],
  ["especialista", /\b(especialista\w*|specialist\w*|expert\w*|avancad\w*|advanced)\b/],
  ["fluência", /\b(fluen\w*)\b/],
  ["certificação", /\b(certificad\w*|certificac\w*|certified|certification\w*)\b/],
  ["prêmio", /\b(premiad\w*|premio\w*|award\w*)\b/],
];
const PAST_RESULTS: [string, RegExp][] = [
  ["resultado (aumento)", /\b(aumentei|increased|boosted|grew)\b/],
  ["resultado (redução)", /\b(reduzi|diminui|economizei|reduced|decreased|saved)\b/],
  ["resultado (melhoria)", /\b(melhorei|otimizei|improved|optimized)\b/],
];
const ANY_RESULTS: [string, RegExp][] = [
  ["resultado (aumento)", /\b(aument\w*|increas\w*|boost\w*|grew|growth|crescimento)\b/],
  ["resultado (redução)", /\b(reduz\w*|reducao|diminu\w*|economi\w*|reduc\w*|decreas\w*|saved|savings)\b/],
  ["resultado (melhoria)", /\b(melhor\w*|otimiz\w*|improv\w*|optimi\w*)\b/],
];

const numbers = (text: string) => text.match(/\d+(?:[.,]\d+)*/g) ?? [];
const words = (text: string) => plain(text).match(/[\p{L}\p{N}+#]+/gu) ?? [];

/** Números, habilidades e afirmações que não estão na origem. */
export function inventedFacts(text: string, source: string, results: "past" | "any" = "any") {
  const found: string[] = [];
  const sourceNumbers = new Set(numbers(source));
  for (const number of numbers(text)) if (!sourceNumbers.has(number)) found.push(`número ${number}`);
  const sourceWords = new Set(words(source));
  for (const word of words(text)) if (NUMBER_WORDS.has(word) && !sourceWords.has(word)) found.push(`quantidade "${word}"`);
  for (const forms of [...TERMS, ...EXTRA_TERMS]) {
    if (forms.some((f) => containsTerm(text, f)) && !forms.some((f) => containsTerm(source, f))) found.push(`habilidade ${forms[0]}`);
  }
  const target = plain(text);
  const origin = plain(source);
  for (const [label, pattern] of [...ROLE_CLAIMS, ...(results === "past" ? PAST_RESULTS : ANY_RESULTS)]) {
    if (pattern.test(target) && !pattern.test(origin)) found.push(label);
  }
  return [...new Set(found)];
}

/**
 * Empresa, instituição, curso, produto: palavra com maiúscula no meio da
 * frase, sigla ou nome tipo "GraphQL" que não existe na origem.
 */
export function inventedNames(text: string, source: string) {
  const known = new Set(words(source));
  const has = (word: string) =>
    words(word).every((w) => known.has(w) || known.has(`${w}s`) || (w.endsWith("s") && known.has(w.slice(0, -1))));
  const found: string[] = [];
  for (const sentence of text.split(NAME_MARKER).join(" ").split(/(?<=[.!?;])\s+|\n+|•/)) {
    const tokens = sentence.match(/[\p{L}\p{N}][\p{L}\p{N}+#'’.-]*/gu) ?? [];
    tokens.forEach((raw, index) => {
      const token = raw.replace(/[.'’-]+$/, "");
      if (token.length < 2 || /^I['’]/.test(token)) return;
      const unusual = /\p{Lu}.*\p{Lu}|\p{Ll}\p{Lu}/u.test(token);
      if ((unusual || (index > 0 && /^\p{Lu}/u.test(token))) && !has(token)) found.push(`nome "${token}"`);
    });
  }
  return [...new Set(found)];
}

const unknownMarker = (text: string) => /\[|\]|\{\{|\}\}|<[a-z/]/i.test(text.split(NAME_MARKER).join(""));

/** Motivos para recusar uma reescrita; lista vazia = pode ser mostrada. */
export function checkRewrite(before: string, after: string, source: string) {
  const reasons: string[] = [];
  if (after.length > Math.floor(before.length * MAX_GROWTH)) reasons.push("ficou mais de 30% maior que o original");
  if (unknownMarker(after) || after.includes(NAME_MARKER)) reasons.push("trecho com marcação estranha");
  return [...reasons, ...inventedFacts(after, source), ...inventedNames(after, source)];
}

export { unknownMarker };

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

// ---------------------------------------------------------------- endereço da IA

/** Endereço alternativo (Gemini falso dos testes): só fora de produção e só 127.0.0.1. */
export function geminiOptions(env: Record<string, string | undefined>, timeout: number): { timeout: number; baseUrl?: string } {
  if (env.NODE_ENV === "production" || !env.GEMINI_BASE_URL) return { timeout };
  try {
    const url = new URL(env.GEMINI_BASE_URL);
    if (url.protocol === "http:" && url.hostname === "127.0.0.1" && !url.username) return { timeout, baseUrl: url.origin };
  } catch {
    // endereço inválido: ignora
  }
  return { timeout };
}
