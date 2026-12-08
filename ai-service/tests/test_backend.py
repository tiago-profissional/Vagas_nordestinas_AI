import asyncio

import httpx
import pytest
from fastapi.testclient import TestClient

from app import main
from backend.app.db import database
from backend.app.repositories import jobs as repository
from app.services.comparison import match_resume, rank_jobs, to_job
from app.services.embeddings import (
    MAX_EMBEDDING_BATCH_SIZE,
    MAX_EMBEDDING_TEXT_CHARS,
    _external_text,
    cosine_similarity,
    embed_texts,
)
from app.schemas.models import Job, JobFilters, ResumeSummary


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(main, "ensure_resume_table", lambda: None)
    with TestClient(main.app) as test_client:
        yield test_client


def sample_job(job_id: str = "1", **changes) -> Job:
    data = {
        "id": job_id,
        "title": "Engenheiro de Software",
        "company": "Empresa",
        "city": "Fortaleza",
        "state": "CE",
        "area": "tecnologia",
        "mode": "remoto",
        "seniority": "pleno",
        "contract": "clt",
        "skills": ["Python", "SQL"],
        "description": "Vaga para engenharia de software",
        "url": "https://example.test/jobs/1",
    }
    data.update(changes)
    return Job(**data)


def test_to_job_maps_database_fields_and_normalizes_labels():
    job = to_job(
        {
            "id": 42,
            "title": "Desenvolvedor Sênior",
            "company": None,
            "skills": '["Python", " SQL "]',
            "work_model": "Híbrido",
            "seniority": None,
            "employment_types": "Pessoa Jurídica",
            "location_text": "Recife, PE, Brasil",
            "url": None,
            "description": None,
        }
    )

    assert job.model_dump(exclude_none=True) == {
        "id": "42",
        "title": "Desenvolvedor Sênior",
        "company": "Empresa não informada",
        "city": "Recife",
        "state": "PE",
        "area": "tecnologia",
        "mode": "hibrido",
        "seniority": "senior",
        "contract": "pj",
        "skills": ["Python", "SQL"],
        "description": "",
    }


def test_match_resume_returns_matched_missing_and_percentage():
    score, matched, missing = match_resume(
        ResumeSummary(skills=[" python "], experience="", location=""),
        sample_job(),
    )

    assert (score, matched, missing) == (50, ["Python"], ["SQL"])


def test_rank_jobs_filters_and_respects_recent_sort():
    jobs = [
        sample_job("1", title="Desenvolvedor Python", city="Fortaleza"),
        sample_job("2", title="Analista de Dados", mode="presencial", city="Recife"),
    ]
    filters = JobFilters(q="desenvolvedor", location="Fortaleza", sort="recentes")

    ranked = rank_jobs(jobs, ResumeSummary(skills=["Python"], experience="", location=""), filters)

    assert [item.job.id for item in ranked] == ["1"]


def test_jobs_route_returns_ranked_matches(client, monkeypatch):
    monkeypatch.setattr(main, "list_jobs", lambda: [sample_job()])
    monkeypatch.setattr(
        main,
        "get_current_resume",
        lambda: ResumeSummary(skills=["Python"], experience="", location=""),
    )

    response = client.get("/api/jobs?skills=python")

    assert response.status_code == 200
    assert response.json()["jobs"][0]["score"] == 50
    assert response.json()["jobs"][0]["matched"] == ["Python"]


def test_jobs_route_rejects_invalid_filter(client):
    response = client.get("/api/jobs?mode=remote")

    assert response.status_code == 400
    assert response.json()["error"] == "Valor inválido em: mode"


def test_job_detail_route_returns_match_data(client, monkeypatch):
    monkeypatch.setattr(main, "get_job_by_id", lambda job_id: sample_job(job_id))
    monkeypatch.setattr(
        main,
        "get_current_resume",
        lambda: ResumeSummary(skills=["SQL"], experience="", location=""),
    )

    response = client.get("/api/jobs/15?skills=Python")

    assert response.status_code == 200
    assert response.json()["job"]["id"] == "15"
    assert response.json()["matched"] == ["Python"]
    assert response.json()["missing"] == ["SQL"]


def test_resume_read_routes_return_current_and_saved_values(client, monkeypatch):
    current = ResumeSummary(skills=["Python"], experience="", location="Recife, PE")
    saved = {
        "fileName": "cv.pdf",
        "analysis": {"score": 90},
        "updatedAt": "2026-01-01T00:00:00.000Z",
    }
    monkeypatch.setattr(main, "get_current_resume", lambda: current)
    monkeypatch.setattr(main, "get_saved_analysis", lambda: saved)

    resume_response = client.get("/api/resume")
    analysis_response = client.get("/api/resume/analysis")

    assert resume_response.json()["resume"]["location"] == "Recife, PE"
    assert analysis_response.json()["saved"] == saved


def test_resume_update_rejects_non_string_skills(client):
    response = client.put("/api/resume", json={"skills": ["Python", 123]})

    assert response.status_code == 400
    assert response.json()["error"] == "skills deve ser uma lista de textos"


def test_resume_update_cleans_skills_and_preserves_analysis(client, monkeypatch):
    saved = {}

    def save_resume(**values):
        saved.update(values)
        return True

    monkeypatch.setattr(main, "save_resume", save_resume)
    response = client.put(
        "/api/resume",
        json={
            "skills": [" Python ", "python", "", "SQL"],
            "city": " Fortaleza ",
            "fileName": " cv.pdf ",
            "analysis": {"score": 90},
        },
    )

    assert response.status_code == 200
    assert response.json() == {"success": True, "saved": 2}
    assert saved == {
        "skills": ["Python", "SQL"],
        "city": "Fortaleza",
        "state": None,
        "file_name": "cv.pdf",
        "analysis": {"score": 90},
    }


def test_job_areas_route(client):
    response = client.get("/api/jobs/areas")

    assert response.status_code == 200
    assert response.json() == {"success": True, "areas": ["tecnologia"]}


def test_active_jobs_query_applies_sql_filters(monkeypatch):
    calls = []

    def fake_fetch_all(statement, params=()):
        calls.append((statement, params))
        if statement.startswith("SHOW COLUMNS"):
            return [
                {"Field": "status"},
                {"Field": "posted_at"},
                {"Field": "collected_at"},
                {"Field": "url"},
            ]
        return []

    monkeypatch.setattr(repository, "fetch_all", fake_fetch_all)
    filters = JobFilters(
        area="tecnologia",
        location="Fortaleza",
        mode="remoto",
        seniority="senior",
        contract="clt",
    )

    assert repository.list_active_jobs(filters) == []
    query, params = calls[1]
    assert "LOWER(status) IN ('active', 'open', 'published')" in query
    assert "posted_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 45 DAY)" in query
    assert "collected_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 45 DAY)" in query
    assert "url IS NOT NULL" in query
    assert "REGEXP '^https?://" in query
    assert "location_text" in query
    assert "work_model" in query
    assert "seniority" in query
    assert "employment_types" in query
    assert params == (
        "%fortaleza%",
        "%remot%",
        "%remot%",
        "%senior%",
        "%sr%",
        "%senior%",
        "%sr%",
        "%clt%",
    )


def test_top5_endpoint_uses_sql_filtered_candidates_and_ranks(client, monkeypatch):
    candidates = [
        sample_job(str(index), description=f"Vaga com tecnologia {index}")
        for index in range(1, 7)
    ]
    received_filters = []

    def get_candidates(filters):
        received_filters.append(filters)
        return candidates

    async def fake_embeddings(texts):
        return [[1.0, 0.0]] + [[1.0, 0.0] for _ in texts[1:]], "mock-embedding"

    monkeypatch.setattr(main, "list_active_jobs", get_candidates)
    monkeypatch.setattr(main, "embed_texts", fake_embeddings)

    response = client.post(
        "/ai/match/top5",
        json={
            "resume_text": "Python and SQL experience",
            "area": "tecnologia",
            "location": "Fortaleza",
            "mode": "remoto",
            "seniority": "pleno",
            "contract": "clt",
        },
    )

    assert response.status_code == 200
    assert response.json()["total"] == 5
    assert response.json()["embedding_provider"] == "mock-embedding"
    assert received_filters[0].location == "Fortaleza"
    assert received_filters[0].mode.value == "remoto"


def test_explain_endpoint_returns_literal_evidence_only(client, monkeypatch):
    monkeypatch.setattr(
        main,
        "get_job_by_id",
        lambda job_id: sample_job(
            job_id,
            description="Experiência prática com Python em APIs.",
        ),
    )

    response = client.post(
        "/ai/match/21/explain",
        json={"resume_text": "Implementei APIs usando Python."},
    )

    assert response.status_code == 200
    result = response.json()
    assert result["score"] == 50
    assert result["matched_skills"] == [
        {
            "skill": "Python",
            "resume_excerpt": "Implementei APIs usando Python.",
            "resume_source": "resume_text",
            "job_excerpt": "Experiência prática com Python em APIs.",
            "job_source": "description",
        }
    ]
    assert result["missing_gaps"] == ["SQL"]


def test_explain_endpoint_reports_missing_job(client, monkeypatch):
    monkeypatch.setattr(main, "get_job_by_id", lambda job_id: None)

    response = client.post(
        "/ai/match/404/explain",
        json={"resume_text": "Python"},
    )

    assert response.status_code == 404


def test_embeddings_use_deterministic_fallback_without_api_key(monkeypatch):
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    monkeypatch.delenv("EMBEDDINGS_API_KEY", raising=False)
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)

    vectors, provider = asyncio.run(embed_texts(["Python APIs", "Python APIs"]))

    assert provider == "deterministic-fallback"
    assert cosine_similarity(vectors[0], vectors[1]) == pytest.approx(1.0)


def test_embeddings_fall_back_after_api_timeout(monkeypatch):
    class TimeoutClient:
        def __init__(self, *, timeout):
            self.timeout = timeout

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_):
            return None

        async def post(self, *_args, **_kwargs):
            raise httpx.TimeoutException("timed out")

    monkeypatch.setenv("OPENAI_API_KEY", "test-key")
    monkeypatch.setattr("app.services.embeddings.httpx.AsyncClient", TimeoutClient)

    vectors, provider = asyncio.run(embed_texts(["Python experience"]))

    assert provider == "deterministic-fallback"
    assert len(vectors) == 1


def test_mysql_connection_requires_ssl(monkeypatch):
    captured = {}

    class PoolStub:
        def __init__(self, **options):
            captured.update(options)

    monkeypatch.setattr(database, "MySQLConnectionPool", PoolStub)
    database._pool.cache_clear()
    try:
        database._pool()
    finally:
        database._pool.cache_clear()

    assert captured["ssl_disabled"] is False


def test_gemini_embeddings_are_bounded_and_batched(monkeypatch):
    requests = []

    class ResponseStub:
        def __init__(self, count):
            self.count = count

        def raise_for_status(self):
            return None

        def json(self):
            return {
                "embeddings": [{"values": [float(index), 1.0]} for index in range(self.count)]
            }

    class GeminiClient:
        def __init__(self, *, timeout):
            self.timeout = timeout

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_):
            return None

        async def post(self, url, *, params, json):
            requests.append((url, params, json))
            return ResponseStub(len(json["requests"]))

    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    monkeypatch.delenv("EMBEDDINGS_API_KEY", raising=False)
    monkeypatch.setenv("GEMINI_API_KEY", "test-gemini-key")
    monkeypatch.setattr("app.services.embeddings.httpx.AsyncClient", GeminiClient)

    texts = ["Python " + ("x" * 5000) for _ in range(MAX_EMBEDDING_BATCH_SIZE + 1)]
    vectors, provider = asyncio.run(embed_texts(texts))

    assert provider == "gemini-embedding-001"
    assert len(vectors) == len(texts)
    assert len(requests) == 2
    assert all(len(call[2]["requests"]) <= MAX_EMBEDDING_BATCH_SIZE for call in requests)
    assert all(
        len(item["content"]["parts"][0]["text"]) <= MAX_EMBEDDING_TEXT_CHARS
        for _, _, body in requests
        for item in body["requests"]
    )
    assert all(params["key"] == "test-gemini-key" for _, params, _ in requests)


def test_explanation_quotes_are_literal_and_bounded():
    long_resume_sentence = "Experiência prática com Python " + ("e projetos " * 200)
    result = main.build_explanation(
        long_resume_sentence,
        ResumeSummary(skills=[], experience="", location=""),
        sample_job(description="Experiência com Python."),
    )

    evidence = result.matched_skills[0]
    assert evidence.resume_excerpt in long_resume_sentence
    assert evidence.job_excerpt in "Engenheiro de Software. Experiência com Python."
    assert "Python" in evidence.resume_excerpt
    assert len(evidence.resume_excerpt) <= 1000


def test_job_queries_include_recent_and_valid_link_predicates(monkeypatch):
    statements = []

    def fake_fetch_all(statement, params=()):
        statements.append(statement)
        if statement.startswith("SHOW COLUMNS"):
            return [
                {"Field": "posted_at"},
                {"Field": "collected_at"},
                {"Field": "url"},
            ]
        return []

    monkeypatch.setattr(repository, "fetch_all", fake_fetch_all)
    repository.list_jobs()

    assert "WHERE (" in statements[1]
    assert "INTERVAL 45 DAY" in statements[1]
    assert "url IS NOT NULL" in statements[1]


def test_job_detail_query_excludes_stale_or_unlinked_rows(monkeypatch):
    statements = []

    def fake_fetch_all(statement, params=()):
        return [
            {"Field": "posted_at"},
            {"Field": "collected_at"},
            {"Field": "url"},
        ]

    def fake_fetch_one(statement, params=()):
        statements.append((statement, params))
        return None

    monkeypatch.setattr(repository, "fetch_all", fake_fetch_all)
    monkeypatch.setattr(repository, "fetch_one", fake_fetch_one)

    assert repository.get_job_by_id("123") is None
    query, params = statements[0]
    assert "WHERE id = %s AND" in query
    assert "INTERVAL 45 DAY" in query
    assert "url IS NOT NULL" in query
    assert params == ("123",)


def test_job_query_excludes_rows_when_no_recent_date_or_url_column(monkeypatch):
    monkeypatch.setattr(
        repository,
        "fetch_all",
        lambda _statement, _params=(): [{"Field": "title"}],
    )

    assert repository._active_job_clause() == "1 = 0"


def test_external_embedding_text_is_redacted_and_size_limited():
    text = "Contact ana@example.test or +1 (555) 123-4567. " + ("x" * 5000)
    result = _external_text(text)

    assert "ana@example.test" not in result
    assert "555" not in result
    assert len(result) <= MAX_EMBEDDING_TEXT_CHARS
