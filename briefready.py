"""BriefReady — Quote-Verified Project Brief Builder (Python ML Backend + React/Three.js UI).

Run this file directly (or press F5 / Run Python File in VS Code) to start
the local server and launch BriefReady in your default browser.
"""

from __future__ import annotations

import argparse
import importlib
import json
import mimetypes
import os
import re
import socket
import sqlite3
import threading
import uuid
import webbrowser
from datetime import datetime, timezone
from http import HTTPStatus
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, unquote, urlparse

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
    MAX_JSON_BODY_BYTES,
    SlidingWindowRateLimiter,
    escape_sql_like,
    has_attack_payload,
    issue_csrf_token,
    redact_secrets,
    sanitize_plain_text,
    validate_project_id,
    verify_csrf_token,
)
import presets as _presets_mod

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
FRONTEND_DIST = os.path.join(BASE_DIR, "frontend", "dist")
PROJECTS_DB_PATH = os.path.join(BASE_DIR, "projects_store.db")
_DB_LOCK = threading.Lock()
_RATE_LIMITER = SlidingWindowRateLimiter()
_ALLOWED_TONES = {"whatsapp", "email", "bullets"}
_SENSITIVE_PROBE_EXTS = (".py", ".db", ".wal", ".shm", ".json", ".npz", ".env", ".sql", ".bak", ".log", ".key", ".pem", ".yml", ".yaml")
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
    return conn


def _init_projects_db() -> None:
    with _connect_db() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS projects (
                id TEXT PRIMARY KEY,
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
        conn.commit()


def _derive_project_title(raw_text: str, explicit_title: str = "") -> str:
    cleaned_explicit = (explicit_title or "").strip()
    if cleaned_explicit:
        return cleaned_explicit[:64]
    for line in (raw_text or "").splitlines():
        candidate = re.sub(r"^(?:Project|Hi|Hey|Hello)[:!\s,-]*", "", line.strip(), flags=re.IGNORECASE).strip()
        if len(candidate) >= 4:
            return (candidate[:52].rstrip(" .,;:-") + "...") if len(candidate) > 52 else candidate
    return "Untitled Project Brief"


def list_projects(search_query: str = "") -> list[dict]:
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
                    WHERE lower(title) LIKE lower(?) ESCAPE '\\'
                       OR lower(client_tone) LIKE lower(?) ESCAPE '\\'
                       OR lower(raw_text) LIKE lower(?) ESCAPE '\\'
                    ORDER BY updated_at DESC
                    """,
                    (pattern, pattern, pattern),
                ).fetchall()
            else:
                rows = conn.execute(
                    """
                    SELECT id, title, client_tone, readiness_score, updated_at
                    FROM projects
                    ORDER BY updated_at DESC
                    """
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


def get_project(project_id: str) -> dict | None:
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
                WHERE id = ?
                """,
                (valid_id,),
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


def upsert_project(payload: dict) -> dict:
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

    for seq in (confirmed, unclear, missing, deliverables, questions, resolved_history):
        if not isinstance(seq, list):
            raise ValueError("Invalid brief payload structure.")
        for entry in seq[:150]:
            if isinstance(entry, dict):
                for val in entry.values():
                    if isinstance(val, str) and has_attack_payload(val):
                        raise ValueError("Rejected unsafe payload content.")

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
            conn.execute(
                """
                INSERT INTO projects (
                    id, title, client_tone, readiness_score, raw_text, analyzed_text,
                    brief_json, resolved_history_json, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    title = excluded.title,
                    client_tone = excluded.client_tone,
                    readiness_score = excluded.readiness_score,
                    raw_text = excluded.raw_text,
                    analyzed_text = excluded.analyzed_text,
                    brief_json = excluded.brief_json,
                    resolved_history_json = excluded.resolved_history_json,
                    updated_at = excluded.updated_at
                """,
                (
                    project_id,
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

    return get_project(project_id)


def delete_project(project_id: str) -> bool:
    valid_id = validate_project_id(project_id)
    if not valid_id:
        raise ValueError("Project ID required.")
    with _DB_LOCK:
        _init_projects_db()
        with _connect_db() as conn:
            cur = conn.execute("DELETE FROM projects WHERE id = ?", (valid_id,))
            conn.commit()
            return cur.rowcount > 0


class BriefReadyHandler(BaseHTTPRequestHandler):
    server_version = "Briefify"
    sys_version = ""

    def _client_ip(self) -> str:
        fwd = (self.headers.get("X-Forwarded-For") or "").split(",")[0].strip()
        return fwd or (self.client_address[0] if self.client_address else "local")

    def _send_security_headers(self, csrf_token: str | None = None, include_csp: bool = False) -> None:
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Permissions-Policy", "camera=(), geolocation=(), payment=(), usb=()")
        self.send_header("Cross-Origin-Opener-Policy", "same-origin")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("X-Robots-Tag", "noindex, nofollow, noarchive")
        if include_csp:
            self.send_header("Content-Security-Policy", _CSP_POLICY)
        if csrf_token:
            self.send_header("X-Briefify-CSRF", csrf_token)
            self.send_header("Set-Cookie", f"briefify_csrf={csrf_token}; Path=/; HttpOnly; SameSite=Strict")

    def _send_json(
        self,
        payload: dict,
        status: HTTPStatus = HTTPStatus.OK,
        csrf_token: str | None = None,
    ) -> None:
        raw = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self._send_security_headers(csrf_token=csrf_token, include_csp=False)
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def _check_rate_limit(self, sensitive: bool = False) -> bool:
        limit = 25 if sensitive else 120
        bucket_key = f"{self._client_ip()}:{'sens' if sensitive else 'api'}"
        allowed, retry_after = _RATE_LIMITER.allow(bucket_key, limit=limit, window_sec=60.0)
        if not allowed:
            self._send_json(
                {"error": "Rate limit exceeded. Please retry shortly."},
                HTTPStatus.TOO_MANY_REQUESTS,
            )
            return False
        return True

    def _verify_origin_and_csrf(self) -> bool:
        host_hdr = (self.headers.get("Host") or "").strip().lower()
        for hdr_name in ("Origin", "Referer"):
            raw_hdr = (self.headers.get(hdr_name) or "").strip()
            if raw_hdr and raw_hdr.lower() != "null":
                parsed_netloc = (urlparse(raw_hdr).netloc or "").lower()
                if host_hdr and parsed_netloc and parsed_netloc != host_hdr:
                    self._send_json({"error": "Cross-origin request denied."}, HTTPStatus.FORBIDDEN)
                    return False

        token = (self.headers.get("X-Briefify-CSRF") or "").strip()
        if not token:
            raw_cookie = self.headers.get("Cookie") or ""
            if raw_cookie:
                cookie = SimpleCookie()
                try:
                    cookie.load(raw_cookie)
                    if "briefify_csrf" in cookie:
                        token = cookie["briefify_csrf"].value
                except Exception:
                    token = ""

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
            if trimmed.lower().endswith(_SENSITIVE_PROBE_EXTS) or trimmed.lower().startswith("api/"):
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
        elif not ctype:
            ctype = "application/octet-stream"

        with open(target, "rb") as f:
            raw = f.read()
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", ctype)
        csrf_tok = issue_csrf_token() if target.endswith(".html") else None
        if target.endswith(".html"):
            self.send_header("Cache-Control", "no-store")
        self._send_security_headers(csrf_token=csrf_tok, include_csp=target.endswith(".html"))
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self) -> None:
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
            self._send_json(
                {
                    "presets": _presets_mod.SAMPLE_PRESETS,
                    "pillars": SIX_PILLARS,
                    "domainProfiles": DOMAIN_PROFILES,
                    "brain": get_brain_info(),
                },
                csrf_token=issue_csrf_token(),
            )
            return

        if path == "/api/projects":
            query_str = self.path.split("?", 1)[1] if "?" in self.path else ""
            params = parse_qs(query_str)
            search_q = params.get("q", [""])[0]
            try:
                projects = list_projects(search_q)
            except ValueError as err:
                self._send_json({"error": str(err)}, HTTPStatus.BAD_REQUEST)
                return
            self._send_json({"projects": projects})
            return

        if path.startswith("/api/projects/"):
            project_id = unquote(path[len("/api/projects/"):]).strip("/")
            try:
                proj = get_project(project_id)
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
        if not self._check_rate_limit(sensitive=False):
            return
        if not self._verify_origin_and_csrf():
            return
        path = self.path.split("?", 1)[0]
        if path.startswith("/api/projects/"):
            project_id = unquote(path[len("/api/projects/"):]).strip("/")
            try:
                deleted = delete_project(project_id)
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
        is_sensitive = self.path in ("/api/learn", "/api/brain/reset")
        if not self._check_rate_limit(sensitive=is_sensitive):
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

        body = self.rfile.read(length).decode("utf-8", errors="replace")
        try:
            data = json.loads(body) if body else {}
        except json.JSONDecodeError:
            self._send_json({"error": "Invalid JSON body"}, HTTPStatus.BAD_REQUEST)
            return
        if not isinstance(data, dict):
            self._send_json({"error": "JSON object expected."}, HTTPStatus.BAD_REQUEST)
            return

        if self.path == "/api/projects":
            try:
                proj = upsert_project(data)
            except ValueError as err:
                self._send_json({"error": str(err)}, HTTPStatus.BAD_REQUEST)
                return
            self._send_json({"project": proj, "projects": list_projects()})
            return

        if self.path == "/api/learn":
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

        if self.path == "/api/brain/reset":
            brain = reset_learned_memory()
            self._send_json({"brain": brain})
            return

        if self.path == "/api/analyze/followup":
            existing_brief = data.get("existingBrief") or data.get("existing_brief") or {}
            previous_text = str(
                data.get("previousText")
                if data.get("previousText") is not None
                else (data.get("previous_text") or "")
            )
            followup_text = str(
                data.get("followupText")
                if data.get("followupText") is not None
                else (data.get("followup_text") or "")
            )
            if not followup_text.strip():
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

        if self.path != "/api/analyze":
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
