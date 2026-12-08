from functools import lru_cache

from mysql.connector.pooling import MySQLConnectionPool

from app.core.config import settings


@lru_cache(maxsize=1)
def _pool() -> MySQLConnectionPool:
    options: dict[str, object] = {
        "pool_name": "vagas_nordestinas",
        "pool_size": settings.db_pool_size,
        "host": settings.db_host,
        "port": settings.db_port,
        "database": settings.db_name,
        "user": settings.db_user,
        "password": settings.db_password,
        "charset": settings.db_charset,
        "ssl_disabled": settings.db_ssl_mode.upper() == "DISABLED",
    }
    if settings.db_ssl_ca:
        options["ssl_ca"] = settings.db_ssl_ca
    return MySQLConnectionPool(**options)


def init_pool() -> None:
    _pool()


def ensure_matching_tables() -> None:
    """Create the embeddings and match audit tables if they do not exist."""
    conn = _pool().get_connection()
    cursor = conn.cursor()
    try:
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS job_embeddings (
                id INT AUTO_INCREMENT PRIMARY KEY,
                job_id INT NOT NULL UNIQUE,
                embedding JSON NOT NULL,
                model VARCHAR(100) NOT NULL,
                version VARCHAR(50) NOT NULL,
                content_hash VARCHAR(64) NOT NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                INDEX idx_job_embeddings_hash (content_hash),
                CONSTRAINT fk_job_embeddings_job
                    FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            """
        )

        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS candidate_embeddings (
                id INT AUTO_INCREMENT PRIMARY KEY,
                candidate_id INT NOT NULL,
                resume_id INT NOT NULL UNIQUE,
                embedding JSON NOT NULL,
                model VARCHAR(100) NOT NULL,
                version VARCHAR(50) NOT NULL,
                content_hash VARCHAR(64) NOT NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                INDEX idx_candidate_embeddings_candidate (candidate_id),
                INDEX idx_candidate_embeddings_hash (content_hash),
                CONSTRAINT fk_candidate_embeddings_resume
                    FOREIGN KEY (resume_id) REFERENCES users(id) ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            """
        )

        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS match_runs (
                id INT AUTO_INCREMENT PRIMARY KEY,
                resume_id INT NOT NULL,
                job_id INT NOT NULL,
                score_version VARCHAR(50) NOT NULL DEFAULT 'v1.0',
                semantic_score FLOAT NOT NULL,
                structured_score FLOAT NOT NULL,
                final_score FLOAT NOT NULL,
                factors JSON NOT NULL,
                gaps JSON NOT NULL,
                model_version VARCHAR(100) NOT NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                INDEX idx_match_runs_resume (resume_id),
                INDEX idx_match_runs_job (job_id),
                CONSTRAINT fk_match_runs_resume
                    FOREIGN KEY (resume_id) REFERENCES users(id) ON DELETE CASCADE,
                CONSTRAINT fk_match_runs_job
                    FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            """
        )

        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS match_explanations (
                id INT AUTO_INCREMENT PRIMARY KEY,
                match_run_id INT NOT NULL UNIQUE,
                factors JSON NOT NULL,
                gaps JSON NOT NULL,
                evidence_ids JSON NOT NULL,
                model_version VARCHAR(100) NOT NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                CONSTRAINT fk_match_explanations_run
                    FOREIGN KEY (match_run_id) REFERENCES match_runs(id) ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            """
        )

        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        cursor.close()
        conn.close()