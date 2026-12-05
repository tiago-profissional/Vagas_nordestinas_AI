-- Card #52: vagas salvas (favoritos) do candidato.
-- Guarda um retrato da vaga (título, empresa, local, link) para a lista
-- continuar legível mesmo se a vaga original sair do ar.
CREATE TABLE IF NOT EXISTS `portal_saved_jobs` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` INT NOT NULL,
  `job_id` VARCHAR(64) NOT NULL,
  `job_source` VARCHAR(32) NOT NULL,
  `job_title` VARCHAR(500) NOT NULL,
  `company` VARCHAR(255) NOT NULL,
  `location` VARCHAR(255) NOT NULL DEFAULT '',
  `apply_url` TEXT DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `portal_saved_jobs_user_job_unique`
    (`user_id`, `job_source`, `job_id`),
  KEY `portal_saved_jobs_user_created_idx` (`user_id`, `created_at`),
  CONSTRAINT `portal_saved_jobs_user_id_fk`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
