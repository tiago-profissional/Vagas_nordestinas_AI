/**
 * Regra única de "vaga ativa" do portal (Fase 5), a mesma do backend
 * (`next-app/backend/app/repositories/jobs.py`):
 *
 * - `source_url` preenchida e começando com http:// ou https://;
 * - vista pelo scraper nos últimos 45 dias, medido em UTC no próprio SQL.
 *   O scraper renova `fetched_at` quando reencontra a vaga e a atualiza quando o
 *   texto muda; uma vaga que sumiu da fonte envelhece e deixa de aparecer.
 *
 * Vaga sem `fetched_at` (e sem `published_at`) NÃO é ativa: não há como saber se
 * ainda existe. Vale para listagem, contagem, filtros, busca por ID,
 * compartilhamento, comparação e recomendações. Módulo puro (sem imports).
 * Para mudar a regra, mude só aqui.
 */
export const ACTIVE_WINDOW_DAYS = 45;

/** Condição SQL (sem parâmetros) sobre a tabela `jobs`; sempre entre parênteses. */
export const ACTIVE_JOB_CONDITION = `(
  source_url IS NOT NULL
  AND TRIM(source_url) <> ''
  AND (LOWER(source_url) LIKE 'http://%' OR LOWER(source_url) LIKE 'https://%')
  AND GREATEST(fetched_at, COALESCE(published_at, fetched_at))
      >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL ${ACTIVE_WINDOW_DAYS} DAY)
)`;

/** `WHERE id = ?` restrito às vagas ativas. */
export const ACTIVE_JOB_BY_ID = `id = ? AND ${ACTIVE_JOB_CONDITION}`;
