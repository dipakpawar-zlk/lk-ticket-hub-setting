"""The Zoho connection: refreshing access tokens safely (ADR-0007).

All credential values here are obvious placeholders. No test opens the private secrets file:
conftest turns off every env file, and these tests pass their values in directly.
"""

import logging
import uuid
from collections.abc import Callable, Iterator
from typing import Any

import httpx
import pytest
import respx
from httpx import Response
from sqlalchemy.orm import Session, sessionmaker

from app.config import PRIVATE_SECRETS_FILE, Settings
from app.errors import AppError
from app.models import Role, User
from app.zoho import oauth, tokens
from tests.settings_app import client_for

MakeUser = Callable[..., User]
ACCOUNTS = "http://accounts.test"
API = "http://api.test"
SECRETS = (
    "placeholder-client-id",
    "placeholder-client-secret",
    "placeholder-refresh-token",
    "placeholder-access-1",
)


def _settings(**overrides: Any) -> Settings:
    values: dict[str, Any] = {
        "zoho_accounts_url": ACCOUNTS,
        "zoho_api_domain": API,
        "zoho_client_id": SECRETS[0],
        "zoho_client_secret": SECRETS[1],
        "zoho_refresh_token": SECRETS[2],
    }
    return Settings(_env_file=None, app_env="test", **{**values, **overrides})


USER = User(id=uuid.uuid4(), email="x@example.test", full_name="X", zoho_user_id="z")


def _token_reply(token: str = SECRETS[3], expires_in: int = 3600) -> Response:
    return Response(
        200,
        json={
            "access_token": token,
            "api_domain": API,
            "token_type": "Bearer",
            "expires_in": expires_in,
        },
    )


@pytest.fixture
def accounts() -> Iterator[respx.MockRouter]:
    with respx.mock(assert_all_called=False) as router:
        router.post(f"{ACCOUNTS}/oauth/v2/token").mock(return_value=_token_reply())
        yield router


# --- configuration ----------------------------------------------------------------------------


def test_the_private_file_is_named_last_in_the_loader_config_and_never_opened_by_tests() -> None:
    import inspect

    assert PRIVATE_SECRETS_FILE == r"C:\LK-Private-Secrets\lk-ticket-hub\secrets.env"
    source = inspect.getsource(Settings)
    assert source.index("../.env") < source.index("PRIVATE_SECRETS_FILE")  # later files win
    assert Settings.model_config["env_file"] is None  # conftest: no test reads any env file
    assert Settings(_env_file=None).zoho_client_id == ""


def test_the_api_base_prefers_the_api_domain_and_drops_a_trailing_slash() -> None:
    assert (
        _settings(zoho_api_domain="https://www.zohoapis.in/").zoho_api_base
        == "https://www.zohoapis.in"
    )
    assert _settings(zoho_api_domain="").zoho_api_base == "http://localhost:8001"


def test_missing_settings_are_reported_by_name_only() -> None:
    names = _settings(zoho_client_id="", zoho_refresh_token="").zoho_missing_for_refresh()

    assert names == ["ZOHO_CLIENT_ID", "ZOHO_REFRESH_TOKEN"]
    assert _settings().zoho_missing_for_refresh() == []


def test_secrets_are_hidden_when_settings_are_printed() -> None:
    text = repr(_settings()) + str(_settings()) + str(_settings().model_dump())

    for secret in SECRETS[1:3]:
        assert secret not in text


# --- refreshing -------------------------------------------------------------------------------


def test_the_refresh_token_is_exchanged_for_an_access_token(accounts: respx.MockRouter) -> None:
    provider = oauth.RefreshTokenProvider(_settings())

    token = provider.access_token_for(USER, purpose="read_metadata")

    assert token == SECRETS[3]
    sent = accounts.calls.last.request
    assert sent.method == "POST" and str(sent.url) == f"{ACCOUNTS}/oauth/v2/token"
    body = sent.content.decode()
    assert "grant_type=refresh_token" in body and f"refresh_token={SECRETS[2]}" in body
    assert f"client_id={SECRETS[0]}" in body and "client_secret=" in body
    assert "authorization" not in {
        h.lower() for h in sent.headers
    }  # secrets go in the body, not the URL


def test_the_access_token_is_reused_until_just_before_it_expires(
    accounts: respx.MockRouter, monkeypatch: pytest.MonkeyPatch
) -> None:
    clock = [1000.0]
    monkeypatch.setattr("app.zoho.oauth.time.monotonic", lambda: clock[0])
    provider = oauth.RefreshTokenProvider(_settings())

    provider.access_token_for(USER, purpose="read_metadata")
    clock[0] += 3600 - oauth.REFRESH_MARGIN_SECONDS - 1  # still inside the safety margin
    provider.access_token_for(USER, purpose="read_metadata")
    assert accounts.calls.call_count == 1
    clock[0] += 2  # now inside the margin: time for a new one
    provider.access_token_for(USER, purpose="read_metadata")

    assert accounts.calls.call_count == 2


def test_invalidate_forces_a_new_token(accounts: respx.MockRouter) -> None:
    provider = oauth.RefreshTokenProvider(_settings())
    provider.access_token_for(USER, purpose="read_metadata")

    provider.invalidate()
    provider.access_token_for(USER, purpose="read_metadata")

    assert accounts.calls.call_count == 2


def test_only_reading_metadata_is_allowed(accounts: respx.MockRouter) -> None:
    provider = oauth.RefreshTokenProvider(_settings())

    with pytest.raises(AppError) as refused:
        provider.access_token_for(USER, purpose="write_lead")  # type: ignore[arg-type]

    assert refused.value.code == "zoho_purpose_not_allowed"
    assert accounts.calls.call_count == 0  # Zoho wasn't even asked


@pytest.mark.parametrize(
    "reply",
    [
        Response(200, json={"error": "invalid_client"}),
        Response(200, json={"error": "invalid_code"}),
        Response(400, json={"error": "invalid_client"}),
        Response(401, text="nope"),
        Response(200, text="not json"),
        Response(200, json={"access_token": ""}),
    ],
)
def test_rejected_credentials_give_one_plain_answer_without_zohos_text(reply: Response) -> None:
    url = f"{ACCOUNTS}/oauth/v2/token"
    with respx.mock() as router:
        router.post(url).mock(return_value=reply)
        with pytest.raises(AppError) as refused:
            oauth.RefreshTokenProvider(_settings()).access_token_for(USER, purpose="read_metadata")

    assert refused.value.status_code == 502 and refused.value.code == "zoho_credentials_rejected"
    assert not any(secret in refused.value.message for secret in SECRETS)
    assert "invalid_client" not in refused.value.message


def test_zoho_errors_and_outages_are_plain_502s() -> None:
    url = f"{ACCOUNTS}/oauth/v2/token"
    with respx.mock() as router:
        router.post(url).mock(return_value=Response(503, text="busy"))
        with pytest.raises(AppError) as error:
            oauth.RefreshTokenProvider(_settings()).access_token_for(USER, purpose="read_metadata")
        assert error.value.code == "zoho_error"
    with respx.mock() as router:
        router.post(url).mock(side_effect=httpx.ConnectError("boom placeholder-refresh-token"))
        with pytest.raises(AppError) as down:
            oauth.RefreshTokenProvider(_settings()).access_token_for(USER, purpose="read_metadata")
        assert down.value.code == "zoho_unavailable"
        assert down.value.__cause__ is None and not any(s in down.value.message for s in SECRETS)


def test_missing_settings_fail_safely_without_calling_zoho(accounts: respx.MockRouter) -> None:
    provider = oauth.RefreshTokenProvider(_settings(zoho_refresh_token=""))

    with pytest.raises(AppError) as error:
        provider.access_token_for(USER, purpose="read_metadata")

    assert error.value.status_code == 503 and error.value.code == "zoho_not_connected"
    assert "ZOHO_REFRESH_TOKEN" in error.value.message
    assert accounts.calls.call_count == 0


def test_no_secret_ever_reaches_the_logs(caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.DEBUG)
    provider = oauth.RefreshTokenProvider(_settings())
    replies = [_token_reply(), Response(200, json={"error": "invalid_client"})]

    with respx.mock() as router:
        router.post(f"{ACCOUNTS}/oauth/v2/token").mock(side_effect=replies)
        provider.access_token_for(USER, purpose="read_metadata")
        provider.invalidate()
        with pytest.raises(AppError):
            provider.access_token_for(USER, purpose="read_metadata")

    assert not any(secret in caplog.text for secret in SECRETS)


# --- choosing the provider ---------------------------------------------------------------------


def test_the_provider_is_unavailable_until_everything_is_configured(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    for name in ("ZOHO_CLIENT_ID", "ZOHO_CLIENT_SECRET", "ZOHO_REFRESH_TOKEN"):
        monkeypatch.delenv(name, raising=False)

    provider = tokens.get_token_provider()

    assert isinstance(provider, tokens.UnavailableTokenProvider)
    with pytest.raises(AppError) as error:
        provider.access_token_for(USER, purpose="read_metadata")
    assert error.value.code == "zoho_not_connected"
    assert "ZOHO_CLIENT_ID" in error.value.message


@pytest.fixture
def configured(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    from app.config import get_settings

    for name, value in {
        "ZOHO_ACCOUNTS_URL": ACCOUNTS,
        "ZOHO_API_DOMAIN": API,
        "ZOHO_CLIENT_ID": SECRETS[0],
        "ZOHO_CLIENT_SECRET": SECRETS[1],
        "ZOHO_REFRESH_TOKEN": SECRETS[2],
    }.items():
        monkeypatch.setenv(name, value)
    get_settings.cache_clear()
    oauth.get_refresh_token_provider.cache_clear()
    yield
    get_settings.cache_clear()
    oauth.get_refresh_token_provider.cache_clear()


def test_lead_fields_work_end_to_end_with_the_configured_connection(
    configured: None, session_factory: sessionmaker[Session], make_user: MakeUser
) -> None:
    client, who = client_for(session_factory)  # the REAL token provider, not a test one
    who.user_id = make_user(Role.ADMIN).id
    with respx.mock() as router:
        token_route = router.post(f"{ACCOUNTS}/oauth/v2/token").mock(return_value=_token_reply())
        fields = router.get(f"{API}/crm/v6/settings/fields").mock(
            return_value=Response(
                200,
                json={
                    "fields": [{"api_name": "Street", "field_label": "Street", "data_type": "text"}]
                },
            )
        )
        first = client.get("/api/v1/admin/zoho/lead-fields?refresh=true")
        second = client.get("/api/v1/admin/zoho/lead-fields?refresh=true")

    assert first.status_code == 200 and first.json()[0]["api_name"] == "Street"
    assert second.status_code == 200
    assert token_route.call_count == 1  # the access token was reused
    assert fields.calls.last.request.headers["Authorization"] == f"Zoho-oauthtoken {SECRETS[3]}"
    assert str(fields.calls.last.request.url).startswith(API)  # the configured API domain


def test_a_missing_scope_is_explained_without_naming_any_secret(
    configured: None, session_factory: sessionmaker[Session], make_user: MakeUser
) -> None:
    client, who = client_for(session_factory)
    who.user_id = make_user(Role.ADMIN).id
    with respx.mock() as router:
        router.post(f"{ACCOUNTS}/oauth/v2/token").mock(return_value=_token_reply())
        router.get(f"{API}/crm/v6/settings/fields").mock(
            return_value=Response(401, json={"code": "OAUTH_SCOPE_MISMATCH", "status": "error"})
        )
        response = client.get("/api/v1/admin/zoho/lead-fields?refresh=true")

    assert response.status_code == 502 and response.json()["error"]["code"] == "zoho_scope_missing"
    assert not any(secret in response.text for secret in SECRETS)


def test_bad_credentials_become_a_clear_502_through_the_api(
    configured: None, session_factory: sessionmaker[Session], make_user: MakeUser
) -> None:
    client, who = client_for(session_factory)
    who.user_id = make_user(Role.ADMIN).id
    with respx.mock() as router:
        router.post(f"{ACCOUNTS}/oauth/v2/token").mock(
            return_value=Response(200, json={"error": "invalid_client"})
        )
        response = client.get("/api/v1/admin/zoho/lead-fields?refresh=true")

    assert (
        response.status_code == 502
        and response.json()["error"]["code"] == "zoho_credentials_rejected"
    )
    assert not any(secret in response.text for secret in SECRETS)


def test_the_connection_is_still_protected_by_sign_in_and_permissions(
    configured: None, session_factory: sessionmaker[Session], make_user: MakeUser
) -> None:
    from fastapi.testclient import TestClient

    from app.main import create_app

    with respx.mock(assert_all_called=False) as router:
        token_route = router.post(f"{ACCOUNTS}/oauth/v2/token").mock(return_value=_token_reply())
        signed_out = TestClient(create_app(), headers={"X-Requested-With": "lk-ticket-hub"})
        no_login = signed_out.get("/api/v1/admin/zoho/lead-fields")
        agent_client, who = client_for(session_factory)
        who.user_id = make_user(Role.AGENT).id
        agent = agent_client.get("/api/v1/admin/zoho/lead-fields")

    assert (no_login.status_code, agent.status_code) == (401, 403)
    assert token_route.call_count == 0  # Zoho is never asked for people who may not use it


def test_no_zoho_credential_appears_in_the_api_description() -> None:
    from fastapi.testclient import TestClient

    from app.main import create_app

    text = TestClient(create_app()).get("/api/openapi.json").text.lower()

    for word in ("refresh_token", "client_secret", "zoho_client", "secrets.env"):
        assert word not in text
