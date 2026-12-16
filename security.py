"""Silent security, cryptography, entropy & payload inspection utilities for Briefify.

Pure Python standard library implementation defending against:
- SQL injection & LIKE wildcard abuse
- Google site dorking & path/dotfile disclosure
- High-entropy credential/API-key leakage (Shannon entropy + signatures)
- Base64/URL-encoded injection tricks
- Burp Suite HTTP parameter tampering, CSRF, and rate-burst floods
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import math
import os
import re
import secrets
import threading
import time
from collections import Counter, defaultdict, deque
from urllib.parse import unquote

MAX_JSON_BODY_BYTES = 512 * 1024  # 512 KB hard cap for API payloads
CSRF_TTL_SECONDS = 4 * 60 * 60

_PROJECT_ID_RE = re.compile(r"^[A-Za-z0-9_-]{4,64}$")
_CONTROL_CHARS_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
_BASE64_TOKEN_RE = re.compile(r"(?<![A-Za-z0-9+/=_-])([A-Za-z0-9+/_-]{12,}={0,2})(?![A-Za-z0-9+/=_-])")
_TOKEN_SPLIT_RE = re.compile(r"[\s,;\"'()<>]+")

_SECRET_PATTERNS = [
    re.compile(r"\bAIza[0-9A-Za-z_-]{20,}\b"),
    re.compile(r"\bsk-(?:live-|test-|proj-)?[0-9A-Za-z_-]{16,}\b"),
    re.compile(r"\bgh[pousr]_[0-9A-Za-z]{20,}\b"),
    re.compile(r"\bAKIA[0-9A-Z]{16}\b"),
    re.compile(r"\bxox[baprs]-[0-9A-Za-z-]{10,}\b"),
    re.compile(r"-----BEGIN\s+[A-Z ]*PRIVATE\s+KEY-----"),
    re.compile(r"\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b"),
    re.compile(r"\bBearer\s+[A-Za-z0-9._-]{16,}\b", re.IGNORECASE),
]

_SQLI_PATTERNS = [
    re.compile(r"\bunion\s+(?:all\s+)?select\b", re.IGNORECASE),
    re.compile(r"(?:'|\"|`)\s*(?:or|and)\s+(?:\d+\s*=\s*\d+|'[^']*'\s*=\s*'[^']*'|true|false)\b", re.IGNORECASE),
    re.compile(r";\s*(?:drop|delete|truncate|alter|insert|update|exec|pragma|attach)\b", re.IGNORECASE),
    re.compile(r"\b(?:sleep|benchmark|pg_sleep|sqlite_version|sqlite_master)\b\s*\(?", re.IGNORECASE),
    re.compile(r"(?:'|\")\s*--\s*$", re.IGNORECASE),
    re.compile(r"/\*!?\d*.*?\*/", re.DOTALL),
]

_XSS_PATTERNS = [
    re.compile(r"<\s*/?\s*script\b", re.IGNORECASE),
    re.compile(r"<\s*iframe\b", re.IGNORECASE),
    re.compile(r"\bon(?:error|load|click|mouseover|focus|mouseenter)\s*=", re.IGNORECASE),
    re.compile(r"\b(?:javascript|vbscript|data:text/html)\s*:", re.IGNORECASE),
]

_TRAVERSAL_RE = re.compile(r"(?:\.\.[/\\]|\x00)")


def _load_hmac_key() -> bytes:
    env_secret = os.environ.get("BRIEFIFY_HMAC_SECRET", "").strip()
    if env_secret:
        return hashlib.sha256(env_secret.encode("utf-8")).digest()
    return secrets.token_bytes(32)


_SERVER_HMAC_KEY = _load_hmac_key()


def shannon_entropy(text: str) -> float:
    """Compute Shannon entropy in bits per character."""
    if not text:
        return 0.0
    counts = Counter(text)
    length = len(text)
    return -sum((c / length) * math.log2(c / length) for c in counts.values())


def _has_diverse_classes(token: str) -> bool:
    classes = 0
    if any(ch.islower() for ch in token):
        classes += 1
    if any(ch.isupper() for ch in token):
        classes += 1
    if any(ch.isdigit() for ch in token):
        classes += 1
    if any(ch in "+/_-=$@#%^&*" for ch in token):
        classes += 1
    return classes >= 3


def contains_high_entropy_secret(text: str) -> bool:
    """Detect known credential formats or high-entropy random API/token blobs."""
    if not text or not isinstance(text, str):
        return False
    for pat in _SECRET_PATTERNS:
        if pat.search(text):
            return True
    for tok in _TOKEN_SPLIT_RE.split(text):
        cleaned = tok.strip(".,:;!?")
        if len(cleaned) >= 24 and _has_diverse_classes(cleaned) and shannon_entropy(cleaned) >= 4.25:
            return True
    return False


def redact_secrets(text: str) -> str:
    """Replace detected credentials or high-entropy tokens with safe placeholders."""
    if not text or not isinstance(text, str):
        return ""
    masked = text
    for pat in _SECRET_PATTERNS:
        masked = pat.sub("[REDACTED_CREDENTIAL]", masked)
    out_parts = []
    for part in re.split(r"(\s+)", masked):
        stripped = part.strip(".,:;!?\"'")
        if len(stripped) >= 24 and _has_diverse_classes(stripped) and shannon_entropy(stripped) >= 4.25:
            out_parts.append("[REDACTED_TOKEN]")
        else:
            out_parts.append(part)
    return "".join(out_parts)


def _try_b64_decode(candidate: str) -> str | None:
    padded = candidate + ("=" * ((4 - len(candidate) % 4) % 4))
    for decoder in (base64.b64decode, base64.urlsafe_b64decode):
        try:
            raw = decoder(padded.encode("ascii"), validate=True)
            if len(raw) < 4:
                continue
            decoded = raw.decode("utf-8", errors="strict")
            printable = sum(1 for ch in decoded if 32 <= ord(ch) <= 126 or ch in "\r\n\t")
            if printable / max(1, len(decoded)) >= 0.85:
                return decoded
        except Exception:
            continue
    return None


def decode_obfuscated_variants(text: str) -> list[str]:
    """Extract URL-decoded and up-to-2-layer Base64-decoded strings for payload inspection."""
    variants: list[str] = []
    if not text or not isinstance(text, str):
        return variants
    url_decoded = unquote(text)
    if url_decoded != text:
        variants.append(url_decoded)

    seen_tokens: set[str] = set()
    frontier = [text] + ([url_decoded] if url_decoded != text else [])
    for _layer in range(2):
        next_frontier: list[str] = []
        for item in frontier:
            for m in _BASE64_TOKEN_RE.finditer(item):
                tok = m.group(1)
                if tok in seen_tokens or len(tok) > 8192:
                    continue
                seen_tokens.add(tok)
                decoded = _try_b64_decode(tok)
                if decoded:
                    variants.append(decoded)
                    next_frontier.append(decoded)
        frontier = next_frontier
        if not frontier:
            break
    return variants


def has_attack_payload(text: str, check_base64: bool = True) -> bool:
    """Detect SQL injection, XSS, traversal, or Base64-wrapped payloads."""
    if not text or not isinstance(text, str):
        return False
    candidates = [text]
    if check_base64:
        candidates.extend(decode_obfuscated_variants(text))
    for candidate in candidates:
        if _TRAVERSAL_RE.search(candidate):
            return True
        if any(p.search(candidate) for p in _SQLI_PATTERNS):
            return True
        if any(p.search(candidate) for p in _XSS_PATTERNS):
            return True
    return False


def sanitize_plain_text(value: object, max_len: int = 500) -> str:
    """Strip null bytes/control characters and bound string length safely."""
    raw = str(value if value is not None else "")
    cleaned = _CONTROL_CHARS_RE.sub("", raw).strip()
    return cleaned[:max_len]


def validate_project_id(raw_id: object) -> str | None:
    """Allow safe project identifiers (`^[A-Za-z0-9_-]{4,64}$`); reject tampered IDs."""
    if raw_id is None:
        return None
    cleaned = str(raw_id).strip()
    if not cleaned:
        return None
    if not _PROJECT_ID_RE.fullmatch(cleaned) or has_attack_payload(cleaned, check_base64=False):
        raise ValueError("Invalid project identifier format.")
    return cleaned


def escape_sql_like(query: str, max_len: int = 120) -> str:
    """Escape SQLite LIKE wildcards (`\\`, `%`, `_`) and control characters."""
    cleaned = sanitize_plain_text(query, max_len=max_len)
    return cleaned.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def issue_csrf_token(now_sec: int | None = None) -> str:
    """Issue a compact HMAC-SHA256 signed token bound to server CSPRNG key."""
    ts = int(now_sec if now_sec is not None else time.time())
    nonce = secrets.token_urlsafe(12)
    payload = f"{ts}.{nonce}".encode("ascii")
    sig = hmac.new(_SERVER_HMAC_KEY, payload, hashlib.sha256).digest()
    sig_b64 = base64.urlsafe_b64encode(sig).decode("ascii").rstrip("=")
    return f"{ts}.{nonce}.{sig_b64}"


def verify_csrf_token(token: str | None, max_age_sec: int = CSRF_TTL_SECONDS) -> bool:
    """Verify HMAC-SHA256 integrity signature and expiry using constant-time comparison."""
    if not token or not isinstance(token, str):
        return False
    parts = token.strip().split(".")
    if len(parts) != 3:
        return False
    ts_str, nonce, sig_b64 = parts
    if not ts_str.isdigit() or not nonce or len(nonce) > 64:
        return False
    ts = int(ts_str)
    now = int(time.time())
    if ts > now + 60 or (now - ts) > max_age_sec:
        return False
    payload = f"{ts_str}.{nonce}".encode("ascii")
    expected_sig = hmac.new(_SERVER_HMAC_KEY, payload, hashlib.sha256).digest()
    expected_b64 = base64.urlsafe_b64encode(expected_sig).decode("ascii").rstrip("=")
    return hmac.compare_digest(sig_b64, expected_b64)


class SlidingWindowRateLimiter:
    """Thread-safe per-IP sliding-window request rate limiter."""

    def __init__(self) -> None:
        self._buckets: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def allow(self, key: str, limit: int, window_sec: float = 60.0) -> tuple[bool, int]:
        now = time.monotonic()
        cutoff = now - window_sec
        with self._lock:
            dq = self._buckets[key]
            while dq and dq[0] < cutoff:
                dq.popleft()
            if len(dq) >= limit:
                retry = max(1, int(math.ceil(window_sec - (now - dq[0]))))
                return False, retry
            dq.append(now)
            return True, 0
