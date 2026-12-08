from collections.abc import Mapping, Sequence
from typing import Any, Dict, List, Tuple


def to_job(row: Mapping[str, Any]) -> Any:
    raise NotImplementedError("Job mapping has not been implemented.")


def match_resume(resume: Any, job: Any) -> Tuple[int, List[str], List[str]]:
    raise NotImplementedError("Resume-to-job matching has not been implemented.")


def rank_jobs(
    jobs: Sequence[Any], resume: Any, filters: Any
) -> List[Dict[str, Any]]:
    raise NotImplementedError("Job ranking has not been implemented.")


async def explain_job_match(resume_text: str, job: Any) -> Dict[str, Any]:
    raise NotImplementedError("Job-match explanations have not been implemented.")
