-- Card #56 (complemento do lote da Fase 1): nota pessoal por candidatura.
-- Aplicar DEPOIS de 2026-12-05-fase1-lote-55-54-56-57-77.sql.
-- Pode rodar mais de uma vez: a coluna só é criada se ainda não existir.
SET @col := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'portal_job_applications'
    AND COLUMN_NAME = 'personal_note');
SET @sql := IF(@col = 0,
  'ALTER TABLE `portal_job_applications` ADD COLUMN `personal_note` VARCHAR(2000) NOT NULL DEFAULT ''''',
  'SELECT ''portal_job_applications.personal_note já existe''');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SELECT COLUMN_NAME AS coluna_nova, COLUMN_TYPE
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'portal_job_applications'
  AND COLUMN_NAME = 'personal_note';
