from typing import Any, Dict, List, Sequence, Set, Tuple


def _cosine_similarity(
    vec_a: Sequence[float], vec_b: Sequence[float]
) -> float:
    raise NotImplementedError("Cosine similarity has not been implemented.")


def _extract_keywords(text: str) -> Set[str]:
    raise NotImplementedError("Keyword extraction has not been implemented.")


def _compute_structured_overlap(
    resume_text: str, job_text: str
) -> Tuple[float, List[str], List[str]]:
    raise NotImplementedError("Structured skill matching has not been implemented.")


async def rank_top_jobs(
    resume_id: int, resume_text: str, limit: int = 5
) -> List[Dict[str, Any]]:
    raise NotImplementedError("Job ranking has not been implemented.")


async def explain_job_match(
    job_id: int, resume_text: str
) -> Dict[str, Any]:
    raise NotImplementedError("Job-match explanations have not been implemented.")
            