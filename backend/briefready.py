"""BriefReady — Quote-Verified Project Brief Builder (Python ML Backend + React/Three.js UI).

Run this file directly (or press F5 / Run Python File in VS Code) to start
the local server and launch BriefReady in your default browser.
"""

from __future__ import annotations

import argparse
import importlib
import ipaddress
import json
import mimetypes
import os
import re
import socket
import sqlite3
import sys
import threading
import time
import uuid
import webbrowser
from datetime import datetime, timezone
from http import HTTPStatus
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, unquote, urlparse

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT_DIR = os.path.dirname(BASE_DIR)
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

from analyzer import (
    DOMAIN_PROFILES,
    SIX_PILLARS,
    analyze_client_request,
    analyze_thread_followup,
    analyze_with_gemini,
    calculate_clarity_score,
    normalize_domain_profile,
)
from ml_engine import (
    auto_learn_from_analysis,
    get_brain_info,
    learn_and_retrain,
    reset_learned_memory,
)
from security import (
    GUEST_TTL_SECONDS,
    MAX_JSON_BODY_BYTES,
    SESSION_TTL_SECONDS,
    FailedLoginTracker,
    SlidingWindowRateLimiter,
    escape_sql_like,
    has_attack_payload,
    hash_password,
    issue_csrf_token,
    issue_guest_token,
    issue_session_token,
    is_valid_host_header,
    parse_session_expiry,
    redact_secrets,
    restrict_file_permissions,
    sanitize_and_redact_structure,
    sanitize_plain_text,
    token_digest,
    validate_display_name,
    validate_email,
    validate_password,
    validate_project_id,
    verify_csrf_token,
    verify_guest_token,
    verify_password,
    verify_session_token,
)
import presets as _presets_mod

FRONTEND_DIST = os.path.join(ROOT_DIR, "frontend", "dist")
PROJECTS_DB_PATH = os.path.join(BASE_DIR, "projects_store.db")
_DB_LOCK = threading.Lock()
_RATE_LIMITER = SlidingWindowRateLimiter()
_LOGIN_LOCKOUT = FailedLoginTracker(max_failures=5, window_sec=300.0, lockout_sec=60.0)
_ALLOWED_TONES = {"whatsapp", "email", "bullets"}
DEMO_USER_ID = "usr-demo"
DEMO_ACCOUNT_EMAIL = "supernova123@briefify.app"
DEMO_ACCOUNT_PASSWORD = "Obscura"
DEMO_DISPLAY_NAME = "DEMO"
_DEMO_PASSWORD_HASH = hash_password(DEMO_ACCOUNT_PASSWORD)
_DUMMY_PASSWORD_HASH = hash_password("dummy-timing-equalizer-2026")
_SENSITIVE_PROBE_EXTS = (
    ".py", ".pyc", ".db", ".db-wal", ".db-shm", ".sqlite", ".sqlite3",
    ".wal", ".shm", ".json", ".npz", ".env", ".sql", ".bak", ".log",
    ".key", ".pem", ".yml", ".yaml", ".map",
)
_CSP_POLICY = (
    "default-src 'self'; "
    "script-src 'self'; "
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
    "font-src 'self' https://fonts.gstatic.com data:; "
    "img-src 'self' data: blob:; "
    "connect-src 'self'; "
    "frame-ancestors 'none'; "
    "object-src 'none'; "
    "base-uri 'self'; "
    "form-action 'self'"
)


def _connect_db() -> sqlite3.Connection:
    conn = sqlite3.connect(PROJECTS_DB_PATH, timeout=5.0)
    conn.execute("PRAGMA busy_timeout = 3000")
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA secure_delete = ON")
    try:
        conn.execute("PRAGMA journal_mode = WAL")
    except sqlite3.DatabaseError:
        pass
    return conn


def _init_projects_db() -> None:
    with _connect_db() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                email TEXT UNIQUE NOT NULL,
                display_name TEXT NOT NULL,
                password_hash TEXT NOT NULL,
                is_demo INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS projects (
                id TEXT PRIMARY KEY,
                owner_id TEXT NOT NULL DEFAULT 'guest',
                title TEXT NOT NULL,
                client_tone TEXT NOT NULL,
                readiness_score INTEGER NOT NULL,
                raw_text TEXT NOT NULL,
                analyzed_text TEXT NOT NULL,
                brief_json TEXT NOT NULL,
                resolved_history_json TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )
        cols = {row[1] for row in conn.execute("PRAGMA table_info(projects)").fetchall()}
        if "owner_id" not in cols:
            conn.execute("ALTER TABLE projects ADD COLUMN owner_id TEXT NOT NULL DEFAULT 'guest'")
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_projects_owner_updated ON projects(owner_id, updated_at DESC)"
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS revoked_sessions (
                token_hash TEXT PRIMARY KEY,
                expires_at INTEGER NOT NULL
            )
            """
        )
        conn.execute("DELETE FROM revoked_sessions WHERE expires_at < ?", (int(time.time()),))

        now_iso = datetime.now(timezone.utc).isoformat(timespec="seconds")
        existing_demo = conn.execute(
            "SELECT email, display_name FROM users WHERE id = ?",
            (DEMO_USER_ID,),
        ).fetchone()
        was_new_demo = existing_demo is None
        if was_new_demo:
            conn.execute(
                """
                INSERT INTO users (id, email, display_name, password_hash, is_demo, created_at)
                VALUES (?, ?, ?, ?, 1, ?)
                """,
                (
                    DEMO_USER_ID,
                    DEMO_ACCOUNT_EMAIL,
                    DEMO_DISPLAY_NAME,
                    _DEMO_PASSWORD_HASH,
                    now_iso,
                ),
            )
        elif existing_demo[0] != DEMO_ACCOUNT_EMAIL or existing_demo[1] != DEMO_DISPLAY_NAME:
            conn.execute(
                """
                UPDATE users
                SET email = ?, display_name = ?, password_hash = ?, is_demo = 1
                WHERE id = ?
                """,
                (DEMO_ACCOUNT_EMAIL, DEMO_DISPLAY_NAME, _DEMO_PASSWORD_HASH, DEMO_USER_ID),
            )
        if was_new_demo:
            demo_seeds = [
                (
                    "proj-demo-saas",
                    "SaaS Client Portal (Demo)",
                    "web-saas",
                    "Build a 6-view SaaS analytics portal with multi-tenant RBAC, OAuth, REST API, pricing tiers, free trial, and CI/CD staging. Brand assets will be provided by client. Budget $12,000, launch Aug 15, 2026.",
                ),
                (
                    "proj-demo-mobile",
                    "Mobile Fitness App (Demo)",
                    "mobile-app",
                    "Build a 6-screen Flutter iOS and Android fitness app distributed via TestFlight and App Store with push notifications and offline sync. Budget is $10,500 USD and launch is October 10, 2026.",
                ),
            ]
            for seed_id, seed_title, seed_profile, seed_text in demo_seeds:
                analyzed = analyze_client_request(seed_text, use_ml=False, domain_profile=seed_profile)
                clarity = calculate_clarity_score(
                    len(analyzed["confirmedRequirements"]),
                    len(analyzed["unclearWording"]),
                    len(analyzed["missingDecisions"]),
                )["score"]
                conn.execute(
                    """
                    INSERT OR IGNORE INTO projects (
                        id, owner_id, title, client_tone, readiness_score, raw_text, analyzed_text,
                        brief_json, resolved_history_json, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        seed_id,
                        DEMO_USER_ID,
                        seed_title,
                        analyzed.get("detectedTone", "whatsapp"),
                        int(clarity),
                        seed_text,
                        seed_text,
                        json.dumps(
                            {
                                "confirmedRequirements": analyzed["confirmedRequirements"],
                                "unclearWording": analyzed["unclearWording"],
                                "missingDecisions": analyzed["missingDecisions"],
                                "deliverables": analyzed["deliverables"],
                                "clientQuestions": analyzed["clientQuestions"],
                                "contradictions": [],
                                "scopeCreep": [],
                                "domainProfile": seed_profile,
                                "engine": "hybrid-ml",
                            }
                        ),
                        "[]",
                        now_iso,
                    ),
                )
        conn.commit()
    for suffix in ("", "-wal", "-shm"):
        restrict_file_permissions(PROJECTS_DB_PATH + suffix)


def get_user_by_id(user_id: str) -> dict | None:
    if not user_id:
        return None
    with _DB_LOCK:
        _init_projects_db()
        with _connect_db() as conn:
            conn.row_factory = sqlite3.Row
            row = conn.execute(
                "SELECT id, email, display_name, is_demo, created_at FROM users WHERE id = ?",
                (user_id,),
            ).fetchone()
    if row is None:
        return None
    return {
        "id": row["id"],
        "email": row["email"],
        "displayName": row["display_name"],
        "isDemo": bool(row["is_demo"]),
        "createdAt": row["created_at"],
    }


def revoke_session_token(token: str | None) -> None:
    if not token or not isinstance(token, str):
        return
    exp = parse_session_expiry(token) or (int(time.time()) + SESSION_TTL_SECONDS)
    digest = token_digest(token)
    with _DB_LOCK:
        _init_projects_db()
        with _connect_db() as conn:
            conn.execute(
                "INSERT OR REPLACE INTO revoked_sessions (token_hash, expires_at) VALUES (?, ?)",
                (digest, exp),
            )
            conn.commit()


def is_session_revoked(token: str | None) -> bool:
    if not token or not isinstance(token, str):
        return False
    digest = token_digest(token)
    with _DB_LOCK:
        _init_projects_db()
        with _connect_db() as conn:
            row = conn.execute(
                "SELECT 1 FROM revoked_sessions WHERE token_hash = ? AND expires_at >= ?",
                (digest, int(time.time())),
            ).fetchone()
    return row is not None


def register_user(email: str, display_name: str, password: str) -> dict:
    clean_email = validate_email(email)
    clean_name = validate_display_name(display_name)
    clean_pwd = validate_password(password, email=clean_email, display_name=clean_name)
    user_id = f"usr-{uuid.uuid4().hex[:12]}"
    pwd_hash = hash_password(clean_pwd)
    now_iso = datetime.now(timezone.utc).isoformat(timespec="seconds")
    with _DB_LOCK:
        _init_projects_db()
        with _connect_db() as conn:
            try:
                conn.execute(
                    """
                    INSERT INTO users (id, email, display_name, password_hash, is_demo, created_at)
                    VALUES (?, ?, ?, ?, 0, ?)
                    """,
                    (user_id, clean_email, clean_name, pwd_hash, now_iso),
                )
                conn.commit()
            except sqlite3.IntegrityError as exc:
                raise ValueError("An account with this email already exists.") from exc
    return {
        "id": user_id,
        "email": clean_email,
        "displayName": clean_name,
        "isDemo": False,
        "createdAt": now_iso,
    }


def authenticate_user(email: str, password: str) -> dict | None:
    clean_email = sanitize_plain_text(email, max_len=190).lower()
    raw_pwd = str(password or "")
    if not clean_email or not raw_pwd:
        return None
    with _DB_LOCK:
        _init_projects_db()
        with _connect_db() as conn:
            conn.row_factory = sqlite3.Row
            row = conn.execute(
                "SELECT id, email, display_name, password_hash, is_demo, created_at FROM users WHERE email = ?",
                (clean_email,),
            ).fetchone()
    if row is None:
        # Equalize response timing to prevent email-enumeration side-channel
        verify_password(raw_pwd, _DUMMY_PASSWORD_HASH)
        return None
    if not verify_password(raw_pwd, row["password_hash"]):
        return None
    return {
        "id": row["id"],
        "email": row["email"],
        "displayName": row["display_name"],
        "isDemo": bool(row["is_demo"]),
        "createdAt": row["created_at"],
    }


def _derive_project_title(raw_text: str, explicit_title: str = "") -> str:
    cleaned_explicit = (explicit_title or "").strip()
    if cleaned_explicit:
        return cleaned_explicit[:64]
    for line in (raw_text or "").splitlines():
        candidate = re.sub(r"^(?:Project|Hi|Hey|Hello)[:!\s,-]*", "", line.strip(), flags=re.IGNORECASE).strip()
        if len(candidate) >= 4:
            return (candidate[:52].rstrip(" .,;:-") + "...") if len(candidate) > 52 else candidate
    return "Untitled Project Brief"


def list_projects(search_query: str = "", owner_id: str = "guest") -> list[dict]:
    cleaned_q = sanitize_plain_text(search_query, max_len=120)
    if cleaned_q and has_attack_payload(cleaned_q):
        raise ValueError("Invalid search query.")
    with _DB_LOCK:
        _init_projects_db()
        with _connect_db() as conn:
            conn.row_factory = sqlite3.Row
            if cleaned_q:
                escaped = escape_sql_like(cleaned_q, max_len=120)
                pattern = f"%{escaped}%"
                rows = conn.execute(
                    """
                    SELECT id, title, client_tone, readiness_score, updated_at
                    FROM projects
                    WHERE owner_id = ?
                      AND (
                        lower(title) LIKE lower(?) ESCAPE '\\'
                        OR lower(client_tone) LIKE lower(?) ESCAPE '\\'
                        OR lower(raw_text) LIKE lower(?) ESCAPE '\\'
                      )
                    ORDER BY updated_at DESC
                    """,
                    (owner_id, pattern, pattern, pattern),
                ).fetchall()
            else:
                rows = conn.execute(
                    """
                    SELECT id, title, client_tone, readiness_score, updated_at
                    FROM projects
                    WHERE owner_id = ?
                    ORDER BY updated_at DESC
                    """,
                    (owner_id,),
                ).fetchall()
    return [
        {
            "id": r["id"],
            "title": r["title"],
            "client_tone": r["client_tone"],
            "readiness_score": int(r["readiness_score"]),
            "updated_at": r["updated_at"],
        }
        for r in rows
    ]


def get_project(project_id: str, owner_id: str = "guest") -> dict | None:
    valid_id = validate_project_id(project_id)
    if not valid_id:
        raise ValueError("Project ID required.")
    with _DB_LOCK:
        _init_projects_db()
        with _connect_db() as conn:
            conn.row_factory = sqlite3.Row
            row = conn.execute(
                """
                SELECT id, title, client_tone, readiness_score, raw_text, analyzed_text,
                       brief_json, resolved_history_json, updated_at
                FROM projects
                WHERE id = ? AND owner_id = ?
                """,
                (valid_id, owner_id),
            ).fetchone()
    if row is None:
        return None
    brief_data = json.loads(row["brief_json"])
    resolved_history = json.loads(row["resolved_history_json"])
    return {
        "id": row["id"],
        "title": row["title"],
        "client_tone": row["client_tone"],
        "readiness_score": int(row["readiness_score"]),
        "raw_text": row["raw_text"],
        "analyzed_text": row["analyzed_text"],
        "confirmedRequirements": brief_data.get("confirmedRequirements", []),
        "unclearWording": brief_data.get("unclearWording", []),
        "missingDecisions": brief_data.get("missingDecisions", []),
        "deliverables": brief_data.get("deliverables", []),
        "clientQuestions": brief_data.get("clientQuestions", []),
        "contradictions": brief_data.get("contradictions", []),
        "scopeCreep": brief_data.get("scopeCreep", []),
        "domainProfile": brief_data.get("domainProfile", "general"),
        "engine": brief_data.get("engine", "hybrid-ml"),
        "resolvedHistory": resolved_history,
        "updated_at": row["updated_at"],
    }


def upsert_project(payload: dict, owner_id: str = "guest") -> dict:
    raw_text = redact_secrets(
        sanitize_plain_text(
            payload.get("raw_text") if payload.get("raw_text") is not None else (payload.get("rawText") or ""),
            max_len=50000,
        )
    )
    analyzed_text = redact_secrets(
        sanitize_plain_text(
            payload.get("analyzed_text")
            if payload.get("analyzed_text") is not None
            else (payload.get("analyzedText") or ""),
            max_len=50000,
        )
    )
    explicit_title = sanitize_plain_text(payload.get("title") or "", max_len=120)
    if explicit_title and has_attack_payload(explicit_title):
        raise ValueError("Rejected unsafe characters in project title.")
    title = _derive_project_title(raw_text or analyzed_text, explicit_title)

    confirmed = payload.get("confirmedRequirements")
    if confirmed is None:
        confirmed = payload.get("confirmed_requirements") or []
    unclear = payload.get("unclearWording")
    if unclear is None:
        unclear = payload.get("unclear_wording") or []
    missing = payload.get("missingDecisions")
    if missing is None:
        missing = payload.get("missing_decisions") or []
    deliverables = payload.get("deliverables") or []
    questions = payload.get("clientQuestions")
    if questions is None:
        questions = payload.get("client_questions") or []
    contradictions = payload.get("contradictions") or []
    scope_creep = payload.get("scopeCreep")
    if scope_creep is None:
        scope_creep = payload.get("scope_creep") or []
    resolved_history = payload.get("resolvedHistory")
    if resolved_history is None:
        resolved_history = payload.get("resolved_history") or []

    for seq in (
        confirmed,
        unclear,
        missing,
        deliverables,
        questions,
        contradictions,
        scope_creep,
        resolved_history,
    ):
        if not isinstance(seq, list):
            raise ValueError("Invalid brief payload structure.")

    confirmed = sanitize_and_redact_structure(confirmed, max_items=200, max_str_len=2000)
    unclear = sanitize_and_redact_structure(unclear, max_items=200, max_str_len=2000)
    missing = sanitize_and_redact_structure(missing, max_items=100, max_str_len=2000)
    deliverables = sanitize_and_redact_structure(deliverables, max_items=200, max_str_len=2000)
    questions = sanitize_and_redact_structure(questions, max_items=200, max_str_len=2000)
    contradictions = sanitize_and_redact_structure(contradictions, max_items=100, max_str_len=2000)
    scope_creep = sanitize_and_redact_structure(scope_creep, max_items=100, max_str_len=2000)
    resolved_history = sanitize_and_redact_structure(resolved_history, max_items=200, max_str_len=2000)

    raw_tone = str(payload.get("client_tone") or payload.get("detectedTone") or "whatsapp").strip().lower()
    client_tone = raw_tone if raw_tone in _ALLOWED_TONES else "whatsapp"
    # Always recompute readiness server-side to ignore Burp Suite score tampering
    readiness = calculate_clarity_score(len(confirmed), len(unclear), len(missing))["score"]

    validated_id = validate_project_id(payload.get("id"))
    project_id = validated_id or f"proj-{uuid.uuid4().hex[:10]}"
    updated_at = datetime.now(timezone.utc).isoformat(timespec="seconds")

    brief_blob = {
        "confirmedRequirements": confirmed[:200],
        "unclearWording": unclear[:200],
        "missingDecisions": missing[:100],
        "deliverables": deliverables[:200],
        "clientQuestions": questions[:200],
        "contradictions": contradictions[:100],
        "scopeCreep": scope_creep[:100],
        "domainProfile": normalize_domain_profile(
            payload.get("domainProfile") or payload.get("domain_profile")
        ),
        "engine": "gemini-2.5-flash" if payload.get("engine") == "gemini-2.5-flash" else "hybrid-ml",
    }

    with _DB_LOCK:
        _init_projects_db()
        with _connect_db() as conn:
            if validated_id:
                existing_owner = conn.execute(
                    "SELECT owner_id FROM projects WHERE id = ?",
                    (validated_id,),
                ).fetchone()
                if existing_owner is not None and existing_owner[0] != owner_id:
                    raise PermissionError("Access denied to project brief.")
            conn.execute(
                """
                INSERT INTO projects (
                    id, owner_id, title, client_tone, readiness_score, raw_text, analyzed_text,
                    brief_json, resolved_history_json, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    title = excluded.title,
                    client_tone = excluded.client_tone,
                    readiness_score = excluded.readiness_score,
                    raw_text = excluded.raw_text,
                    analyzed_text = excluded.analyzed_text,
                    brief_json = excluded.brief_json,
                    resolved_history_json = excluded.resolved_history_json,
                    updated_at = excluded.updated_at
                WHERE projects.owner_id = excluded.owner_id
                """,
                (
                    project_id,
                    owner_id,
                    title,
                    client_tone,
                    int(readiness),
                    raw_text,
                    analyzed_text,
                    json.dumps(brief_blob),
                    json.dumps(resolved_history),
                    updated_at,
                ),
            )
            conn.commit()
    for suffix in ("", "-wal", "-shm"):
        restrict_file_permissions(PROJECTS_DB_PATH + suffix)

    return get_project(project_id, owner_id=owner_id)


def delete_project(project_id: str, owner_id: str = "guest") -> bool:
    valid_id = validate_project_id(project_id)
    if not valid_id:
        raise ValueError("Project ID required.")
    with _DB_LOCK:
        _init_projects_db()
        with _connect_db() as conn:
            cur = conn.execute(
                "DELETE FROM projects WHERE id = ? AND owner_id = ?",
                (valid_id, owner_id),
            )
            conn.commit()
            return cur.rowcount > 0


class BriefReadyHandler(BaseHTTPRequestHandler):
    server_version = "Briefify"
    sys_version = ""

    def _is_trusted_proxy_peer(self) -> bool:
        peer = self.client_address[0] if self.client_address else ""
        try:
            addr = ipaddress.ip_address(peer)
            return bool(addr.is_loopback or addr.is_private)
        except ValueError:
            return False

    def _client_ip(self) -> str:
        peer = (self.client_address[0] if self.client_address else "local")[:64]
        if self._is_trusted_proxy_peer():
            raw_fwd = self.headers.get("X-Forwarded-For") or ""
            parts = [p.strip() for p in raw_fwd.split(",") if p.strip()]
            if parts:
                # Reverse proxy appends true client address to the right
                return parts[-1][:64]
        return peer

    def _is_https_request(self) -> bool:
        return (self.headers.get("X-Forwarded-Proto") or "").strip().lower() == "https"

    def _cookie_flags(self, max_age: int | None = None) -> str:
        flags = "Path=/; HttpOnly; SameSite=Strict"
        if self._is_https_request():
            flags += "; Secure"
        if max_age is not None:
            flags += f"; Max-Age={int(max_age)}"
        return flags

    def _read_cookie(self, name: str) -> str:
        raw_cookie = self.headers.get("Cookie") or ""
        if not raw_cookie:
            return ""
        cookie = SimpleCookie()
        try:
            cookie.load(raw_cookie)
            return cookie[name].value if name in cookie else ""
        except Exception:
            return ""

    def _current_user(self) -> dict | None:
        tok = self._read_cookie("briefify_session")
        user_id = verify_session_token(tok)
        if not user_id or is_session_revoked(tok):
            return None
        return get_user_by_id(user_id)

    def _active_owner_with_guest_cookie(self, create_if_missing: bool = False) -> tuple[str, str | None]:
        user = self._current_user()
        if user:
            return user["id"], None
        guest_tok = self._read_cookie("briefify_guest")
        guest_id = verify_guest_token(guest_tok)
        if guest_id:
            return guest_id, None
        if create_if_missing:
            new_id, new_tok = issue_guest_token()
            return new_id, new_tok
        return "guest-unissued-readonly", None

    def _send_security_headers(
        self,
        csrf_token: str | None = None,
        include_csp: bool = False,
        session_cookie: str | None = None,
        guest_cookie: str | None = None,
    ) -> None:
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Permissions-Policy", "camera=(), geolocation=(), payment=(), usb=()")
        self.send_header("Cross-Origin-Opener-Policy", "same-origin")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("X-Permitted-Cross-Domain-Policies", "none")
        self.send_header("X-Robots-Tag", "noindex, nofollow, noarchive")
        if self._is_https_request():
            self.send_header("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
        if include_csp:
            self.send_header("Content-Security-Policy", _CSP_POLICY)
        if csrf_token:
            self.send_header("X-Briefify-CSRF", csrf_token)
            self.send_header("Set-Cookie", f"briefify_csrf={csrf_token}; {self._cookie_flags()}")
        if guest_cookie:
            self.send_header(
                "Set-Cookie",
                f"briefify_guest={guest_cookie}; {self._cookie_flags(max_age=GUEST_TTL_SECONDS)}",
            )
        if session_cookie is not None:
            if session_cookie == "":
                self.send_header("Set-Cookie", f"briefify_session=; {self._cookie_flags(max_age=0)}")
            else:
                self.send_header(
                    "Set-Cookie",
                    f"briefify_session={session_cookie}; {self._cookie_flags(max_age=SESSION_TTL_SECONDS)}",
                )

    def _send_json(
        self,
        payload: dict,
        status: HTTPStatus = HTTPStatus.OK,
        csrf_token: str | None = None,
        session_cookie: str | None = None,
        guest_cookie: str | None = None,
    ) -> None:
        raw = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self._send_security_headers(
            csrf_token=csrf_token,
            include_csp=False,
            session_cookie=session_cookie,
            guest_cookie=guest_cookie,
        )
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def send_error(self, code: int, message: str | None = None, explain: str | None = None) -> None:
        try:
            self._send_json({"error": "Request could not be processed."}, HTTPStatus(code))
        except Exception:
            try:
                self._send_json({"error": "Request could not be processed."}, HTTPStatus.BAD_REQUEST)
            except Exception:
                pass

    def _check_rate_limit(self, sensitive: bool = False, auth_endpoint: bool = False) -> bool:
        limit = 10 if auth_endpoint else (25 if sensitive else 120)
        scope = "auth" if auth_endpoint else ("sens" if sensitive else "api")
        bucket_key = f"{self._client_ip()}:{scope}"
        allowed, _ = _RATE_LIMITER.allow(bucket_key, limit=limit, window_sec=60.0)
        if not allowed:
            self._send_json(
                {"error": "Rate limit exceeded. Please retry shortly."},
                HTTPStatus.TOO_MANY_REQUESTS,
            )
            return False
        return True

    def _verify_origin_and_csrf(self) -> bool:
        raw_host = self.headers.get("Host")
        if raw_host is not None and not is_valid_host_header(raw_host):
            self._send_json({"error": "Invalid Host header."}, HTTPStatus.FORBIDDEN)
            return False
        host_hdr = (raw_host or "").strip().lower()
        for hdr_name in ("Origin", "Referer"):
            raw_hdr = (self.headers.get(hdr_name) or "").strip()
            if raw_hdr and raw_hdr.lower() != "null":
                parsed_netloc = (urlparse(raw_hdr).netloc or "").lower()
                if host_hdr and parsed_netloc and parsed_netloc != host_hdr:
                    self._send_json({"error": "Cross-origin request denied."}, HTTPStatus.FORBIDDEN)
                    return False

        # Strictly require custom X-Briefify-CSRF header on state-changing requests (never fallback to Cookie)
        token = (self.headers.get("X-Briefify-CSRF") or "").strip()
        if not verify_csrf_token(token):
            self._send_json({"error": "Request integrity verification failed."}, HTTPStatus.FORBIDDEN)
            return False
        return True

    def _serve_static(self, rel_path: str) -> None:
        raw_path = unquote(rel_path)
        if "\x00" in raw_path or ":" in raw_path or ".." in raw_path or "\\" in raw_path:
            self._send_json({"error": "Forbidden"}, HTTPStatus.FORBIDDEN)
            return
        trimmed = raw_path.lstrip("/")
        if any(seg.startswith(".") for seg in trimmed.split("/") if seg):
            self._send_json({"error": "Not Found"}, HTTPStatus.NOT_FOUND)
            return

        dist_real = os.path.realpath(FRONTEND_DIST)
        safe_rel = os.path.normpath(trimmed) if trimmed else "index.html"
        target = os.path.realpath(os.path.join(dist_real, safe_rel))
        if not (target == dist_real or target.startswith(dist_real + os.sep)):
            self._send_json({"error": "Forbidden"}, HTTPStatus.FORBIDDEN)
            return

        if not os.path.isfile(target):
            low = trimmed.lower()
            if low.endswith(_SENSITIVE_PROBE_EXTS) or low.startswith(("api/", "backend/", ".git")):
                self._send_json({"error": "Not Found"}, HTTPStatus.NOT_FOUND)
                return
            target = os.path.join(dist_real, "index.html")

        if not os.path.isfile(target):
            self._send_json(
                {"error": "Frontend assets not found."},
                HTTPStatus.NOT_FOUND,
            )
            return

        ctype, _ = mimetypes.guess_type(target)
        if target.endswith(".js"):
            ctype = "application/javascript; charset=utf-8"
        elif target.endswith(".css"):
            ctype = "text/css; charset=utf-8"
        elif target.endswith(".html"):
            ctype = "text/html; charset=utf-8"
        elif target.endswith(".svg"):
            ctype = "image/svg+xml"
        elif target.endswith(".ico"):
            ctype = "image/x-icon"
        elif not ctype:
            ctype = "application/octet-stream"

        with open(target, "rb") as f:
            raw = f.read()
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", ctype)
        csrf_tok = issue_csrf_token() if target.endswith(".html") else None
        guest_tok = None
        if target.endswith(".html"):
            self.send_header("Cache-Control", "no-store")
            _, guest_tok = self._active_owner_with_guest_cookie(create_if_missing=True)
        self._send_security_headers(
            csrf_token=csrf_tok,
            include_csp=target.endswith(".html"),
            guest_cookie=guest_tok,
        )
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self) -> None:
        try:
            self._handle_get()
        except Exception:
            self._send_json(
                {"error": "Request could not be processed."},
                HTTPStatus.INTERNAL_SERVER_ERROR,
            )

    def _handle_get(self) -> None:
        path = self.path.split("?", 1)[0]
        if path == "/robots.txt":
            body = b"User-agent: *\nDisallow: /api/\nDisallow: /*.db$\nDisallow: /*.json$\nDisallow: /*.npz$\nDisallow: /*.py$\n"
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self._send_security_headers()
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return

        if path.startswith("/api/") and not self._check_rate_limit(sensitive=False):
            return

        if path == "/api/presets":
            try:
                importlib.reload(_presets_mod)
            except Exception:
                pass
            _, guest_cookie = self._active_owner_with_guest_cookie(create_if_missing=True)
            self._send_json(
                {
                    "presets": _presets_mod.SAMPLE_PRESETS,
                    "pillars": SIX_PILLARS,
                    "domainProfiles": DOMAIN_PROFILES,
                    "brain": get_brain_info(),
                },
                csrf_token=issue_csrf_token(),
                guest_cookie=guest_cookie,
            )
            return

        if path == "/api/auth/me":
            user = self._current_user()
            guest_cookie = None
            if not user:
                _, guest_cookie = self._active_owner_with_guest_cookie(create_if_missing=True)
            self._send_json(
                {
                    "user": user,
                    "demoCredentials": {
                        "email": DEMO_ACCOUNT_EMAIL,
                        "password": DEMO_ACCOUNT_PASSWORD,
                    },
                },
                csrf_token=issue_csrf_token(),
                guest_cookie=guest_cookie,
            )
            return

        if path == "/api/projects":
            query_str = self.path.split("?", 1)[1] if "?" in self.path else ""
            params = parse_qs(query_str)
            search_q = params.get("q", [""])[0]
            owner_id, guest_cookie = self._active_owner_with_guest_cookie(create_if_missing=True)
            try:
                projects = list_projects(search_q, owner_id=owner_id)
            except ValueError as err:
                self._send_json({"error": str(err)}, HTTPStatus.BAD_REQUEST, guest_cookie=guest_cookie)
                return
            self._send_json({"projects": projects}, guest_cookie=guest_cookie)
            return

        if path.startswith("/api/projects/"):
            project_id = unquote(path[len("/api/projects/"):]).strip("/")
            owner_id, _ = self._active_owner_with_guest_cookie(create_if_missing=False)
            try:
                proj = get_project(project_id, owner_id=owner_id)
            except ValueError as err:
                self._send_json({"error": str(err)}, HTTPStatus.BAD_REQUEST)
                return
            if proj is None:
                self._send_json({"error": "Project not found"}, HTTPStatus.NOT_FOUND)
                return
            self._send_json({"project": proj})
            return

        if path in ("/", "/index.html"):
            self._serve_static("index.html")
            return

        self._serve_static(path)

    def do_DELETE(self) -> None:
        try:
            self._handle_delete()
        except Exception:
            self._send_json(
                {"error": "Request could not be processed."},
                HTTPStatus.INTERNAL_SERVER_ERROR,
            )

    def _handle_delete(self) -> None:
        if not self._check_rate_limit(sensitive=False):
            return
        if not self._verify_origin_and_csrf():
            return
        path = self.path.split("?", 1)[0]
        if path.startswith("/api/projects/"):
            project_id = unquote(path[len("/api/projects/"):]).strip("/")
            owner_id, _ = self._active_owner_with_guest_cookie(create_if_missing=False)
            try:
                deleted = delete_project(project_id, owner_id=owner_id)
            except ValueError as err:
                self._send_json({"error": str(err)}, HTTPStatus.BAD_REQUEST)
                return
            if not deleted:
                self._send_json({"error": "Project not found"}, HTTPStatus.NOT_FOUND)
                return
            self._send_json({"deleted": True, "id": project_id})
            return

        self._send_json({"error": "Not Found"}, HTTPStatus.NOT_FOUND)

    def do_POST(self) -> None:
        try:
            self._handle_post()
        except Exception:
            self._send_json(
                {"error": "Request could not be processed."},
                HTTPStatus.INTERNAL_SERVER_ERROR,
            )

    def _handle_post(self) -> None:
        path = self.path.split("?", 1)[0]
        is_auth = path in ("/api/auth/login", "/api/auth/register")
        is_sensitive = path in ("/api/learn", "/api/brain/reset", "/api/analyze", "/api/analyze/followup")
        if not self._check_rate_limit(sensitive=is_sensitive, auth_endpoint=is_auth):
            return
        if not self._verify_origin_and_csrf():
            return

        try:
            length = int(self.headers.get("Content-Length", "0") or 0)
        except ValueError:
            self._send_json({"error": "Invalid Content-Length header."}, HTTPStatus.BAD_REQUEST)
            return
        if length < 0 or length > MAX_JSON_BODY_BYTES:
            status = HTTPStatus.REQUEST_ENTITY_TOO_LARGE if length > MAX_JSON_BODY_BYTES else HTTPStatus.BAD_REQUEST
            self._send_json({"error": "Payload size out of bounds."}, status)
            return

        if length > 0:
            ctype = (self.headers.get("Content-Type") or "").split(";", 1)[0].strip().lower()
            if ctype != "application/json":
                self._send_json({"error": "Content-Type application/json required."}, HTTPStatus.UNSUPPORTED_MEDIA_TYPE)
                return

        body = self.rfile.read(length).decode("utf-8", errors="replace")
        try:
            data = json.loads(body) if body else {}
        except json.JSONDecodeError:
            self._send_json({"error": "Invalid JSON body"}, HTTPStatus.BAD_REQUEST)
            return
        if not isinstance(data, dict):
            self._send_json({"error": "JSON object expected."}, HTTPStatus.BAD_REQUEST)
            return

        if path == "/api/auth/register":
            try:
                user = register_user(
                    data.get("email", ""),
                    data.get("displayName", ""),
                    data.get("password", ""),
                )
            except ValueError as err:
                msg = str(err)
                status = HTTPStatus.CONFLICT if "already exists" in msg else HTTPStatus.BAD_REQUEST
                self._send_json({"error": msg}, status)
                return
            revoke_session_token(self._read_cookie("briefify_session"))
            sess_tok = issue_session_token(user["id"])
            self._send_json({"user": user}, session_cookie=sess_tok)
            return

        if path == "/api/auth/login":
            login_email = sanitize_plain_text(data.get("email", ""), max_len=190).lower()
            locked, _ = _LOGIN_LOCKOUT.is_locked(login_email)
            if locked:
                self._send_json(
                    {"error": "Too many failed login attempts. Please wait a minute and retry."},
                    HTTPStatus.TOO_MANY_REQUESTS,
                )
                return
            user = authenticate_user(login_email, data.get("password", ""))
            if not user:
                _LOGIN_LOCKOUT.record_failure(login_email)
                self._send_json({"error": "Invalid email or password."}, HTTPStatus.UNAUTHORIZED)
                return
            _LOGIN_LOCKOUT.clear(login_email)
            revoke_session_token(self._read_cookie("briefify_session"))
            sess_tok = issue_session_token(user["id"])
            self._send_json({"user": user}, session_cookie=sess_tok)
            return

        if path == "/api/auth/logout":
            revoke_session_token(self._read_cookie("briefify_session"))
            self._send_json({"loggedOut": True}, session_cookie="")
            return

        if path == "/api/projects":
            owner_id, guest_cookie = self._active_owner_with_guest_cookie(create_if_missing=True)
            try:
                proj = upsert_project(data, owner_id=owner_id)
            except PermissionError:
                self._send_json({"error": "Project not found"}, HTTPStatus.NOT_FOUND, guest_cookie=guest_cookie)
                return
            except ValueError as err:
                self._send_json({"error": str(err)}, HTTPStatus.BAD_REQUEST, guest_cookie=guest_cookie)
                return
            self._send_json(
                {"project": proj, "projects": list_projects(owner_id=owner_id)},
                guest_cookie=guest_cookie,
            )
            return

        if path == "/api/learn":
            raw_examples = data.get("examples")
            if raw_examples is None and data.get("text") and data.get("label"):
                raw_examples = [data]
            if raw_examples is None:
                raw_examples = []
            if not isinstance(raw_examples, list) or len(raw_examples) > 25:
                self._send_json({"error": "Invalid or oversized training batch."}, HTTPStatus.BAD_REQUEST)
                return
            candidates = []
            for x in raw_examples:
                if not isinstance(x, dict):
                    continue
                cand_text = str(x.get("text", ""))
                if has_attack_payload(cand_text):
                    self._send_json({"error": "Rejected unsafe training content."}, HTTPStatus.BAD_REQUEST)
                    return
                src = str(x.get("source", "user-teach"))
                default_w = 2.0 if src in ("user_correction", "user-teach") else 1.0
                try:
                    w_parsed = float(x.get("weight", default_w) or default_w)
                    weight = min(3.0, max(0.5, w_parsed))
                except (TypeError, ValueError):
                    weight = default_w
                candidates.append((cand_text, str(x.get("label", "")), src, weight))
            brain = learn_and_retrain(candidates)
            self._send_json({"brain": brain})
            return

        if path == "/api/brain/reset":
            brain = reset_learned_memory()
            self._send_json({"brain": brain})
            return

        if path == "/api/analyze/followup":
            existing_brief = data.get("existingBrief") or data.get("existing_brief") or {}
            if not isinstance(existing_brief, dict):
                self._send_json({"error": "existingBrief must be a JSON object."}, HTTPStatus.BAD_REQUEST)
                return
            previous_text = sanitize_plain_text(
                data.get("previousText")
                if data.get("previousText") is not None
                else (data.get("previous_text") or ""),
                max_len=50000,
            )
            followup_text = sanitize_plain_text(
                data.get("followupText")
                if data.get("followupText") is not None
                else (data.get("followup_text") or ""),
                max_len=50000,
            )
            if not followup_text:
                self._send_json({"error": "followupText must not be empty."}, HTTPStatus.BAD_REQUEST)
                return

            use_ml = bool(data.get("useMl", True))
            is_preset = bool(data.get("isPreset", False))
            auto_learn = bool(data.get("autoLearn", True))
            domain_profile = normalize_domain_profile(data.get("domainProfile") or data.get("domain_profile"))

            diff_result = analyze_thread_followup(
                existing_brief,
                previous_text,
                followup_text,
                use_ml=use_ml,
                domain_profile=domain_profile,
            )
            brain = (
                auto_learn_from_analysis(diff_result["followupBrief"])
                if (auto_learn and not is_preset and use_ml)
                else get_brain_info()
            )
            self._send_json(
                {
                    "brief": diff_result["diffedBrief"],
                    "followupBrief": diff_result["followupBrief"],
                    "contradictions": diff_result["contradictions"],
                    "scope_creep": diff_result["scope_creep"],
                    "brain": brain,
                }
            )
            return

        if path != "/api/analyze":
            self._send_json({"error": "Not Found"}, HTTPStatus.NOT_FOUND)
            return

        text = sanitize_plain_text(data.get("text", ""), max_len=50000)
        api_key = sanitize_plain_text(data.get("apiKey") or "", max_len=256)
        use_ml = bool(data.get("useMl", True))
        is_preset = bool(data.get("isPreset", False))
        auto_learn = bool(data.get("autoLearn", True))
        domain_profile = normalize_domain_profile(data.get("domainProfile") or data.get("domain_profile"))

        if api_key:
            try:
                brief = analyze_with_gemini(text, api_key, domain_profile=domain_profile)
                brief["domainProfile"] = domain_profile
                brain = auto_learn_from_analysis(brief) if (auto_learn and not is_preset) else get_brain_info()
                self._send_json({"brief": brief, "brain": brain, "warning": None})
                return
            except Exception:
                fallback = analyze_client_request(text, use_ml=use_ml, domain_profile=domain_profile)
                brain = (
                    auto_learn_from_analysis(fallback)
                    if (auto_learn and not is_preset and use_ml)
                    else get_brain_info()
                )
                self._send_json(
                    {
                        "brief": fallback,
                        "brain": brain,
                        "warning": "External analyzer unavailable — fell back to offline Python analyzer.",
                    }
                )
                return

        brief = analyze_client_request(text, use_ml=use_ml, domain_profile=domain_profile)
        brain = auto_learn_from_analysis(brief) if (auto_learn and not is_preset and use_ml) else get_brain_info()
        self._send_json({"brief": brief, "brain": brain, "warning": None})

    def log_message(self, format: str, *args) -> None:
        pass


def find_available_port(preferred_port: int = 8000, host: str = "127.0.0.1") -> int:
    for port in range(preferred_port, preferred_port + 20):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            try:
                sock.bind((host, port))
                return port
            except OSError:
                continue
    return 0


class ReusableThreadingHTTPServer(ThreadingHTTPServer):
    allow_reuse_address = True


def main() -> None:
    env_port = os.environ.get("PORT", "").strip()
    in_cloud = bool(env_port)
    default_port = int(env_port) if env_port.isdigit() else 8000
    default_host = os.environ.get("HOST") or ("0.0.0.0" if in_cloud else "127.0.0.1")

    parser = argparse.ArgumentParser(description="Run Briefify Python + React/Three.js application.")
    parser.add_argument("--host", type=str, default=default_host, help="Host interface to bind (default: 127.0.0.1 locally, 0.0.0.0 when PORT is set)")
    parser.add_argument("--port", type=int, default=None, help="Port to listen on (defaults to $PORT env var or 8000)")
    parser.add_argument("--no-browser", action="store_true", help="Do not automatically open the browser")
    args = parser.parse_args()

    host = args.host
    if args.port is not None:
        port = find_available_port(args.port, host=host)
    elif env_port.isdigit():
        # Cloud hosts require binding the exact $PORT assigned by the platform
        port = default_port
    else:
        port = find_available_port(8000, host=host)

    server = ReusableThreadingHTTPServer((host, port), BriefReadyHandler)
    actual_port = server.server_address[1]
    url = f"http://{host}:{actual_port}/"

    print(f"BriefReady running at {url}")
    print("Press Ctrl+C (or Stop Debugging in VS Code) to exit.")

    if not args.no_browser and not in_cloud and host != "0.0.0.0":
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down BriefReady server...")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
