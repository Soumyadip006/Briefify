"""Top-level launcher for Briefify.

Run `python run.py` from the repository root to start the Python backend
server (`backend/briefready.py`), serve the React + Three.js UI, and open the
app in your default browser.
"""

from __future__ import annotations

import os
import sys

ROOT_DIR = os.path.dirname(os.path.abspath(__file__))
BACKEND_DIR = os.path.join(ROOT_DIR, "backend")
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from briefready import main


if __name__ == "__main__":
    main()
