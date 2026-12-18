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
import html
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
SESSION_TTL_SECONDS = 24 * 60 * 60
GUEST_TTL_SECONDS = 30 * 24 * 60 * 60

_PROJECT_ID_RE = re.compile(r"^[A-Za-z0-9_-]{4,64}$")
_USER_ID_RE = re.compile(r"^[A-Za-z0-9_-]{3,48}$")
_GUEST_ID_RE = re.compile(r"^guest-[0-9a-f]{16,32}$")
_HOST_HEADER_RE = re.compile(
    r"^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*|\[[0-9a-f:]+\])(?::\d{1,5})?$",
    re.IGNORECASE,
)
_EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,120}\.[A-Za-z]{2,24}$")
_CONTROL_CHARS_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
_BASE64_TOKEN_RE = re.compile(r"(?<![A-Za-z0-9+/=_-])([A-Za-z0-9+/_-]{12,}={0,2})(?![A-Za-z0-9+/=_-])")
_TOKEN_SPLIT_RE = re.compile(r"[\s,;\"'()<>]+")

_COMMON_WEAK_PASSWORDS = frozenset({
    "password", "password1", "password123", "12345678", "123456789", "1234567890",
    "qwertyui", "qwerty123", "admin123", "letmein1", "welcome1", "changeme",
    "iloveyou", "abc12345", "briefify", "00000000", "11111111",
})

_SECRET_PATTERNS = [
    re.compile(r"\bAIza[0-9A-Za-z_-]{20,}\b"),
    re.compile(r"\bsk-(?:ant-|live-|test-|proj-)?[0-9A-Za-z_-]{16,}\b"),
    re.compile(r"\b(?:whsec|rk_live|rk_test)_[0-9A-Za-z]{16,}\b"),
    re.compile(r"\bgh[pousr]_[0-9A-Za-z]{20,}\b"),
    re.compile(r"\bAKIA[0-9A-Z]{16}\b"),
    re.compile(r"\bxox[baprs]-[0-9A-Za-z-]{10,}\b"),
    re.compile(r"\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqp)://[^:\s]+:[^@\s]+@[^\s]+", re.IGNORECASE),
    re.compile(r"-----BEGIN\s+[A-Z ]*PRIVATE\s+KEY-----"),
    re.compile(r"\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b"),
    re.compile(r"\bBearer\s+[A-Za-z0-9._-]{16,}\b", re.IGNORECASE),
]

_SQLI_PATTERNS = [
    re.compile(r"\bunion\s+(?:all\s+)?select\b", re.IGNORECASE),
    re.compile(r"(?:'|\"|`)\s*(?:or|and)\s+(?:\d+\s*=\s*\d+|'[^']*'\s*=\s*'[^']*'|true|false)\b", re.IGNORECASE),
    re.compile(r";\s*(?:drop|delete|truncate|alter|insert|update|exec|pragma|attach|select|with)\b", re.IGNORECASE),
    re.compile(r"\b(?:sleep|benchmark|pg_sleep|sqlite_version|sqlite_master|sqlite_schema|randomblob|load_extension)\b\s*\(?", re.IGNORECASE),
    re.compile(r"(?:'|\"|;)\s*--", re.IGNORECASE),
    re.compile(r"/\*!?\d*.*?\*/", re.DOTALL),
]

_XSS_PATTERNS = [
    re.compile(r"<\s*/?\s*(?:script|iframe|embed|object)\b", re.IGNORECASE),
    re.compile(r"<\s*svg\b[^>]*\bon[a-z]+\s*=", re.IGNORECASE),
    re.compile(r"<\s*(?:meta\b[^>]*http-equiv|base\b[^>]*href)\s*=", re.IGNORECASE),
    re.compile(
        r"(?<![A-Za-z0-9_])on(?:abort|after|animation|before|begin|blur|canplay|change|click|close|contextmenu|"
        r"copy|cut|dblclick|drag|drop|duration|ended|error|focus|form|gotpointer|hashchange|input|invalid|key|"
        r"load|message|mouse|offline|online|page|paste|pause|play|pointer|popstate|progress|ratechange|reset|"
        r"resize|scroll|search|seek|select|show|stalled|storage|submit|suspend|time|toggle|touch|transition|"
        r"unload|volume|waiting|wheel)[a-z]*\s*=",
        re.IGNORECASE,
    ),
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
    """Extract multi-pass URL, HTML-entity, and Base64-decoded strings for payload inspection."""
    variants: list[str] = []
    if not text or not isinstance(text, str):
        return variants
    bounded = text[:20000]
    url_decoded = unquote(bounded)
    double_url_decoded = unquote(url_decoded)
    html_decoded = html.unescape(double_url_decoded)

    seed_variants = []
    for v in (url_decoded, double_url_decoded, html_decoded):
        if v != bounded and v not in seed_variants:
            seed_variants.append(v)
    variants.extend(seed_variants)

    seen_tokens: set[str] = set()
    frontier = [bounded] + seed_variants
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


def is_valid_host_header(host: str | None) -> bool:
    """Validate HTTP Host header syntax to reject smuggling or path/control characters."""
    if not host or not isinstance(host, str):
        return True
    cleaned = host.strip()
    if not cleaned or len(cleaned) > 255:
        return False
    return bool(_HOST_HEADER_RE.fullmatch(cleaned))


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


def hash_password(password: str) -> str:
    """Hash password with CSPRNG salt and scrypt KDF (`scrypt$salt_b64$dk_b64`)."""
    salt = secrets.token_bytes(16)
    dk = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=16384, r=8, p=1, dklen=32)
    salt_b64 = base64.urlsafe_b64encode(salt).decode("ascii").rstrip("=")
    dk_b64 = base64.urlsafe_b64encode(dk).decode("ascii").rstrip("=")
    return f"scrypt${salt_b64}${dk_b64}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify plaintext password against stored salted scrypt digest in constant time."""
    if not password or not stored_hash or not isinstance(stored_hash, str):
        return False
    parts = stored_hash.split("$")
    if len(parts) != 3 or parts[0] != "scrypt":
        return False
    try:
        salt_b64 = parts[1] + ("=" * ((4 - len(parts[1]) % 4) % 4))
        dk_b64 = parts[2] + ("=" * ((4 - len(parts[2]) % 4) % 4))
        salt = base64.urlsafe_b64decode(salt_b64.encode("ascii"))
        expected_dk = base64.urlsafe_b64decode(dk_b64.encode("ascii"))
        candidate_dk = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=16384, r=8, p=1, dklen=len(expected_dk))
        return hmac.compare_digest(candidate_dk, expected_dk)
    except Exception:
        return False


def issue_session_token(user_id: str, ttl_sec: int = SESSION_TTL_SECONDS) -> str:
    """Issue HMAC-SHA256 signed session cookie token bound to `user_id` and expiration."""
    exp = int(time.time()) + ttl_sec
    nonce = secrets.token_urlsafe(16)
    payload = f"{user_id}.{exp}.{nonce}".encode("ascii")
    sig = hmac.new(_SERVER_HMAC_KEY, b"sess:" + payload, hashlib.sha256).digest()
    sig_b64 = base64.urlsafe_b64encode(sig).decode("ascii").rstrip("=")
    return f"{user_id}.{exp}.{nonce}.{sig_b64}"


def verify_session_token(token: str | None) -> str | None:
    """Verify HMAC-SHA256 session cookie signature and expiry; return `user_id` or None."""
    if not token or not isinstance(token, str):
        return None
    parts = token.strip().split(".")
    if len(parts) != 4:
        return None
    user_id, exp_str, nonce, sig_b64 = parts
    if not _USER_ID_RE.fullmatch(user_id) or not exp_str.isdigit() or not nonce or len(nonce) > 64:
        return None
    if int(time.time()) > int(exp_str):
        return None
    payload = f"{user_id}.{exp_str}.{nonce}".encode("ascii")
    expected_sig = hmac.new(_SERVER_HMAC_KEY, b"sess:" + payload, hashlib.sha256).digest()
    expected_b64 = base64.urlsafe_b64encode(expected_sig).decode("ascii").rstrip("=")
    if not hmac.compare_digest(sig_b64, expected_b64):
        return None
    return user_id


def parse_session_expiry(token: str | None) -> int | None:
    if not token or not isinstance(token, str):
        return None
    parts = token.strip().split(".")
    if len(parts) == 4 and parts[1].isdigit():
        return int(parts[1])
    return None


def token_digest(token: str) -> str:
    """Return non-reversible SHA-256 hex digest of a session token for revocation storage."""
    return hashlib.sha256(token.encode("utf-8", errors="ignore")).hexdigest()


def issue_guest_token(guest_id: str | None = None, ttl_sec: int = GUEST_TTL_SECONDS) -> tuple[str, str]:
    """Issue a domain-separated HMAC-signed anonymous browser workspace cookie."""
    gid = guest_id if (guest_id and _GUEST_ID_RE.fullmatch(guest_id)) else f"guest-{secrets.token_hex(12)}"
    exp = int(time.time()) + ttl_sec
    payload = f"{gid}.{exp}".encode("ascii")
    sig = hmac.new(_SERVER_HMAC_KEY, b"guest:" + payload, hashlib.sha256).digest()
    sig_b64 = base64.urlsafe_b64encode(sig).decode("ascii").rstrip("=")
    return gid, f"{gid}.{exp}.{sig_b64}"


def verify_guest_token(token: str | None) -> str | None:
    """Verify anonymous guest workspace cookie; return isolated `guest-...` ID or None."""
    if not token or not isinstance(token, str):
        return None
    parts = token.strip().split(".")
    if len(parts) != 3:
        return None
    gid, exp_str, sig_b64 = parts
    if not _GUEST_ID_RE.fullmatch(gid) or not exp_str.isdigit():
        return None
    if int(time.time()) > int(exp_str):
        return None
    payload = f"{gid}.{exp_str}".encode("ascii")
    expected_sig = hmac.new(_SERVER_HMAC_KEY, b"guest:" + payload, hashlib.sha256).digest()
    expected_b64 = base64.urlsafe_b64encode(expected_sig).decode("ascii").rstrip("=")
    if not hmac.compare_digest(sig_b64, expected_b64):
        return None
    return gid


def sanitize_and_redact_structure(
    obj: object,
    max_depth: int = 5,
    max_items: int = 200,
    max_str_len: int = 4000,
):
    """Recursively validate payload strings against attacks and redact embedded secrets."""
    if max_depth <= 0:
        return None
    if isinstance(obj, str):
        cleaned = sanitize_plain_text(obj, max_len=max_str_len)
        if cleaned and has_attack_payload(cleaned):
            raise ValueError("Rejected unsafe payload content.")
        return redact_secrets(cleaned)
    if isinstance(obj, list):
        return [
            sanitize_and_redact_structure(item, max_depth=max_depth - 1, max_items=max_items, max_str_len=max_str_len)
            for item in obj[:max_items]
        ]
    if isinstance(obj, dict):
        cleaned_dict = {}
        for idx, (k, v) in enumerate(obj.items()):
            if idx >= max_items:
                break
            clean_key = sanitize_plain_text(k, max_len=64)
            if not clean_key or has_attack_payload(clean_key, check_base64=False):
                raise ValueError("Rejected unsafe field key.")
            cleaned_dict[clean_key] = sanitize_and_redact_structure(
                v, max_depth=max_depth - 1, max_items=max_items, max_str_len=max_str_len
            )
        return cleaned_dict
    if isinstance(obj, (bool, int, float)) or obj is None:
        return obj
    return sanitize_plain_text(obj, max_len=max_str_len)


def validate_email(raw: object) -> str:
    cleaned = sanitize_plain_text(raw, max_len=190).lower()
    if not _EMAIL_RE.fullmatch(cleaned) or has_attack_payload(cleaned, check_base64=False):
        raise ValueError("Please enter a valid email address.")
    return cleaned


def validate_display_name(raw: object) -> str:
    cleaned = sanitize_plain_text(raw, max_len=40)
    if len(cleaned) < 2 or has_attack_payload(cleaned):
        raise ValueError("Display name must be 2–40 safe characters.")
    return cleaned


def validate_password(raw: object, email: str = "", display_name: str = "") -> str:
    pwd = str(raw if raw is not None else "")
    if len(pwd) < 8 or len(pwd) > 128:
        raise ValueError("Password must be between 8 and 128 characters.")
    if "\x00" in pwd:
        raise ValueError("Invalid characters in password.")
    lowered = pwd.strip().lower()
    if lowered in _COMMON_WEAK_PASSWORDS:
        raise ValueError("Please choose a stronger password (avoid common passwords).")
    if len(set(pwd)) < 4:
        raise ValueError("Password must contain a mix of characters.")
    local_part = email.split("@")[0].strip().lower() if email and "@" in email else ""
    if email and lowered == email.strip().lower():
        raise ValueError("Password must not match your email address.")
    if local_part and len(local_part) >= 4 and lowered == local_part:
        raise ValueError("Password must not match your email username.")
    if display_name and len(display_name.strip()) >= 4 and lowered == display_name.strip().lower():
        raise ValueError("Password must not match your display name.")
    return pwd


def restrict_file_permissions(path: str) -> None:
    """Restrict sensitive local store files to owner read/write on POSIX hosts."""
    if not path or not os.path.exists(path):
        return
    try:
        if os.name != "nt":
            os.chmod(path, 0o600)
    except OSError:
        pass


class SlidingWindowRateLimiter:
    """Thread-safe bounded per-key sliding-window request rate limiter."""

    def __init__(self, max_buckets: int = 10000) -> None:
        self._buckets: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()
        self._max_buckets = max_buckets

    def allow(self, key: str, limit: int, window_sec: float = 60.0) -> tuple[bool, int]:
        now = time.monotonic()
        cutoff = now - window_sec
        with self._lock:
            if key not in self._buckets and len(self._buckets) >= self._max_buckets:
                stale_keys = [k for k, dq in self._buckets.items() if not dq or dq[-1] < cutoff]
                for k in stale_keys:
                    del self._buckets[k]
                if len(self._buckets) >= self._max_buckets:
                    oldest_key = next(iter(self._buckets))
                    del self._buckets[oldest_key]
            dq = self._buckets[key]
            while dq and dq[0] < cutoff:
                dq.popleft()
            if len(dq) >= limit:
                retry = max(1, int(math.ceil(window_sec - (now - dq[0]))))
                return False, retry
            dq.append(now)
            return True, 0


class FailedLoginTracker:
    """Per-account temporary lockout tracker keyed by non-reversible HMAC email digest."""

    def __init__(self, max_failures: int = 5, window_sec: float = 300.0, lockout_sec: float = 60.0) -> None:
        self._failures: dict[str, deque[float]] = defaultdict(deque)
        self._locked_until: dict[str, float] = {}
        self._lock = threading.Lock()
        self._max_failures = max_failures
        self._window_sec = window_sec
        self._lockout_sec = lockout_sec

    def _acct_key(self, email: str) -> str:
        norm = sanitize_plain_text(email, max_len=190).lower().encode("utf-8")
        return hmac.new(_SERVER_HMAC_KEY, b"acct:" + norm, hashlib.sha256).hexdigest()

    def is_locked(self, email: str) -> tuple[bool, int]:
        if not email:
            return False, 0
        key = self._acct_key(email)
        now = time.monotonic()
        with self._lock:
            until = self._locked_until.get(key, 0.0)
            if until > now:
                return True, max(1, int(math.ceil(until - now)))
            self._locked_until.pop(key, None)
            return False, 0

    def record_failure(self, email: str) -> tuple[bool, int]:
        if not email:
            return False, 0
        key = self._acct_key(email)
        now = time.monotonic()
        cutoff = now - self._window_sec
        with self._lock:
            if len(self._failures) > 5000:
                self._failures.clear()
                self._locked_until.clear()
            dq = self._failures[key]
            while dq and dq[0] < cutoff:
                dq.popleft()
            dq.append(now)
            if len(dq) >= self._max_failures:
                until = now + self._lockout_sec
                self._locked_until[key] = until
                dq.clear()
                return True, int(self._lockout_sec)
            return False, 0

    def clear(self, email: str) -> None:
        if not email:
            return
        key = self._acct_key(email)
        with self._lock:
            self._failures.pop(key, None)
            self._locked_until.pop(key, None)
