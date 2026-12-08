from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from app.services.embedding_service import (
    upsert_candidate_embedding,
    upsert_job_embedding,
)


router = APIRouter(prefix="/embeddings", tags=["embeddings"])


class JobEmbeddingRequest(BaseModel):
    job_id: int
    job_text: str


class CandidateEmbeddingRequest(BaseModel):
    candidate_id: int
    resume_id: int
    resume_text: str


@router.post("/jobs")
async def create_job_embedding(payload: JobEmbeddingRequest):
    try:
        return await upsert_job_embedding(payload.job_id, payload.job_text)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@router.post("/candidates")
async def create_candidate_embedding(payload: CandidateEmbeddingRequest):
    try:
        return await upsert_candidate_embedding(
            payload.candidate_id, payload.resume_id, payload.resume_text
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))