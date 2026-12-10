-- Empresa e membros: várias pessoas gerenciam as mesmas vagas.
--
-- Cria `companies`, `company_members` (uma empresa por pessoa) e `company_events`
-- (registro de quem entrou, saiu ou mudou o quê) e acrescenta `employer_jobs.company_id`.
--
-- Não apaga nem altera nenhum dado: as vagas que já existem ficam com `company_id`
-- vazio (vaga avulsa, gerenciada só por quem a criou) e o nome da empresa que já está
-- salvo em cada vaga (`employer_jobs.company`) continua como está. Nenhuma empresa é
-- criada a partir de nomes. Pode rodar mais de uma vez.
--
-- Rode DEPOIS de 2026-12-01-create-employer-jobs.sql. Sem esta migration o site segue
-- como antes (sem empresas) e as rotas de empresa respondem 503.
-- Reverter (nesta ordem; apagar só a coluna deixa o índice para trás):
--   ALTER TABLE employer_jobs DROP FOREIGN KEY employer_jobs_company_fk,
--     DROP INDEX employer_jobs_company_idx, DROP COLUMN company_id;
--   DROP TABLE company_events, company_members, companies;
CREATE TABLE IF NOT EXISTS `companies` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(150) NOT NULL,
  `domain` VARCHAR(190) DEFAULT NULL,
  `description` TEXT DEFAULT NULL,
  `status` VARCHAR(20) NOT NULL DEFAULT 'Ativa',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `companies_domain_idx` (`domain`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `company_members` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `company_id` INT UNSIGNED NOT NULL,
  `user_id` INT NOT NULL,
  `role` VARCHAR(20) NOT NULL DEFAULT 'recruiter',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `company_members_user_unique` (`user_id`),
  KEY `company_members_company_idx` (`company_id`, `role`),
  CONSTRAINT `company_members_company_fk`
    FOREIGN KEY (`company_id`) REFERENCES `companies` (`id`) ON DELETE CASCADE,
  CONSTRAINT `company_members_user_fk`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `company_events` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `company_id` INT UNSIGNED NOT NULL,
  `actor_user_id` INT DEFAULT NULL,
  `action` VARCHAR(30) NOT NULL,
  `target_user_id` INT DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `company_events_company_idx` (`company_id`, `created_at`),
  CONSTRAINT `company_events_company_fk`
    FOREIGN KEY (`company_id`) REFERENCES `companies` (`id`) ON DELETE CASCADE,
  CONSTRAINT `company_events_actor_fk`
    FOREIGN KEY (`actor_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL,
  CONSTRAINT `company_events_target_fk`
    FOREIGN KEY (`target_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- Vaga de empresa: company_id preenchido. Vaga avulsa: company_id vazio.
-- Apagar a empresa apaga as vagas dela (e o registro de status delas, por cascata).
SET @col := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'employer_jobs' AND COLUMN_NAME = 'company_id');
SET @sql := IF(@col = 0,
  'ALTER TABLE `employer_jobs` ADD COLUMN `company_id` INT UNSIGNED DEFAULT NULL, ADD KEY `employer_jobs_company_idx` (`company_id`, `created_at`), ADD CONSTRAINT `employer_jobs_company_fk` FOREIGN KEY (`company_id`) REFERENCES `companies` (`id`) ON DELETE CASCADE',
  'SELECT ''employer_jobs.company_id já existe''');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SELECT COLUMN_NAME AS coluna, COLUMN_TYPE FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'employer_jobs' AND COLUMN_NAME = 'company_id';
