-- Fase 2, lote do currículo: cards #78, #59, #79, #80 e #81.
-- Pode rodar mais de uma vez. Não apaga nem altera dados existentes.

-- Cada envio é uma versão. O arquivo fica no disco do servidor, fora da
-- pasta pública; aqui ficam o estado, o perfil extraído e o confirmado.
CREATE TABLE IF NOT EXISTS `portal_resumes` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` INT NOT NULL,
  `version` INT UNSIGNED NOT NULL,
  `original_name` VARCHAR(160) NOT NULL,
  `stored_name` VARCHAR(80) NOT NULL,
  `file_kind` VARCHAR(8) NOT NULL,
  `size_bytes` INT UNSIGNED NOT NULL,
  `status` VARCHAR(16) NOT NULL DEFAULT 'queued',
  `error_code` VARCHAR(32) DEFAULT NULL,
  `attempts` INT UNSIGNED NOT NULL DEFAULT 0,
  `extracted_text` MEDIUMTEXT DEFAULT NULL,
  `profile_json` MEDIUMTEXT DEFAULT NULL,
  `tips_json` TEXT DEFAULT NULL,
  `ai_score` TINYINT UNSIGNED DEFAULT NULL,
  `confirmed_json` MEDIUMTEXT DEFAULT NULL,
  `confirmed_at` DATETIME DEFAULT NULL,
  `confirmed_revision` INT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `portal_resumes_user_version_unique` (`user_id`, `version`),
  CONSTRAINT `portal_resumes_user_id_fk`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- Registro de exclusões (#81). Guarda só números e data, nenhum dado do
-- currículo, e continua existindo depois que a conta é apagada.
CREATE TABLE IF NOT EXISTS `portal_resume_audit` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` INT NOT NULL,
  `resume_version` INT UNSIGNED NOT NULL,
  `action` VARCHAR(32) NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `portal_resume_audit_user_idx` (`user_id`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
