# Briefify

**Briefify** is an offline-first, quote-verified project scoping and brief-building studio powered by a pure Python + NumPy Hybrid ML backend and an interactive React + Three.js workspace.

It turns unstructured client emails, WhatsApp messages, and discovery notes into verifiable project briefs—grounding every confirmed fact in an exact character-for-character substring from the client's message while flagging subjective wording, scope contradictions, and missing decisions as ready-to-send clarification questions.

---

## Key Features

- **Quote-Verified Hybrid ML Engine (`analyzer.py`, `ml_engine.py`):**
  - Combines deterministic domain rules with a dual-head L2-regularized Multinomial Softmax + Associative Cosine Prototype Memory classifier trained on `1,082` labeled base examples across `8` classes (`91.59%` 5-fold CV accuracy, `91.65%` macro F1).
  - Enforces strict substring verification (`snap_quote_to_input` / `is_quote_verified`) so confirmed scope items always trace back to the client's verbatim text.
- **4 Domain Pillar Profiles (`General Software`, `Web / SaaS App`, `Mobile App (iOS/Android)`, `UI/UX Design`):**
  - Automatically checks domain-specific deliverables and gaps (e.g., RBAC/SSO & billing tiers for SaaS, iOS/Android targets & App Store/TestFlight for Mobile, Figma deliverables, breakpoints & revision rounds for UI/UX).
- **Multi-Message Thread Diffing & Contradiction Detection:**
  - Append follow-up client messages (`POST /api/analyze/followup`) to catch budget shifts, timeline changes, removed features, hosting flips, and net-new scope creep side-by-side with verified quotes.
- **Active-Learning Feedback Loop:**
  - Reclassify extracted quotes, promote resolved gaps, or mark conversational filler (`POST /api/learn`) to retrain weights live (`2.0x` sample weight for user corrections) and store incremental updates locally.
- **Persistent Multi-Brief Workspace & Client Sign-Off Export:**
  - Auto-saves all generated briefs into local SQLite (`projects_store.db`) with live search (`GET /api/projects?q=`), custom naming, ambiguity resolution audit history, 1-click Markdown (`.md`) download, and print-ready PDF sign-off sheets.
- **Interactive 3D Launch & Radial Wheel UI (`React 19`, `Three.js`, `Web Audio API`):**
  - Features a 3D Three.js rocket-to-galaxy launch intro, animated cosmos backdrop, orbital Sample Client Requests drawer, Evidence Highlight View, and radial wheel navigation.
- **Silent Full-Stack Security (`security.py`):**
  - Parameterized SQLite queries with escaped `LIKE` wildcards, CSPRNG HMAC-SHA256 CSRF protection, anti-cross-origin checks, `512 KB` body caps, per-IP sliding-window rate limiting, strict CSP/robots headers, multi-layer Base64 injection inspection, and Shannon-entropy credential leakage prevention.

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Backend Server** | Python 3.10+ (`http.server.ThreadingHTTPServer`, `sqlite3`, `hmac`, `hashlib`, `secrets`) |
| **ML Engine** | Python + NumPy (`BriefMLClassifier` TF-IDF Softmax + Cosine Prototype Memory) |
| **Frontend UI** | React 19, Vite 6, Three.js, Lucide React, CSS Animations, Web Audio Synthesizer |

---

## Prerequisites

- **Python `3.10+`** (tested on `Python 3.11.2`) and `pip`
- **Node.js `18+`** & `npm` *(optional — required only if modifying or rebuilding the React frontend; pre-built static assets are already included in `frontend/dist/`)*

---

## Quick Start (Clone & Run)

### 1. Clone the repository
```bash
git clone https://github.com/Soumyadip006/Briefify.git
cd Briefify
```

### 2. Create a virtual environment (recommended) & install Python dependency

**Windows (PowerShell):**
```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

**macOS / Linux:**
```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

### 3. Start Briefify
```bash
python run.py
```

By default, the server starts at **`http://127.0.0.1:8000/`** (or the next free port in `8000–8019`) and automatically opens in your default browser.

> If you prefer not to auto-launch a browser tab, run:
> ```bash
> python run.py --no-browser
> ```

---

## Demo Account (Hackathon Testing)

Click the circular profile icon in the top-right header bar to open the Profile dialog (its credentials and a **1-Click Demo Login** button are displayed directly inside the website):

- **Demo Email:** `supernova123@briefify.app`
- **Demo Password:** `Obscura`

Each registered user account (and the Demo account) has strictly isolated Saved Briefs backed by salted `scrypt` password hashes and `HttpOnly; SameSite=Strict` HMAC-SHA256 session cookies.

---

## Frontend Development & Rebuilding

Pre-built production assets live in `frontend/dist/`, so `python run.py` works immediately after installing Python dependencies.

If you edit anything inside `frontend/src/`, rebuild the bundle before running `run.py`:

```bash
cd frontend
npm install
npm run build
cd ..
python run.py
```

To run the Vite hot-reload dev server (`http://localhost:5173`, automatically proxying `/api` requests to `http://127.0.0.1:8000`):

```bash
# Terminal 1 (Backend API on port 8000)
python run.py --port 8000 --no-browser

# Terminal 2 (Vite Dev Server)
cd frontend
npm install
npm run dev
```

---

## Retraining the ML Brain (Optional)

Pre-trained model artifacts (`backend/brief_brain.npz` and `backend/brief_brain_meta.json`) ship with the repository. To run 5-fold stratified cross-validation and regenerate the base model weights from `backend/training_data.py`:

```bash
python backend/train_brain.py
```

---

## CLI Options & Environment Variables

| Option / Variable | Default | Description |
| :--- | :--- | :--- |
| `--host` | `127.0.0.1` (`0.0.0.0` if `PORT` is set) | Host interface to bind |
| `--port` | `8000` (or `$PORT`) | Preferred port (searches `port..port+19` when passed via CLI) |
| `--no-browser` | `false` | Disable automatic browser launch on startup |
| `PORT` / `HOST` | unset | Standard cloud hosting port/host binding |
| `BRIEFIFY_HMAC_SECRET` | CSPRNG per-boot key | Optional fixed HMAC signing secret for multi-worker deployments |

---

## Project Structure

```text
Briefify/
├── run.py                  # Top-level launcher (run `python run.py` to start the app)
├── requirements.txt        # Python dependency (numpy)
├── backend/
│   ├── __init__.py             # Backend package marker
│   ├── briefready.py           # HTTP server, REST API routes, SQLite persistence & security headers
│   ├── analyzer.py             # Quote-verified deterministic rules, domain profiles & thread diffing
│   ├── ml_engine.py            # Hybrid TF-IDF Softmax + Cosine Prototype ML classifier & active learning
│   ├── security.py             # HMAC-SHA256 integrity, Shannon entropy leak guard, Base64/SQLi checks & rate limits
│   ├── training_data.py        # 1,082-sample labeled training corpus across 8 brief/ambiguity classes
│   ├── train_brain.py          # 5-fold stratified CV training & artifact exporter
│   ├── presets.py              # Built-in sample client requests across domains
│   ├── brief_brain.npz         # Pre-trained classifier weights
│   └── brief_brain_meta.json   # Vocabulary & CV metrics metadata
└── frontend/                   # React 19 + Three.js + Vite source and built dist/ assets
```

---

## API Endpoints

- `GET /api/presets` — Load sample client requests, domain profiles, ML brain status & session CSRF header
- `POST /api/analyze` — Analyze raw client text with deterministic + ML engine & selected `domainProfile`
- `POST /api/analyze/followup` — Compare a follow-up client message against an active brief (`contradictions`, `scope_creep`)
- `POST /api/learn` — Submit labeled corrections/filler examples to retrain the ML brain
- `POST /api/brain/reset` — Reset incremental learned memory back to the base model
- `GET /api/projects?q=` — List or search saved SQLite briefs
- `GET /api/projects/<id>` — Fetch full saved brief state
- `POST /api/projects` — Create or update a saved brief
- `DELETE /api/projects/<id>` — Delete a saved brief

---

## Troubleshooting

- **Port `8000` already in use:** Passing `--port 8000` or starting normally automatically selects the next available port up to `8019` and prints the exact URL (`BriefReady running at http://127.0.0.1:<port>/`).
- **Missing `numpy`:** Ensure your virtual environment is activated and run `pip install -r requirements.txt` (if `numpy` is unavailable, `ml_engine.py` safely falls back without crashing, while full ML classification uses `numpy`).
- **Blank page or missing frontend assets:** Run `cd frontend && npm install && npm run build`, then restart `python run.py`.
