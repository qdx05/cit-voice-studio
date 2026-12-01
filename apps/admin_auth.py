"""Single-admin web authentication for remote CIT Voice Studio access."""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import secrets
import threading
import time
from pathlib import Path

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, Field

COOKIE_NAME = "cit_admin_session"
SESSION_TTL = 12 * 60 * 60
_lock = threading.RLock()
_sessions: dict[str, int] = {}
_attempts: dict[str, list[float]] = {}
router = APIRouter()


def _session_file() -> Path:
    return Path(os.getenv("LOCALAPPDATA") or Path.home()) / "CitVoiceStudio" / "admin-sessions.json"


def _configured() -> bool:
    return bool(os.getenv("CIT_ADMIN_USERNAME") and os.getenv("CIT_ADMIN_PASSWORD") and os.getenv("CIT_AUTH_SECRET") and len(os.getenv("CIT_AUTH_SECRET", "")) >= 32)


def _load() -> None:
    global _sessions
    try:
        raw = json.loads(_session_file().read_text(encoding="utf-8"))
        now = int(time.time())
        _sessions = {k: int(v) for k, v in raw.items() if isinstance(k, str) and int(v) > now}
    except (OSError, ValueError, TypeError, AttributeError):
        _sessions = {}


def _save() -> None:
    path = _session_file()
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(_sessions), encoding="utf-8")
    os.replace(tmp, path)


def _token_hash(token: str) -> str:
    key = "\\0".join((os.environ["CIT_AUTH_SECRET"], os.environ["CIT_ADMIN_USERNAME"], os.environ["CIT_ADMIN_PASSWORD"])).encode()
    return hmac.new(key, token.encode(), hashlib.sha256).hexdigest()


def is_authenticated(scope) -> bool:
    if not _configured():
        return False
    headers = {k.decode("latin-1").lower(): v.decode("latin-1") for k, v in scope.get("headers", [])}
    cookies = {}
    for item in headers.get("cookie", "").split(";"):
        if "=" in item:
            k, v = item.strip().split("=", 1)
            cookies[k] = v
    token = cookies.get(COOKIE_NAME, "")
    if not token or len(token) > 128:
        return False
    with _lock:
        if not _sessions:
            _load()
        expiry = _sessions.get(_token_hash(token))
        if not expiry:
            return False
        if expiry <= int(time.time()):
            _sessions.pop(_token_hash(token), None)
            _save()
            return False
        return True


def _check_origin(request: Request) -> None:
    origin = request.headers.get("origin")
    if not origin:
        return
    from urllib.parse import urlsplit
    parts = urlsplit(origin)
    host = request.headers.get("host", "").lower()
    forwarded_host = request.headers.get("x-forwarded-host", "").split(",", 1)[0].strip().lower()
    if (
        not parts.netloc
        or parts.netloc.lower() not in {host, forwarded_host}
        or parts.scheme not in ("http", "https")
    ):
        raise HTTPException(status_code=403, detail="Origin không hợp lệ.")


def _cookie_secure(request: Request) -> bool:
    """Mặc định bật Secure trên HTTPS; cho phép HTTP trong môi trường thử nghiệm."""
    configured = os.getenv("CIT_COOKIE_SECURE")
    if configured is not None:
        return configured.lower() not in ("0", "false", "no")
    forwarded_proto = request.headers.get("x-forwarded-proto", "").split(",", 1)[0].strip().lower()
    return request.url.scheme == "https" or forwarded_proto == "https"


class LoginBody(BaseModel):
    username: str = Field(min_length=1, max_length=128)
    password: str = Field(min_length=1, max_length=1024)


@router.get("/api/auth/status")
def auth_status(request: Request):
    return {"configured": _configured(), "authenticated": is_authenticated(request.scope)}


@router.post("/api/auth/login")
def login(body: LoginBody, request: Request, response: Response):
    if not _configured():
        raise HTTPException(status_code=503, detail="Chưa cấu hình CIT_ADMIN_USERNAME, CIT_ADMIN_PASSWORD và CIT_AUTH_SECRET (tối thiểu 32 ký tự).")
    _check_origin(request)
    client = request.client.host if request.client else "unknown"
    now = time.time()
    with _lock:
        recent = [t for t in _attempts.get(client, []) if now - t < 300]
        if len(recent) >= 8:
            raise HTTPException(status_code=429, detail="Quá nhiều lần đăng nhập sai. Thử lại sau 5 phút.")
        expected_user = os.environ["CIT_ADMIN_USERNAME"]
        expected_pass = os.environ["CIT_ADMIN_PASSWORD"]
        user_ok = hmac.compare_digest(body.username.encode(), expected_user.encode())
        pass_ok = hmac.compare_digest(body.password.encode(), expected_pass.encode())
        if not (user_ok and pass_ok):
            recent.append(now)
            _attempts[client] = recent
            raise HTTPException(status_code=401, detail="Tên đăng nhập hoặc mật khẩu không đúng.")
        _attempts.pop(client, None)
        if not _sessions:
            _load()
        token = secrets.token_urlsafe(48)
        expiry = int(now) + SESSION_TTL
        _sessions[_token_hash(token)] = expiry
        _save()
    response.set_cookie(
        COOKIE_NAME, token, max_age=SESSION_TTL, httponly=True,
        secure=_cookie_secure(request),
        samesite="strict", path="/",
    )
    return {"authenticated": True, "expires_at": expiry}


@router.post("/api/auth/logout")
def logout(request: Request, response: Response):
    _check_origin(request)
    headers = {k.decode("latin-1").lower(): v.decode("latin-1") for k, v in request.scope.get("headers", [])}
    token = ""
    for item in headers.get("cookie", "").split(";"):
        if "=" in item:
            k, v = item.strip().split("=", 1)
            if k == COOKIE_NAME:
                token = v
    if token and _configured():
        with _lock:
            if not _sessions:
                _load()
            _sessions.pop(_token_hash(token), None)
            _save()
    response.delete_cookie(COOKIE_NAME, path="/", httponly=True, secure=_cookie_secure(request), samesite="strict")
    return {"authenticated": False}
