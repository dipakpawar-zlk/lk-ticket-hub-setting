from fastapi.testclient import TestClient

from main import app

client = TestClient(app)
HEADERS = {"Authorization": "Zoho-oauthtoken test-token"}


def test_lead_fields_need_a_user_token() -> None:
    assert client.get("/crm/v6/settings/fields", params={"module": "Leads"}).status_code == 401


def test_lead_fields_are_returned_in_zohos_shape() -> None:
    response = client.get("/crm/v6/settings/fields", params={"module": "Leads"}, headers=HEADERS)

    assert response.status_code == 200
    by_name = {f["api_name"]: f for f in response.json()["fields"]}
    assert by_name["Street"]["data_type"] == "text"
    assert by_name["Created_Time"]["read_only"] is True
    assert {"actual_value": "Do Not Contact", "display_value": "Do Not Contact"} in by_name[
        "Lead_Status"
    ]["pick_list_values"]


def test_only_the_leads_module_is_known() -> None:
    response = client.get("/crm/v6/settings/fields", params={"module": "Deals"}, headers=HEADERS)

    assert response.status_code == 400


def test_the_token_endpoint_gives_an_access_token_for_a_refresh_grant() -> None:
    response = client.post(
        "/oauth/v2/token",
        data={
            "grant_type": "refresh_token",
            "client_id": "a",
            "client_secret": "b",
            "refresh_token": "c",
        },
    )

    body = response.json()
    assert (
        response.status_code == 200
        and body["token_type"] == "Bearer"
        and body["expires_in"] == 3600
    )
    assert body["access_token"]


def test_the_token_endpoint_answers_200_with_an_error_for_missing_credentials() -> None:
    response = client.post(
        "/oauth/v2/token", data={"grant_type": "refresh_token", "client_id": "a"}
    )

    assert response.status_code == 200 and response.json() == {"error": "invalid_client"}
