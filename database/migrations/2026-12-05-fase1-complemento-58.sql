-- Card #58: contas conectadas (login com Google/GitHub). Pode rodar mais de uma vez.
-- Apagar o usuário apaga as conexões dele (ON DELETE CASCADE).
CREATE TABLE IF NOT EXISTS `portal_oauth_accounts` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` INT NOT NULL,
  `provider` VARCHAR(20) NOT NULL,
  `provider_user_id` VARCHAR(191) NOT NULL,
  `email` VARCHAR(254) NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `portal_oauth_provider_identity_unique` (`provider`, `provider_user_id`),
  UNIQUE KEY `portal_oauth_user_provider_unique` (`user_id`, `provider`),
  CONSTRAINT `portal_oauth_user_id_fk`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
