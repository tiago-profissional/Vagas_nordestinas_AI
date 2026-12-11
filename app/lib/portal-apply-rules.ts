/**
 * Candidatura pelo portal: regras puras (sem acesso a banco), usadas pela API e pelos testes.
 *
 * - Só vaga de recrutador, de EMPRESA, com a opção ligada, Ativa e com a empresa Ativa recebe.
 * - O que a empresa recebe é uma CÓPIA do momento do envio, montada campo a campo (lista de campos
 *   permitidos). Nunca vai: anotação privada, linha do tempo, outras candidaturas, vagas salvas,
 *   histórico, pretensão salarial, pontuação da IA, foto, id da conta, nem o arquivo do currículo.
 * - O candidato vê a prévia antes de enviar. O envio leva o "hash" da prévia: se o currículo (ou a
 *   vaga) mudou no meio do caminho, o hash não bate e o servidor responde 409 com a prévia nova.
 * - O texto do consentimento vive aqui (versionado). O que fica gravado é a versão, a data e o hash
 *   do texto exato mostrado, com o nome da empresa e da vaga.
 */
import { createHash } from "node:crypto";

/** Mude a versão sempre que o texto abaixo mudar. */
export const APPLY_CONSENT_VERSION = "2026-12-v1";
export const APPLY_MESSAGE_MAX = 1000;
export const APPLY_SNAPSHOT_MAX_BYTES = 60_000;
export const APPLY_RATE_LIMIT = { max: 10, windowMs: 60 * 60 * 1000 } as const;

export type ApplyProfileInput = {
  name?: unknown;
  email?: unknown;
  phone?: unknown;
  location?: unknown;
  summary?: unknown;
  skills?: unknown;
  languages?: unknown;
  experience?: unknown;
  education?: unknown;
  [key: string]: unknown;
};

export type ApplySnapshot = {
  name: string;
  email: string;
  phone?: string;
  location: string;
  summary: string;
  skills: string[];
  languages: string[];
  experience: { title: string; company: string; period: string; current: boolean; description: string }[];
  education: { course: string; institution: string; period: string }[];
};

/** Campos que podem existir na cópia enviada. Qualquer outro nunca entra. */
export const APPLY_SNAPSHOT_FIELDS = [
  "name", "email", "phone", "location", "summary", "skills", "languages", "experience", "education",
] as const;

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;

function text(value: unknown, max: number) {
  if (typeof value !== "string") return "";
  return value.replace(CONTROL, "").replace(/\s+/g, " ").trim().slice(0, max);
}

function longText(value: unknown, max: number) {
  if (typeof value !== "string") return "";
  return value.replace(CONTROL, "").replace(/\r\n?/g, "\n").trim().slice(0, max);
}

function list(value: unknown, maxItems: number, maxLength: number) {
  if (!Array.isArray(value)) return [];
  return value.map((item) => text(item, maxLength)).filter(Boolean).slice(0, maxItems);
}

function objects(value: unknown, maxItems: number) {
  return Array.isArray(value)
    ? value.filter((item): item is Record<string, unknown> => typeof item === "object" && item !== null && !Array.isArray(item)).slice(0, maxItems)
    : [];
}

/**
 * Monta a cópia a enviar a partir do perfil CONFIRMADO do currículo. Só copia os campos permitidos,
 * com tamanho limitado. O telefone só entra se o candidato marcou. Nome e e-mail caem para os da
 * conta quando o currículo não os traz (e aparecem na prévia do mesmo jeito).
 */
export function buildApplySnapshot(
  profile: ApplyProfileInput | null | undefined,
  options: { includePhone: boolean; fallbackName?: string | null; fallbackEmail?: string | null },
): ApplySnapshot {
  const source = profile ?? {};
  const snapshot: ApplySnapshot = {
    name: text(source.name, 150) || text(options.fallbackName, 150),
    email: text(source.email, 190) || text(options.fallbackEmail, 190),
    location: text(source.location, 150),
    summary: longText(source.summary, 2000),
    skills: list(source.skills, 60, 60),
    languages: list(source.languages, 20, 60),
    experience: objects(source.experience, 30).map((item) => ({
      title: text(item.title, 150),
      company: text(item.company, 150),
      period: text(item.period, 60),
      current: item.current === true,
      description: longText(item.description, 1500),
    })),
    education: objects(source.education, 20).map((item) => ({
      course: text(item.course, 150),
      institution: text(item.institution, 150),
      period: text(item.period, 60),
    })),
  };
  if (options.includePhone) {
    const phone = text(source.phone, 40);
    if (phone) snapshot.phone = phone;
  }
  return snapshot;
}

/** Não dá para enviar sem um jeito de contato. */
export function snapshotIsSendable(snapshot: ApplySnapshot) {
  return Boolean(snapshot.name && snapshot.email);
}

/** JSON com as chaves em ordem fixa: o mesmo conteúdo sempre gera o mesmo texto (e o mesmo hash). */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .filter((key) => record[key] !== undefined)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

export const sha256Hex = (value: string) => createHash("sha256").update(value, "utf8").digest("hex");

/**
 * Impressão digital da prévia: vaga, empresa e dados. É o que o candidato "viu"; o envio só vale se
 * o servidor, ao remontar a cópia, chegar exatamente no mesmo hash.
 */
export function previewHash(parts: { jobId: number; jobTitle: string; company: string; snapshot: ApplySnapshot }) {
  return sha256Hex(
    canonicalJson({ v: 1, jobId: parts.jobId, jobTitle: parts.jobTitle, company: parts.company, snapshot: parts.snapshot }),
  );
}

/** Mensagem opcional do candidato: texto de até 1.000 caracteres; null se for inválida. */
export function cleanApplyMessage(value: unknown): string | null {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") return null;
  const cleaned = value.replace(CONTROL, "").replace(/\r\n?/g, "\n").trim();
  return cleaned.length > APPLY_MESSAGE_MAX ? null : cleaned;
}

/** "recruiter-12" -> 12 (e só isso; qualquer outra origem não recebe candidatura pelo portal). */
export function parseRecruiterJobRef(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const match = /^recruiter-([1-9]\d{0,9})$/.exec(value);
  if (!match) return null;
  const id = Number(match[1]);
  return Number.isSafeInteger(id) && id <= 4_294_967_295 ? id : null;
}

export type ApplyJobState = {
  status: string;
  accepts_applications: boolean;
  company_id: number | null;
  company_status: string | null;
};

export type ApplyBlock = "no_company" | "not_accepting" | "closed";

/** Mesma regra do SQL de envio, escrita em claro para a tela e para os testes. */
export function applyBlock(job: ApplyJobState): ApplyBlock | null {
  if (job.company_id === null || job.company_id === undefined) return "no_company";
  if (!job.accepts_applications) return "not_accepting";
  if (job.status !== "Ativa" || job.company_status !== "Ativa") return "closed";
  return null;
}

/** A vaga existe para o público? (Ativa, e a empresa Ativa quando houver). Vaga fora disso responde 404. */
export function jobIsVisible(job: Pick<ApplyJobState, "status" | "company_id" | "company_status">): boolean {
  if (job.status !== "Ativa") return false;
  return job.company_id === null || job.company_id === undefined || job.company_status === "Ativa";
}

/** Só uma vaga de empresa pode ligar a opção (o texto do consentimento cita a empresa). */
export function canEnableApplications(job: { company_id: number | null }) {
  return job.company_id !== null && job.company_id !== undefined;
}

export const APPLY_BLOCK_MESSAGES: Record<ApplyBlock, string> = {
  no_company: "Esta vaga não recebe candidaturas pelo portal.",
  not_accepting: "Esta vaga não recebe candidaturas pelo portal.",
  closed: "Esta vaga não está mais disponível.",
};

/**
 * Texto do consentimento, com a empresa e a vaga. Parágrafos separados para a tela exibir.
 * ATENÇÃO: mudou o texto, mude APPLY_CONSENT_VERSION.
 */
export function applyConsentParagraphs(parts: { company: string; jobTitle: string }) {
  const company = text(parts.company, 150) || "a empresa";
  const jobTitle = text(parts.jobTitle, 150) || "esta vaga";
  return [
    `Ao marcar esta caixa e enviar, você autoriza o Vagas Nordestinas a enviar uma cópia dos dados mostrados na prévia à empresa ${company}, para a vaga “${jobTitle}”. Quem acessa são os membros da empresa ${company} que gerenciam as vagas dela, só para avaliar a sua candidatura a esta vaga.`,
    "O que é enviado: exatamente os dados da prévia, tirados do seu currículo confirmado no momento do envio (nome, e-mail, localização, resumo, habilidades, idiomas, experiência e formação; o telefone só se você marcar), mais a mensagem que você escrever. Não enviamos o arquivo do currículo, suas anotações privadas, suas outras candidaturas, vagas salvas, histórico de vagas vistas nem pretensão salarial.",
    "É uma cópia: se você mudar seu currículo depois, a empresa continua vendo a cópia enviada. Só um novo envio a atualiza.",
    "Como retirar: em Minhas Candidaturas, use “Retirar candidatura” ou “Excluir registro”. Os dados enviados são apagados do portal e a empresa perde o acesso na hora. O que a empresa já tenha copiado ou anotado por conta própria fora do portal não está sob o nosso controle: se precisar, peça a ela a exclusão.",
    "Quando os dados são apagados: quando você retira a candidatura ou exclui o registro, quando você exclui a sua conta, ou quando a vaga ou a empresa são excluídas. Fora esses casos, os dados ficam guardados enquanto a vaga existir; ainda não há um prazo automático de exclusão.",
    "Base legal: o seu consentimento (LGPD, art. 7º, I), que você pode retirar quando quiser, como descrito acima. Os detalhes estão na Política de Privacidade.",
  ];
}

export function applyConsent(parts: { company: string; jobTitle: string }) {
  const paragraphs = applyConsentParagraphs(parts);
  const joined = paragraphs.join("\n\n");
  return { version: APPLY_CONSENT_VERSION, paragraphs, text: joined, sha256: sha256Hex(`${APPLY_CONSENT_VERSION}\n${joined}`) };
}

/**
 * Candidato mudando o status da própria candidatura: só "retirada" tem efeito para a empresa
 * (apaga a cópia enviada). Os demais status são anotações privadas dele.
 */
export function withdrawalErasesSharedData(toStatus: string) {
  return toStatus === "withdrawn";
}
