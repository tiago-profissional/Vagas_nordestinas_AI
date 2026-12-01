CREATE TABLE IF NOT EXISTS `employer_jobs` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` INT NOT NULL,
  `title` VARCHAR(150) NOT NULL,
  `company` VARCHAR(100) NOT NULL,
  `city` VARCHAR(100) NOT NULL,
  `state` VARCHAR(10) NOT NULL,
  `work_mode` VARCHAR(20) NOT NULL DEFAULT 'remote',
  `employment_type` VARCHAR(30) DEFAULT NULL,
  `salary_min` INT DEFAULT NULL,
  `salary_max` INT DEFAULT NULL,
  `currency` VARCHAR(3) NOT NULL DEFAULT 'BRL',
  `description` TEXT NOT NULL,
  `url` VARCHAR(500) DEFAULT NULL,
  `status` VARCHAR(50) NOT NULL DEFAULT 'Ativa',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `employer_jobs_user_id_created_at_idx` (`user_id`, `created_at`),
  CONSTRAINT `employer_jobs_user_id_fk`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
