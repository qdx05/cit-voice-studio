import json

from fastapi import FastAPI
from fastapi.testclient import TestClient

from apps import admin_auth


def _client(tmp_path, monkeypatch):
    monkeypatch.setenv("CIT_ADMIN_USERNAME", "admin")
    monkeypatch.setenv("CIT_ADMIN_PASSWORD", "test-password")
    monkeypatch.setenv("CIT_AUTH_SECRET", "x" * 64)
    monkeypatch.setenv("CIT_COOKIE_SECURE", "false")
    monkeypatch.setattr(admin_auth, "_session_file", lambda: tmp_path / "sessions.json")
    admin_auth._sessions.clear()
    admin_auth._attempts.clear()
    app = FastAPI()
    app.include_router(admin_auth.router)
    return TestClient(app)


def test_admin_login_cookie_and_logout(tmp_path, monkeypatch):
    client = _client(tmp_path, monkeypatch)
    assert client.get("/api/auth/status").json() == {
        "configured": True, "authenticated": False
    }

    failed = client.post("/api/auth/login", json={
        "username": "admin", "password": "wrong"
    })
    assert failed.status_code == 401

    logged_in = client.post("/api/auth/login", json={
        "username": "admin", "password": "test-password"
    })
    assert logged_in.status_code == 200
    cookie = logged_in.headers["set-cookie"].lower()
    assert "httponly" in cookie
    assert "samesite=strict" in cookie
    assert client.get("/api/auth/status").json()["authenticated"] is True

    persisted = json.loads((tmp_path / "sessions.json").read_text())
    assert len(persisted) == 1
    assert "test-password" not in json.dumps(persisted)

    assert client.post("/api/auth/logout").status_code == 200
    assert client.get("/api/auth/status").json()["authenticated"] is False


def test_login_fails_closed_without_secret(tmp_path, monkeypatch):
    client = _client(tmp_path, monkeypatch)
    monkeypatch.setenv("CIT_AUTH_SECRET", "too-short")
    assert client.get("/api/auth/status").json()["configured"] is False
    assert client.post("/api/auth/login", json={
        "username": "admin", "password": "test-password"
    }).status_code == 503


def test_login_rejects_foreign_origin(tmp_path, monkeypatch):
    client = _client(tmp_path, monkeypatch)
    response = client.post(
        "/api/auth/login",
        json={"username": "admin", "password": "test-password"},
        headers={"Origin": "https://attacker.example"},
    )
    assert response.status_code == 403

def test_proxy_origin_and_cookie_security_follow_forwarded_scheme(tmp_path, monkeypatch):
    client = _client(tmp_path, monkeypatch)
    monkeypatch.delenv("CIT_COOKIE_SECURE")
    response = client.post(
        "/api/auth/login",
        json={"username": "admin", "password": "test-password"},
        headers={
            "Host": "cit-voice-backend:8001",
            "X-Forwarded-Host": "studio.example.com",
            "X-Forwarded-Proto": "https",
            "Origin": "https://studio.example.com",
        },
    )
    assert response.status_code == 200
    assert "secure" in response.headers["set-cookie"].lower()


def test_http_proxy_cookie_is_not_marked_secure_by_default(tmp_path, monkeypatch):
    client = _client(tmp_path, monkeypatch)
    monkeypatch.delenv("CIT_COOKIE_SECURE")
    response = client.post(
        "/api/auth/login",
        json={"username": "admin", "password": "test-password"},
        headers={
            "X-Forwarded-Proto": "http",
            "Origin": "http://studio.example.com",
            "Host": "studio.example.com",
        },
    )
    assert response.status_code == 200
    assert "secure" not in response.headers["set-cookie"].lower()

