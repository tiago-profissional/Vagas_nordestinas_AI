-- Card #71: conversa dos chamados. Pode rodar mais de uma vez.
-- `user_id` é o dono do chamado: apagar a conta apaga a conversa inteira.
-- Sem chave estrangeira para `tickets`, cujo tipo de id não está no repositório.
CREATE TABLE IF NOT EXISTS `portal_ticket_messages` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `ticket_id` BIGINT UNSIGNED NOT NULL,
  `user_id` INT NOT NULL,
  `author_role` VARCHAR(16) NOT NULL DEFAULT 'user',
  `body` TEXT NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `portal_ticket_messages_ticket_idx` (`ticket_id`, `id`),
  CONSTRAINT `portal_ticket_messages_user_fk`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
