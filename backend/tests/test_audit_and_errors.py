"""Audit rows are saved with the change they describe, and errors use the documented shape."""

from collections.abc import Callable

from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from app.models import AuditLog, Role, User
from tests.settings_app import client_for

MakeUser = Callable[..., User]


def _rows(factory: sessionmaker[Session]) -> list[AuditLog]:
    with factory() as session:
        return list(session.scalars(select(AuditLog)))


def test_audit_row_records_actor_before_after_and_correlation_id(
    session_factory: sessionmaker[Session], make_user: MakeUser
) -> None:
    client, who = client_for(session_factory)
    admin = make_user(Role.ADMIN)
    who.user_id = admin.id

    response = client.post("/api/v1/probe/audited", headers={"X-Request-ID": "req-123"})

    assert response.status_code == 200
    assert response.headers["X-Request-ID"] == "req-123"
    (row,) = _rows(session_factory)
    assert row.actor_user_id == admin.id
    assert (row.action, row.entity_type, row.entity_id) == ("test.changed", "test", "1")
    assert (row.before, row.after) == ({"a": 1}, {"a": 2})
    assert row.correlation_id == "req-123"
    assert row.at is not None


def test_a_request_id_is_generated_when_the_one_sent_is_not_plain(
    session_factory: sessionmaker[Session], make_user: MakeUser
) -> None:
    client, who = client_for(session_factory)
    who.user_id = make_user(Role.ADMIN).id

    response = client.post("/api/v1/probe/audited", headers={"X-Request-ID": "x" * 100})

    generated = response.headers["X-Request-ID"]
    assert len(generated) == 36  # a UUID, not the long value we sent
    assert _rows(session_factory)[0].correlation_id == generated


def test_a_failed_change_leaves_no_audit_row(
    session_factory: sessionmaker[Session], make_user: MakeUser
) -> None:
    client, who = client_for(session_factory)
    who.user_id = make_user(Role.ADMIN).id

    response = client.post("/api/v1/probe/audited?fail=true")

    assert response.status_code == 500
    assert _rows(session_factory) == []


def test_an_unexpected_error_uses_the_error_shape_and_keeps_the_request_id(
    session_factory: sessionmaker[Session], make_user: MakeUser
) -> None:
    client, who = client_for(session_factory)
    who.user_id = make_user(Role.ADMIN).id

    response = client.post("/api/v1/probe/audited?fail=true", headers={"X-Request-ID": "req-500"})

    assert response.status_code == 500
    assert response.json() == {
        "error": {
            "code": "internal_error",
            "message": "Something went wrong on our side. Please try again.",
            "details": {},
        }
    }
    assert "boom" not in response.text
    assert response.headers["X-Request-ID"] == "req-500"


def test_http_errors_keep_their_headers(session_factory: sessionmaker[Session]) -> None:
    client, _ = client_for(session_factory)

    response = client.post("/api/v1/health")  # health only allows GET

    assert response.status_code == 405
    assert "GET" in response.headers["Allow"]
    assert response.json()["error"]["code"] == "method_not_allowed"


def test_not_found_uses_the_error_shape(session_factory: sessionmaker[Session]) -> None:
    client, _ = client_for(session_factory)

    response = client.get("/api/v1/nothing-here")

    assert response.status_code == 404
    assert response.json() == {
        "error": {"code": "not_found", "message": "Not Found", "details": {}}
    }


def test_validation_errors_are_400_and_do_not_echo_the_value(
    session_factory: sessionmaker[Session], make_user: MakeUser
) -> None:
    client, who = client_for(session_factory)
    who.user_id = make_user(Role.ADMIN).id

    response = client.post("/api/v1/probe/audited?fail=not-a-bool-secret-value")

    assert response.status_code == 400
    error = response.json()["error"]
    assert error["code"] == "validation_failed"
    assert error["details"]["fields"][0]["field"] == "query.fail"
    assert "secret-value" not in response.text
