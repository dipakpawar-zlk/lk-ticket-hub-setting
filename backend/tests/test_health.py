import os

import pytest
from fastapi.testclient import TestClient

from app.db import database_is_reachable
from app.main import create_app


def _client(db_ok: bool) -> TestClient:
    app = create_app()
    app.dependency_overrides[database_is_reachable] = lambda: db_ok
    return TestClient(app)


def test_health_ok_when_database_reachable() -> None:
    response = _client(db_ok=True).get("/api/v1/health")

    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "database": "ok",
        "app_env": "test",
        "zoho_mode": "fake",
    }


def test_health_degraded_and_503_when_database_down() -> None:
    response = _client(db_ok=False).get("/api/v1/health")

    assert response.status_code == 503
    assert response.json()["status"] == "degraded"
    assert response.json()["database"] == "unavailable"


@pytest.mark.skipif(
    not os.environ.get("RUN_DB_TESTS"),
    reason="needs a running PostgreSQL; set RUN_DB_TESTS=1 (CI and `make test` do)",
)
def test_database_is_reachable_against_real_postgres() -> None:
    assert database_is_reachable() is True
