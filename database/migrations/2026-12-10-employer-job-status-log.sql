-- Pausar e arquivar vagas de recrutador: registro de cada mudança de status.
--
-- A coluna `employer_jobs.status` (VARCHAR(50), padrão 'Ativa') já aceita os novos
-- valores 'Pausada' e 'Arquivada'; só 'Ativa' aparece para o público. Esta migration
-- cria apenas o histórico: quem mudou, quando e de qual status para qual.
--
-- Não apaga nem altera dados. Pode ser rodada mais de uma vez.
-- Sem esta tabela a API recusa a mudança de status (503) em vez de mudar sem registro.
--
-- Apagar a vaga (ou a conta do recrutador, que apaga as vagas) apaga o histórico junto.
-- Se o admin que mudou o status for apagado, o registro fica com o autor em branco.
CREATE TABLE IF NOT EXISTS `employer_job_status_events` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `job_id` INT UNSIGNED NOT NULL,
  `actor_user_id` INT DEFAULT NULL,
  `actor_role` VARCHAR(20) NOT NULL DEFAULT '',
  `action` VARCHAR(20) NOT NULL,
  `from_status` VARCHAR(50) NOT NULL,
  `to_status` VARCHAR(50) NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `employer_job_status_events_job_idx` (`job_id`, `created_at`),
  CONSTRAINT `employer_job_status_events_job_fk`
    FOREIGN KEY (`job_id`) REFERENCES `employer_jobs` (`id`) ON DELETE CASCADE,
  CONSTRAINT `employer_job_status_events_actor_fk`
    FOREIGN KEY (`actor_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
