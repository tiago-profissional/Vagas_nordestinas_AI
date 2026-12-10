/**
 * Regras de empresa e membros (módulo puro, sem imports): papéis, status, validação de
 * dados, quem pode mexer em quê e a condição SQL de vaga pública. Serve para a API, para a
 * tela e para os testes.
 *
 * - Uma pessoa pertence a no máximo uma empresa; a empresa tem exatamente um dono.
 * - Vaga de empresa (`company_id` preenchido): quem gerencia é quem é membro DA EMPRESA.
 *   O `user_id` da vaga (responsável) NÃO dá acesso a ela: sair ou ser removido tira o
 *   acesso na hora.
 * - Vaga avulsa (`company_id` vazio): quem gerencia é só o `user_id`.
 */
export const COMPANY_STATUS = { active: "Ativa", inactive: "Inativa" } as const;
export type CompanyStatus = (typeof COMPANY_STATUS)[keyof typeof COMPANY_STATUS];

export const COMPANY_ROLE = { owner: "owner", recruiter: "recruiter" } as const;
export type CompanyRole = (typeof COMPANY_ROLE)[keyof typeof COMPANY_ROLE];

export const COMPANY_ROLE_LABELS: Record<CompanyRole, string> = {
  owner: "Dono",
  recruiter: "Recrutador",
};

export type CompanyMembership = { company_id: number; role: CompanyRole };
type JobOwnership = { user_id: number; company_id: number | null };

export function parseCompanyRole(value: unknown): CompanyRole | null {
  return value === COMPANY_ROLE.owner || value === COMPANY_ROLE.recruiter ? value : null;
}

/** Gerenciar a vaga (ver, editar, mudar status): empresa pelo vínculo, avulsa pelo responsável. */
export function canManageJob(
  user: { id: number },
  job: JobOwnership,
  membership: CompanyMembership | null,
) {
  if (job.company_id !== null && job.company_id !== undefined) {
    return membership !== null && membership.company_id === job.company_id;
  }
  return job.user_id === user.id;
}

/** O admin muda o status de qualquer vaga; os demais, só das que gerenciam. */
export function canChangeJobStatus(
  user: { id: number; role?: string | null },
  job: JobOwnership,
  membership: CompanyMembership | null,
) {
  return user.role === "admin" || canManageJob(user, job, membership);
}

export const canEditCompany = (membership: CompanyMembership | null) =>
  membership?.role === COMPANY_ROLE.owner;

/** O dono só sai depois de transferir a titularidade. */
export const canLeaveCompany = (membership: CompanyMembership | null) =>
  membership?.role === COMPANY_ROLE.recruiter;

/** Próximo dono quando o dono sai pela exclusão da conta: o membro mais antigo (desempate pelo id). */
export function pickNextOwner<T extends { user_id: number; id: number; joined_at: number }>(
  members: T[],
  leavingUserId: number,
): T | null {
  const others = members.filter((member) => member.user_id !== leavingUserId);
  others.sort((a, b) => a.joined_at - b.joined_at || a.id - b.id);
  return others[0] ?? null;
}

/**
 * Condição SQL (sobre `employer_jobs`, sem parâmetros) de vaga de recrutador PÚBLICA:
 * status Ativa e, se for de empresa, empresa Ativa. Sem as tabelas de empresa
 * (migration não aplicada) vale só o status. Uma só definição para busca, detalhe,
 * link compartilhado, comparação, recomendações e o aviso "Vaga encerrada".
 */
export function publicRecruiterCondition(withCompanies: boolean) {
  if (!withCompanies) return "status = 'Ativa'";
  return `status = 'Ativa' AND (company_id IS NULL OR company_id IN (SELECT id FROM companies WHERE status = '${COMPANY_STATUS.active}'))`;
}

type Valid<T> = { ok: true; value: T };
type Invalid = { ok: false; message: string };

/** "https://www.Exemplo.com.br/vagas?x=1" vira "exemplo.com.br". Vazio vira null. */
export function normalizeDomain(input: unknown): Valid<string | null> | Invalid {
  const invalid: Invalid = { ok: false, message: "O domínio informado é inválido. Exemplo: exemplo.com.br" };
  if (input === undefined || input === null) return { ok: true, value: null };
  if (typeof input !== "string") return invalid;
  const raw = input.trim().toLowerCase();
  if (!raw) return { ok: true, value: null };
  if (raw.length > 253 || /[\s\u0000-\u001f\u007f]/.test(raw)) return invalid;

  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//.test(raw) ? raw : `http://${raw}`);
  } catch {
    return invalid;
  }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return invalid;

  const host = url.hostname.replace(/\.$/, "").replace(/^www\./, "");
  const label = "(?!-)[a-z0-9-]{1,63}(?<!-)";
  const hostPattern = new RegExp(`^${label}(\\.${label})+$`);
  const topLevel = host.split(".").pop() || "";
  if (host.length > 190 || !hostPattern.test(host) || !/[a-z]/.test(topLevel) || topLevel.length < 2) {
    return invalid;
  }
  return { ok: true, value: host };
}

export type CompanyInput = { name: string; domain: string | null; description: string };

const CONTROL_CHARS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

/** Valida os dados da empresa. Campos ausentes usam `existing` (edição parcial). */
export function validateCompanyInput(
  value: unknown,
  existing?: CompanyInput,
): Valid<CompanyInput> | Invalid {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { ok: false, message: "Corpo JSON inválido." };
  }
  const body = value as Record<string, unknown>;

  const rawName = body.name === undefined ? existing?.name : body.name;
  if (typeof rawName !== "string") return { ok: false, message: "Informe o nome da empresa." };
  const name = rawName.trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 150 || CONTROL_CHARS.test(name)) {
    return { ok: false, message: "O nome da empresa precisa ter de 2 a 150 caracteres." };
  }

  const rawDescription = body.description === undefined ? existing?.description ?? "" : body.description;
  if (rawDescription !== null && typeof rawDescription !== "string") {
    return { ok: false, message: "A descrição da empresa é inválida." };
  }
  const description = (rawDescription ?? "").trim();
  if (description.length > 2000 || CONTROL_CHARS.test(description)) {
    return { ok: false, message: "A descrição da empresa pode ter até 2000 caracteres." };
  }

  const domain = normalizeDomain(body.domain === undefined ? existing?.domain ?? null : body.domain);
  if (!domain.ok) return domain;

  return { ok: true, value: { name, domain: domain.value, description } };
}
