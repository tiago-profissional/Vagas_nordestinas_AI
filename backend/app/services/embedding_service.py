import hashlib
import json
import os
from google import genai
from app.core.config import settings
from app.db.database import _pool

MODEL_NAME = "gemini-embedding-001"


def compute_content_hash(text: str, model: str = MODEL_NAME, version: str = "v1") -> str:
    payload = f"{version}:{model}:{text.strip()}".encode("utf-8")
    return hashlib.sha256(payload).hexdigest()


async def generate_vector(text: str) -> list[float]:
    clean_text = text.strip()
    if not clean_text:
        raise ValueError("Texto vazio não pode gerar embedding.")

    api_key = settings.gemini_api_key or os.getenv("GEMINI_API_KEY")
    client = genai.Client(api_key=api_key)
    response = client.models.embed_content(
        model=MODEL_NAME,
        contents=clean_text,
    )
    return list(response.embeddings[0].values)


async def upsert_job_embedding(job_id: int, job_text: str) -> dict:
    content_hash = compute_content_hash(job_text)
    conn = _pool().get_connection()
    cursor = conn.cursor(dictionary=True)
    try:
        cursor.execute(
            "SELECT content_hash FROM job_embeddings WHERE job_id = %s",
            (job_id,),
        )
        row = cursor.fetchone()

        if row and row["content_hash"] == content_hash:
            return {"job_id": job_id, "cached": True, "model": MODEL_NAME}

        vector = await generate_vector(job_text)
        cursor.execute(''
            """
            INSERT INTO job_embeddings (job_id, embedding, content_hash, model)
            VALUES (%s, %s, %s, %s)
            ON DUPLICATE KEY UPDATE
                embedding = VALUES(embedding),
                content_hash = VALUES(content_hash),
                model = VALUES(model)
            """,
            (job_id, json.dumps(vector), content_hash, MODEL_NAME),
        )
        conn.commit()
        return {"job_id": job_id, "cached": False, "model": MODEL_NAME, "dims": len(vector)}
    finally:
        cursor.close()
        conn.close()


async def upsert_candidate_embedding(candidate_id: int, resume_id: int, resume_text: str) -> dict:
    content_hash = compute_content_hash(resume_text)
    conn = _pool().get_connection()
    cursor = conn.cursor(dictionary=True)
    try:
        cursor.execute(
            "SELECT content_hash FROM candidate_embeddings WHERE resume_id = %s",
            (resume_id,),
        )
        row = cursor.fetchone()

        if row and row["content_hash"] == content_hash:
            return {
                "candidate_id": candidate_id,
                "resume_id": resume_id,
                "cached": True,
                "model": MODEL_NAME,
            }

        vector = await generate_vector(resume_text)
        cursor.execute(
            """
            INSERT INTO candidate_embeddings (candidate_id, resume_id, embedding, content_hash, model)
            VALUES (%s, %s, %s, %s, %s)
            ON DUPLICATE KEY UPDATE
                candidate_id = VALUES(candidate_id),
                embedding = VALUES(embedding),
                content_hash = VALUES(content_hash),
                model = VALUES(model)
            """,
            (candidate_id, resume_id, json.dumps(vector), content_hash, MODEL_NAME),
        )
        conn.commit()
        return {
            "candidate_id": candidate_id,
            "resume_id": resume_id,
            "cached": False,
            "model": MODEL_NAME,
            "dims": len(vector),
        }
    finally:
        cursor.close()
        conn.close()