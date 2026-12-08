from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    app_name: str = "Vagas Nordestinas API"
    environment: str = "development"
    host: str = "127.0.0.1"
    port: int = 3001
    frontend_url: str = "http://localhost:3000"
    ai_service_url: str = "http://localhost:8001"

    db_host: str = "127.0.0.1"
    db_port: int = 3306
    db_name: str = "vagas_nordestinas"
    db_user: str = "root"
    db_password: str = ""
    db_charset: str = "utf8mb4"
    db_ssl_mode: str = "REQUIRED"
    db_ssl_ca: str | None = None
    db_pool_size: int = 5

    resume_table: str = "curriculos"
    demo_user_id: int = 1
    GEMINI_API_KEY: str = ""

    model_config = SettingsConfigDict(
        env_file=BACKEND_ROOT / ".env",
        env_file_encoding="utf-8",
        env_ignore_empty=True,
        extra="ignore",
        case_sensitive=False,
    )


settings = Settings()