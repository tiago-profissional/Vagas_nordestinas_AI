-- Card #77 (complemento do lote da Fase 1): faixa salarial e moeda.
-- users.salary_expectation (do lote) passa a ser o MÍNIMO da pretensão.
-- Pode rodar mais de uma vez: colunas só são criadas se ainda não existirem.
SET @col := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'salary_expectation_max');
SET @sql := IF(@col = 0,
  'ALTER TABLE `users` ADD COLUMN `salary_expectation_max` INT UNSIGNED DEFAULT NULL',
  'SELECT ''users.salary_expectation_max já existe''');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @col := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'salary_currency');
SET @sql := IF(@col = 0,
  'ALTER TABLE `users` ADD COLUMN `salary_currency` VARCHAR(3) DEFAULT NULL',
  'SELECT ''users.salary_currency já existe''');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SELECT COLUMN_NAME AS coluna_nova, COLUMN_TYPE FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users'
  AND COLUMN_NAME IN ('salary_expectation_max', 'salary_currency');
