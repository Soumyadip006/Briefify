"""BriefReady — Quote-Verified Project Brief Builder (Python ML Backend + React/Three.js UI).

Run this file directly (or press F5 / Run Python File in VS Code) to start
the local server and launch BriefReady in your default browser.
"""

from __future__ import annotations

import argparse
import json
import mimetypes
import os
import socket
import threading
import webbrowser
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote

from analyzer import SIX_PILLARS, analyze_client_request, analyze_with_gemini
from ml_engine import (
    auto_learn_from_analysis,
    get_brain_info,
    learn_and_retrain,
    reset_learned_memory,
)
from presets import SAMPLE_PRESETS

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
FRONTEND_DIST = os.path.join(BASE_DIR, "frontend", "dist")


class BriefReadyHandler(BaseHTTPRequestHandler):
    def _send_json(self, payload: dict, status: HTTPStatus = HTTPStatus.OK) -> None:
        raw = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def _serve_static(self, rel_path: str) -> None:
        safe_rel = os.path.normpath(unquote(rel_path).lstrip("/\\"))
        if safe_rel.startswith(".."):
            self.send_error(HTTPStatus.FORBIDDEN, "Forbidden")
            return
        target = os.path.join(FRONTEND_DIST, safe_rel)
        if not os.path.isfile(target):
            target = os.path.join(FRONTEND_DIST, "index.html")
        if not os.path.isfile(target):
            self.send_error(
                HTTPStatus.NOT_FOUND,
                "React frontend build not found. Run 'npm run build' inside frontend/.",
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
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self) -> None:
        path = self.path.split("?", 1)[0]
        if path == "/api/presets":
            self._send_json(
                {
                    "presets": SAMPLE_PRESETS,
                    "pillars": SIX_PILLARS,
                    "brain": get_brain_info(),
                }
            )
            return

        if path in ("/", "/index.html"):
            self._serve_static("index.html")
            return

        self._serve_static(path)

    def do_POST(self) -> None:
        length = int(self.headers.get("Content-Length", "0") or 0)
        body = self.rfile.read(length).decode("utf-8", errors="replace")
        try:
            data = json.loads(body) if body else {}
        except json.JSONDecodeError:
            self._send_json({"error": "Invalid JSON body"}, HTTPStatus.BAD_REQUEST)
            return

        if self.path == "/api/learn":
            raw_examples = data.get("examples") or []
            candidates = [
                (str(x.get("text", "")), str(x.get("label", "")), str(x.get("source", "user-teach")))
                for x in raw_examples
                if isinstance(x, dict)
            ]
            brain = learn_and_retrain(candidates)
            self._send_json({"brain": brain})
            return

        if self.path == "/api/brain/reset":
            brain = reset_learned_memory()
            self._send_json({"brain": brain})
            return

        if self.path != "/api/analyze":
            self.send_error(HTTPStatus.NOT_FOUND, "Not Found")
            return

        text = data.get("text", "")
        api_key = (data.get("apiKey") or "").strip()
        use_ml = bool(data.get("useMl", True))
        is_preset = bool(data.get("isPreset", False))
        auto_learn = bool(data.get("autoLearn", True))

        if api_key:
            try:
                brief = analyze_with_gemini(text, api_key)
                brain = auto_learn_from_analysis(brief) if (auto_learn and not is_preset) else get_brain_info()
                self._send_json({"brief": brief, "brain": brain, "warning": None})
                return
            except Exception as exc:
                fallback = analyze_client_request(text, use_ml=use_ml)
                brain = (
                    auto_learn_from_analysis(fallback)
                    if (auto_learn and not is_preset and use_ml)
                    else get_brain_info()
                )
                self._send_json(
                    {
                        "brief": fallback,
                        "brain": brain,
                        "warning": f"{exc} — fell back to offline Python analyzer.",
                    }
                )
                return

        brief = analyze_client_request(text, use_ml=use_ml)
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
