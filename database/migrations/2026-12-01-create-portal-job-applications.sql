CREATE TABLE IF NOT EXISTS `portal_job_applications` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` INT NOT NULL,
  `job_id` VARCHAR(64) NOT NULL,
  `job_source` VARCHAR(32) NOT NULL,
  `job_title` VARCHAR(500) NOT NULL,
  `company` VARCHAR(255) NOT NULL,
  `location` VARCHAR(255) NOT NULL DEFAULT '',
  `apply_url` TEXT DEFAULT NULL,
  `status` VARCHAR(20) NOT NULL DEFAULT 'in_progress',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `portal_applications_user_job_unique`
    (`user_id`, `job_source`, `job_id`),
  KEY `portal_applications_user_created_idx` (`user_id`, `created_at`),
  CONSTRAINT `portal_applications_user_id_fk`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
