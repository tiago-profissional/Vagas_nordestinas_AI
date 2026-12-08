from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


AI_SERVICE_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    environment: str = "development"
    host: str = Field(default="127.0.0.1", validation_alias="AI_SERVICE_HOST")
    port: int = Field(default=8001, validation_alias="AI_SERVICE_PORT")
    openai_api_key: str = ""
    gemini_api_key: str = ""
    embeddings_model: str = Field(
        default="text-embedding-3-small",
        validation_alias="EMBEDDINGS_MODEL",
    )

    model_config = SettingsConfigDict(
        env_file=AI_SERVICE_ROOT / ".env",
        env_file_encoding="utf-8",
        env_ignore_empty=True,
        extra="ignore",
        case_sensitive=False,
    )


settings = Settings()