"""A test app: the real app plus one probe route per permission, signed in as a chosen user."""

import uuid
from collections.abc import Iterator
from typing import Annotated

from fastapi import APIRouter, Depends, FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

from app.db import get_session
from app.main import create_app
from app.models import User
from app.security.current_user import get_current_user_id
from app.security.permissions import Permission
from app.security.rbac import require_permission
from app.services.audit import record_audit
from app.zoho.tokens import get_token_provider


class SignedIn:
    """Who the test client is. Change `.user_id` between calls to switch user."""

    def __init__(self) -> None:
        self.user_id: uuid.UUID = uuid.uuid4()


class StaticTestTokens:
    """A fixed test token for the fake Zoho. Real tokens come with sign-in."""

    def access_token_for(self, user: User, *, purpose: str) -> str:
        return "test-token"


def build_app(
    factory: sessionmaker[Session], *, with_zoho: bool = False
) -> tuple[FastAPI, SignedIn]:
    app = create_app()
    who = SignedIn()

    def _session() -> Iterator[Session]:
        with factory() as session:
            yield session

    app.dependency_overrides[get_session] = _session
    app.dependency_overrides[get_current_user_id] = lambda: who.user_id
    if with_zoho:
        app.dependency_overrides[get_token_provider] = lambda: StaticTestTokens()

    probes = APIRouter(prefix="/probe")

    def add_probe(permission: Permission) -> None:
        @probes.get(f"/{permission.value}")
        def probe(
            user: Annotated[User, Depends(require_permission(permission))],
        ) -> dict[str, str]:
            return {"user": str(user.id)}

    for permission in Permission:
        add_probe(permission)

    @probes.post("/audited")
    def audited(
        user: Annotated[User, Depends(require_permission(Permission.USERS_MANAGE))],
        session: Annotated[Session, Depends(get_session)],
        fail: bool = False,
    ) -> dict[str, bool]:
        record_audit(
            session,
            actor_user_id=user.id,
            action="test.changed",
            entity_type="test",
            entity_id="1",
            before={"a": 1},
            after={"a": 2},
        )
        if fail:
            raise RuntimeError("boom")  # nothing is committed, so the audit row is lost too
        session.commit()
        return {"ok": True}

    app.include_router(probes, prefix="/api/v1")
    return app, who


def client_for(
    factory: sessionmaker[Session], *, with_zoho: bool = False
) -> tuple[TestClient, SignedIn]:
    app, who = build_app(factory, with_zoho=with_zoho)
    headers = {"X-Requested-With": "lk-ticket-hub"}  # what the real frontend sends on every call
    return TestClient(app, raise_server_exceptions=False, headers=headers), who
