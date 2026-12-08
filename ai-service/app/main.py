from fastapi import FastAPI, HTTPException
from pydantic import BaseModel


app = FastAPI(title="Vagas Nordestinas AI Service")


class TopJobsRequest(BaseModel):
    resume_text: str
    q: str | None = None
    area: str | None = None
    location: str | None = None
    mode: str | None = None
    seniority: str | None = None
    contract: str | None = None


class ExplainMatchRequest(BaseModel):
    resume_text: str


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "ai-service"}


@app.post("/ai/match/top5")
def match_top_jobs(_: TopJobsRequest) -> None:
    raise HTTPException(
        status_code=501,
        detail="AI job ranking has not been implemented.",
    )


@app.post("/ai/match/{job_id}/explain")
def explain_job_match(job_id: str, _: ExplainMatchRequest) -> None:
    raise HTTPException(
        status_code=501,
        detail=f"AI match explanation for job {job_id} has not been implemented.",
    )
