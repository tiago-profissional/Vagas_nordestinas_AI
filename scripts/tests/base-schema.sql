-- Tabelas que já existem na produção e que as migrations do projeto não criam.
-- Só para o banco temporário de teste (versão mínima, com as colunas usadas pelo código).
CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(255) NOT NULL UNIQUE,
  password VARCHAR(255) NOT NULL,
  role VARCHAR(20) NOT NULL DEFAULT 'candidate',
  phone VARCHAR(40) NULL, birth_date DATE NULL, city VARCHAR(120) NULL, state VARCHAR(10) NULL,
  bio TEXT NULL, desired_role VARCHAR(160) NULL, work_model VARCHAR(20) NULL,
  contract_type VARCHAR(20) NULL, availability VARCHAR(20) NULL, skills TEXT NULL,
  avatar_url VARCHAR(500) NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS jobs (
  id INT AUTO_INCREMENT PRIMARY KEY, source VARCHAR(50), source_url TEXT, apply_url TEXT,
  title VARCHAR(500), company VARCHAR(255), description MEDIUMTEXT, work_mode VARCHAR(50),
  seniority VARCHAR(50), employment_type VARCHAR(50), city VARCHAR(120), state VARCHAR(100),
  salary_min INT NULL, salary_max INT NULL, skills TEXT NULL,
  published_at DATETIME NULL, fetched_at DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS tickets (
  id INT AUTO_INCREMENT PRIMARY KEY, ticket_number VARCHAR(40) NOT NULL UNIQUE, user_id INT NULL,
  title VARCHAR(160) NOT NULL, description TEXT NOT NULL, category VARCHAR(40) NOT NULL,
  status ENUM('analysis','waiting','resolved') NOT NULL DEFAULT 'analysis',
  priority VARCHAR(16) NOT NULL DEFAULT 'normal',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
