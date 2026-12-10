/**
 * "Vaga encerrada": vaga de recrutador que já não está "Ativa" (pausada, arquivada ou
 * apagada). Quem salvou, abriu ou se candidatou continua vendo o registro no histórico
 * (o retrato da vaga fica guardado), só que marcado, sem link para a página da vaga.
 *
 * Só vagas de recrutador (`recruiter-N`, e `employer-N` quando é o próprio dono) entram
 * aqui; vaga coletada tem outra regra (job-active.ts) e não é marcada por este módulo.
 */
import type { RowDataPacket } from "mysql2/promise";

import { getAuthPool } from "./auth";
import { companiesReady } from "./company";
import { publicRecruiterCondition } from "./company-rules";
import { jobRefKey, recruiterJobNumber } from "./job-status";

export { jobRefKey };

type JobRef = { job_id: string; job_source: string };

/** Quais itens (por `jobRefKey`) apontam para vaga de recrutador que não está ativa. */
export async function findClosedJobKeys(items: JobRef[]): Promise<Set<string>> {
  const numbers = new Map<string, number>();
  for (const item of items) {
    const number = recruiterJobNumber(item);
    if (number !== null) numbers.set(jobRefKey(item), number);
  }
  if (numbers.size === 0) return new Set();

  const ids = [...new Set(numbers.values())];
  let activeIds: Set<number>;
  try {
    // "Encerrada" é o contrário de "pública": pausada, arquivada, de empresa inativa ou apagada.
    const visible = publicRecruiterCondition(await companiesReady());
    const [rows] = await getAuthPool().execute<(RowDataPacket & { id: number })[]>(
      `SELECT id FROM employer_jobs
       WHERE ${visible} AND id IN (${ids.map(() => "?").join(", ")})`,
      ids,
    );
    activeIds = new Set(rows.map((row) => Number(row.id)));
  } catch (error) {
    // Sem a tabela (migration não aplicada) não há vaga de recrutador a marcar.
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "ER_NO_SUCH_TABLE"
    ) {
      return new Set();
    }
    throw error;
  }

  const closed = new Set<string>();
  for (const [key, number] of numbers) {
    if (!activeIds.has(number)) closed.add(key);
  }
  return closed;
}

export async function isJobClosed(item: JobRef) {
  return (await findClosedJobKeys([item])).has(jobRefKey(item));
}
