-- =====================================================================
-- Fase 1, lote único: cards #55, #54, #56, #57 e #77
-- Cole tudo de uma vez no phpMyAdmin (aba SQL) do banco do portal.
--
-- Pode rodar mais de uma vez sem erro: as tabelas usam IF NOT EXISTS e
-- as colunas novas de `users` só são criadas se ainda não existirem
-- (funciona em MySQL 8 e em MariaDB).
--
-- Não apaga nem altera dados existentes. Os estados atuais das
-- candidaturas ('in_progress' e 'applied') continuam válidos: o card #56
-- passa a exibi-los como "Preparada" e "Enviada".
--
-- Todas as tabelas novas apagam os dados do usuário junto com a conta
-- (ON DELETE CASCADE).
-- =====================================================================


-- ---------------------------------------------------------------------
-- #55  Histórico de vagas vistas
-- Uma linha por usuário + vaga; revisitar só atualiza a data e o contador,
-- então a lista sai em ordem de visita e sem duplicar.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `portal_job_views` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` INT NOT NULL,
  `job_id` VARCHAR(64) NOT NULL,
  `job_source` VARCHAR(32) NOT NULL,
  `job_title` VARCHAR(500) NOT NULL,
  `company` VARCHAR(255) NOT NULL,
  `location` VARCHAR(255) NOT NULL DEFAULT '',
  `apply_url` TEXT DEFAULT NULL,
  `view_count` INT UNSIGNED NOT NULL DEFAULT 1,
  `first_viewed_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `last_viewed_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `portal_job_views_user_job_unique`
    (`user_id`, `job_source`, `job_id`),
  KEY `portal_job_views_user_last_idx` (`user_id`, `last_viewed_at`),
  CONSTRAINT `portal_job_views_user_id_fk`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;


-- ---------------------------------------------------------------------
-- #54  Reportar vaga
-- reason: scam | expired | wrong_info | other
-- status: open | in_review | resolved
-- A chave única impede o mesmo usuário de reportar a mesma vaga em loop.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `portal_job_reports` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` INT NOT NULL,
  `job_id` VARCHAR(64) NOT NULL,
  `job_source` VARCHAR(32) NOT NULL,
  `job_title` VARCHAR(500) NOT NULL,
  `company` VARCHAR(255) NOT NULL DEFAULT '',
  `reason` VARCHAR(32) NOT NULL,
  `details` VARCHAR(1000) NOT NULL DEFAULT '',
  `status` VARCHAR(20) NOT NULL DEFAULT 'open',
  `admin_note` VARCHAR(1000) DEFAULT NULL,
  `reviewed_by` INT DEFAULT NULL,
  `reviewed_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `portal_job_reports_user_job_unique`
    (`user_id`, `job_source`, `job_id`),
  KEY `portal_job_reports_status_created_idx` (`status`, `created_at`),
  KEY `portal_job_reports_job_idx` (`job_source`, `job_id`),
  CONSTRAINT `portal_job_reports_user_id_fk`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `portal_job_reports_reviewed_by_fk`
    FOREIGN KEY (`reviewed_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;


-- ---------------------------------------------------------------------
-- #56  Candidaturas com 7 estados + linha do tempo
-- A coluna `status` de portal_job_applications já é VARCHAR(20), então
-- os novos estados não exigem ALTER. Códigos usados pelo app:
--   in_progress = Preparada   (já existe)
--   applied     = Enviada     (já existe)
--   in_review   = Em análise
--   interview   = Entrevista
--   approved    = Aprovada
--   rejected    = Rejeitada
--   withdrawn   = Retirada
-- Cada mudança de estado vira uma linha aqui, com data.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `portal_job_application_events` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `application_id` INT UNSIGNED NOT NULL,
  `user_id` INT NOT NULL,
  `from_status` VARCHAR(20) DEFAULT NULL,
  `to_status` VARCHAR(20) NOT NULL,
  `note` VARCHAR(500) NOT NULL DEFAULT '',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `portal_app_events_application_idx` (`application_id`, `created_at`),
  KEY `portal_app_events_user_idx` (`user_id`),
  CONSTRAINT `portal_app_events_application_fk`
    FOREIGN KEY (`application_id`) REFERENCES `portal_job_applications` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `portal_app_events_user_id_fk`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- Ponto de partida da linha do tempo para as candidaturas que já existem
-- (só cria se a candidatura ainda não tiver nenhum evento).
INSERT INTO `portal_job_application_events`
  (`application_id`, `user_id`, `from_status`, `to_status`, `note`, `created_at`)
SELECT a.`id`, a.`user_id`, NULL, a.`status`, 'Registro inicial', a.`created_at`
FROM `portal_job_applications` a
WHERE NOT EXISTS (
  SELECT 1 FROM `portal_job_application_events` e
  WHERE e.`application_id` = a.`id`
);


-- ---------------------------------------------------------------------
-- #57  Consentimento separado (LGPD) e alertas de vagas
--
-- portal_user_consents é um registro que só cresce: cada aceite ou
-- revogação é uma linha nova com data. O estado atual é a linha mais
-- recente de cada tipo. Sem linha = não consentiu (opt-in).
-- consent_type: recommendations (recomendações/IA) | history (#55)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `portal_user_consents` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` INT NOT NULL,
  `consent_type` VARCHAR(40) NOT NULL,
  `granted` TINYINT(1) NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `portal_user_consents_lookup_idx` (`user_id`, `consent_type`, `id`),
  CONSTRAINT `portal_user_consents_user_id_fk`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- Alertas de vagas com os filtros salvos.
-- frequency: daily | weekly     channel: email
CREATE TABLE IF NOT EXISTS `portal_job_alerts` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` INT NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `keywords` VARCHAR(255) NOT NULL DEFAULT '',
  `location` VARCHAR(255) NOT NULL DEFAULT '',
  `work_model` VARCHAR(20) DEFAULT NULL,
  `seniority` VARCHAR(20) DEFAULT NULL,
  `min_salary` INT UNSIGNED DEFAULT NULL,
  `frequency` VARCHAR(10) NOT NULL DEFAULT 'weekly',
  `channel` VARCHAR(10) NOT NULL DEFAULT 'email',
  `active` TINYINT(1) NOT NULL DEFAULT 1,
  `last_sent_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `portal_job_alerts_user_idx` (`user_id`),
  KEY `portal_job_alerts_active_freq_idx` (`active`, `frequency`, `last_sent_at`),
  CONSTRAINT `portal_job_alerts_user_id_fk`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;


-- ---------------------------------------------------------------------
-- #77  Perfil: idioma, senioridade e pretensão salarial (tabela users)
-- languages:           lista "codigo:nivel" separada por vírgula,
--                      ex.: "pt:nativo,en:intermediario"
-- seniority:           estagio | junior | pleno | senior | especialista
-- salary_expectation:  valor mensal em reais (inteiro)
-- ---------------------------------------------------------------------
SET @col := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users'
    AND COLUMN_NAME = 'languages');
SET @sql := IF(@col = 0,
  'ALTER TABLE `users` ADD COLUMN `languages` VARCHAR(500) DEFAULT NULL',
  'SELECT ''users.languages já existe''');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @col := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users'
    AND COLUMN_NAME = 'seniority');
SET @sql := IF(@col = 0,
  'ALTER TABLE `users` ADD COLUMN `seniority` VARCHAR(20) DEFAULT NULL',
  'SELECT ''users.seniority já existe''');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @col := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users'
    AND COLUMN_NAME = 'salary_expectation');
SET @sql := IF(@col = 0,
  'ALTER TABLE `users` ADD COLUMN `salary_expectation` INT UNSIGNED DEFAULT NULL',
  'SELECT ''users.salary_expectation já existe''');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;


-- ---------------------------------------------------------------------
-- Conferência: deve listar as 5 tabelas novas e as 3 colunas novas.
-- ---------------------------------------------------------------------
SELECT TABLE_NAME AS tabela_nova
FROM information_schema.TABLES
WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_NAME IN ('portal_job_views', 'portal_job_reports',
    'portal_job_application_events', 'portal_user_consents',
    'portal_job_alerts');

SELECT COLUMN_NAME AS coluna_nova_em_users, COLUMN_TYPE
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users'
  AND COLUMN_NAME IN ('languages', 'seniority', 'salary_expectation');
