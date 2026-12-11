-- Candidatura pelo portal: o candidato envia uma cópia dos dados do currículo confirmado a uma
-- vaga de recrutador, com consentimento, para a empresa poder ver depois.
--
-- Cria `employer_job_applications` (uma linha por candidatura enviada pelo portal) e acrescenta
-- `employer_jobs.accepts_applications` (padrão 0: as vagas que já existem não mudam sozinhas).
--
-- A tabela nova NÃO tem user_id nem anotação privada: o que a empresa vê vem só dela e da vaga.
-- A anotação privada, a linha do tempo e o status do candidato continuam em
-- `portal_job_applications`, que o recrutador nunca lê. Cada linha daqui aponta para a candidatura
-- do candidato (`application_id`, única) e para a vaga (`job_id`); apagar qualquer uma das duas, ou
-- a conta do candidato, apaga a linha (ON DELETE CASCADE).
--
-- Não altera nem apaga nenhum dado. Pode rodar mais de uma vez.
--
-- Rode DEPOIS de 2026-12-11-companies.sql. Sem esta migration o site segue como antes: a vaga só
-- tem o link externo e as rotas de candidatura pelo portal respondem 503.
-- Esta funcionalidade só pode ir ao ar junto com a tela do recrutador (item seguinte): sem ela, o
-- candidato envia e ninguém vê. Veja docs/publicar.md.
-- Reverter (nesta ordem):
--   DROP TABLE employer_job_applications;
--   ALTER TABLE employer_jobs DROP COLUMN accepts_applications;
CREATE TABLE IF NOT EXISTS `employer_job_applications` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `application_id` INT UNSIGNED NOT NULL,
  `job_id` INT UNSIGNED NOT NULL,
  -- Cópia exata da prévia que o candidato viu. Fica vazia (NULL) quando ele retira a candidatura.
  `snapshot_json` MEDIUMTEXT DEFAULT NULL,
  `message` VARCHAR(1000) NOT NULL DEFAULT '',
  `consent_version` VARCHAR(32) NOT NULL,
  `consent_text_sha256` CHAR(64) NOT NULL,
  `consented_at` DATETIME NOT NULL,
  `withdrawn_at` DATETIME DEFAULT NULL,
  -- Reservado para a tela do recrutador (item seguinte): received | in_review | ...
  `review_status` VARCHAR(20) NOT NULL DEFAULT 'received',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `employer_job_applications_application_unique` (`application_id`),
  KEY `employer_job_applications_job_idx` (`job_id`, `created_at`),
  CONSTRAINT `employer_job_applications_application_fk`
    FOREIGN KEY (`application_id`) REFERENCES `portal_job_applications` (`id`) ON DELETE CASCADE,
  CONSTRAINT `employer_job_applications_job_fk`
    FOREIGN KEY (`job_id`) REFERENCES `employer_jobs` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- Vaga que recebe candidatura pelo portal. Padrão 0 (desligado) para as vagas existentes.
SET @col := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'employer_jobs' AND COLUMN_NAME = 'accepts_applications');
SET @sql := IF(@col = 0,
  'ALTER TABLE `employer_jobs` ADD COLUMN `accepts_applications` TINYINT(1) NOT NULL DEFAULT 0',
  'SELECT ''employer_jobs.accepts_applications já existe''');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SELECT COLUMN_NAME AS coluna, COLUMN_TYPE FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'employer_jobs' AND COLUMN_NAME = 'accepts_applications';
