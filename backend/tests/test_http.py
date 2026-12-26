import json
import logging

import pytest
from fastapi.testclient import TestClient
from pydantic import BaseModel, ValidationError

from reach_api.app import create_app
from reach_api.settings import Settings


def settings(**overrides) -> Settings:
    return Settings(**{"_env_file": None, **overrides})


def test_versioned_liveness_and_request_correlation(caplog):
    with TestClient(create_app(settings())) as client, caplog.at_level(logging.INFO, "reach.http"):
        response = client.get("/api/v1/health/live")
        legacy = client.get("/api/health/live")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
    assert legacy.status_code == 404
    assert legacy.json()["error"]["request_id"] == legacy.headers["x-request-id"]
    entries = [json.loads(record.getMessage()) for record in caplog.records]
    assert [entry["request_id"] for entry in entries] == [
        response.headers["x-request-id"], legacy.headers["x-request-id"]
    ]
    assert [entry["status"] for entry in entries] == [200, 404]


def test_validation_and_unhandled_exception_do_not_echo_inputs(caplog):
    app = create_app(settings())
    test_secret = "sample-test-only-sensitive-input"

    class Payload(BaseModel):
        count: int

    @app.post("/api/v1/test-validation")
    def validate(_payload: Payload):
        raise AssertionError("Valid input should not reach this test route")

    @app.get("/api/v1/test-unhandled")
    def unhandled():
        raise RuntimeError(test_secret)

    with TestClient(app) as client, caplog.at_level(logging.INFO, "reach.http"):
        invalid = client.post("/api/v1/test-validation", json={"count": test_secret})
        failed = client.get("/api/v1/test-unhandled", params={"secret": test_secret})
    for response, status, code in [(invalid, 422, "invalid_request"), (failed, 500, "internal_error")]:
        assert response.status_code == status
        assert response.json()["error"]["code"] == code
        assert response.json()["error"]["request_id"] == response.headers["x-request-id"]
        assert test_secret not in response.text
    assert test_secret not in caplog.text


@pytest.mark.parametrize("host,origin,local", [
    ("127.0.0.1", "http://localhost:5173", False),
    ("0.0.0.0", "http://localhost:5173", True),
    ("127.0.0.1", "http://192.168.1.100:5173", True),
    ("127.0.0.1", "https://localhost/path", False),
    ("0.0.0.0", "https://localhost", False),
    ("127.0.0.1", "https://reach.example", False),
])
def test_unsafe_transport_settings_rejected(host, origin, local):
    with pytest.raises(ValidationError):
        settings(bind_host=host, browser_origin=origin, insecure_loopback=local)


def test_explicit_loopback_http_origin():
    config = settings(insecure_loopback=True, browser_origin="http://127.0.0.1:5173")
    assert config.bind_host == "127.0.0.1"
