/** Áreas das vagas (jobs.category), para os filtros da busca e da comparação. */
import type { Pool, RowDataPacket } from "mysql2/promise";

import { ACTIVE_JOB_CONDITION } from "./job-active";

// A coluna só existe depois da migration 2026-12-08-jobs-category.sql: sem ela,
// a lista vem vazia e o filtro não aparece.
export async function getJobAreas(pool: Pool): Promise<{ category: boolean; areas: string[] }> {
  const [columns] = await pool.query<RowDataPacket[]>(
    `SELECT 1 FROM information_schema.columns
     WHERE table_schema = DATABASE() AND table_name = 'jobs' AND column_name = 'category'`,
  );
  if (!columns.length) return { category: false, areas: [] };
  const [rows] = await pool.query<(RowDataPacket & { category: string })[]>(
    `SELECT DISTINCT category FROM jobs
     WHERE category IS NOT NULL AND TRIM(category) <> '' AND ${ACTIVE_JOB_CONDITION}
     ORDER BY category LIMIT 50`,
  );
  return { category: true, areas: rows.map((row) => String(row.category)) };
}
