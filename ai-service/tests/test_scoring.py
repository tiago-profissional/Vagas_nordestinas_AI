from app.services.scoring import WEIGHTS, hybrid_score


def test_weights_add_up_to_one():
    assert round(sum(WEIGHTS.values()), 6) == 1.0


def test_example_from_screen_04():
    components = {
        "semantic": 0.88,
        "skills": 0.90,
        "experience": 0.80,
        "seniority": 1.0,
        "location": 0.60,
    }

    assert hybrid_score(components) == 85.8


def test_missing_component_counts_as_zero():
    assert hybrid_score({}) == 0.0


def test_match_endpoint():
    from fastapi.testclient import TestClient

    from app.main import app

    response = TestClient(app).post(
        "/match",
        json={
            "semantic": 1,
            "skills": 1,
            "experience": 1,
            "seniority": 1,
            "location": 1,
        },
    )

    assert response.status_code == 200
    assert response.json() == {"score": 100.0, "weights": WEIGHTS}