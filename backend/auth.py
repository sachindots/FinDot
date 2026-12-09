import os
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any

import bcrypt
import jwt
from fastapi import Header, HTTPException

from db import db_session

ALGORITHM = "HS256"
TOKEN_TTL_DAYS = 7


def _get_jwt_secret() -> str:
    env_secret = os.environ.get("SSFA_JWT_SECRET")
    if env_secret:
        return env_secret
    with db_session() as conn:
        row = conn.execute("SELECT value FROM app_meta WHERE key = 'jwt_secret'").fetchone()
        if row and row["value"]:
            return row["value"]
        generated = secrets.token_hex(32)
        conn.execute(
            "INSERT OR REPLACE INTO app_meta (key, value) VALUES ('jwt_secret', ?)",
            (generated,),
        )
        return generated


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))
    except Exception:
        return False


def create_access_token(user: dict[str, Any]) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user["id"]),
        "email": user["email"],
        "exp": now + timedelta(days=TOKEN_TTL_DAYS),
        "iat": now,
    }
    return jwt.encode(payload, _get_jwt_secret(), algorithm=ALGORITHM)


def _decode_token(token: str) -> dict[str, Any]:
    try:
        payload = jwt.decode(token, _get_jwt_secret(), algorithms=[ALGORITHM])
        user_id = int(payload["sub"])
    except Exception as exc:
        raise HTTPException(status_code=401, detail="Invalid or expired session token") from exc

    user = get_user_by_id(user_id)
    if not user:
        raise HTTPException(status_code=401, detail="User account no longer exists")
    return user


def get_user_by_id(user_id: int) -> dict[str, Any] | None:
    with db_session() as conn:
        row = conn.execute(
            """
            SELECT id, email, name, broker_name, experience_level, is_demo, created_at
            FROM users WHERE id = ?
            """,
            (user_id,),
        ).fetchone()
    return dict(row) if row else None


def get_user_by_email(email: str) -> dict[str, Any] | None:
    with db_session() as conn:
        row = conn.execute(
            """
            SELECT id, email, name, password_hash, broker_name, experience_level, is_demo, created_at
            FROM users WHERE LOWER(email) = LOWER(?)
            """,
            (email.strip(),),
        ).fetchone()
    return dict(row) if row else None


def get_current_user(authorization: str | None = Header(default=None)) -> dict[str, Any]:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Authentication required")
    token = authorization.split(" ", 1)[1].strip()
    return _decode_token(token)


def get_optional_user(authorization: str | None = Header(default=None)) -> dict[str, Any]:
    if authorization and authorization.lower().startswith("bearer "):
        token = authorization.split(" ", 1)[1].strip()
        return _decode_token(token)
    if os.environ.get("PUBLIC_DEMO_MODE", "").lower() == "true":
        demo = get_user_by_email("demo@ssfa.app")
        if demo:
            return {k: v for k, v in demo.items() if k != "password_hash"}
    user = get_user_by_id(1)
    if user:
        return user
    return {
        "id": 1,
        "email": "local@findot.app",
        "name": "Local Investor",
        "broker_name": "Multi-Broker",
        "experience_level": "beginner",
        "is_demo": 0,
    }
