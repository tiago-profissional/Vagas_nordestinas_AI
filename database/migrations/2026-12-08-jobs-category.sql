-- Área da vaga (jobs.category), preenchida pelo scraper e usada no filtro "Área".
-- Mesma coluna de migrations/001_add_jobs_category.sql no repositório do
-- scraper: basta rodar uma das duas.
-- Pode rodar mais de uma vez: a coluna só é criada se ainda não existir.
SET @col := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'jobs' AND COLUMN_NAME = 'category');
SET @sql := IF(@col = 0,
  'ALTER TABLE `jobs` ADD COLUMN `category` VARCHAR(50) DEFAULT NULL, ADD INDEX `idx_jobs_category` (`category`)',
  'SELECT ''jobs.category já existe''');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SELECT COLUMN_NAME AS coluna, COLUMN_TYPE FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'jobs' AND COLUMN_NAME = 'category';
