"""Deterministic rule-based NLP analyzer and optional Gemini 2.5 Flash client for BriefReady."""

import json
import re
import urllib.error
import urllib.parse
import urllib.request

from ml_engine import ml_extract_supplementary_findings

SIX_PILLARS = [
    {
        "id": "pages-scope",
        "name": "Pages / Scope",
        "description": "Specific pages, screens, views, or sections included in the build.",
        "defaultQuestion": "Which exact pages, screens, or sections do you need included in this project?",
    },
    {
        "id": "features-functionality",
        "name": "Features / Functionality",
        "description": "Concrete user flows, forms, integrations, or interactive capabilities.",
        "defaultQuestion": "What specific features or integrations (e.g., forms, bookings, accounts, payments) are required?",
    },
    {
        "id": "content-assets",
        "name": "Content & Assets Owner",
        "description": "Who provides copy, images, logos, brand guidelines, and when they will be ready.",
        "defaultQuestion": "Who is responsible for providing final text copy, photos, logos, and brand assets, and by when?",
    },
    {
        "id": "timeline-deadline",
        "name": "Timeline / Deadline",
        "description": "Target kickoff date, review milestones, or firm launch date.",
        "defaultQuestion": "What is your target launch date or milestone schedule (in calendar dates or weeks)?",
    },
    {
        "id": "budget-pricing",
        "name": "Budget / Pricing",
        "description": "Target budget range, fixed price cap, or payment structure.",
        "defaultQuestion": "What budget range or pricing structure have you allocated for this project?",
    },
    {
        "id": "definition-of-done",
        "name": "Definition of Done",
        "description": "Hosting target, browser/device testing requirements, and launch acceptance criteria.",
        "defaultQuestion": "What are the launch acceptance criteria (hosting target, devices/browsers to test, and sign-off checks)?",
    },
]

_UID_COUNTER = 0


def next_id(prefix: str = "item") -> str:
    global _UID_COUNTER
    _UID_COUNTER += 1
    return f"{prefix}-py-{_UID_COUNTER}"


def is_quote_verified(input_text: str, quote: str) -> bool:
    """Ensure every quote exists character-for-character (case-insensitive) in input_text."""
    if not input_text or not quote or not isinstance(quote, str):
        return False
    trimmed = quote.strip()
    if not trimmed:
        return False
    return trimmed.lower() in input_text.lower()


def snap_quote_to_input(input_text: str, candidate: str) -> str | None:
    """Return the exact-cased substring from input_text matching candidate."""
    if not input_text or not candidate or not isinstance(candidate, str):
        return None
    trimmed = candidate.strip()
    if not trimmed:
        return None
    idx = input_text.lower().find(trimmed.lower())
    if idx == -1:
        return None
    return input_text[idx : idx + len(trimmed)]


def _find_unique_matches(input_text: str, pattern: str, used_spans: list[tuple[int, int]], flags: int = re.IGNORECASE):
    matches = []
    for m in re.finditer(pattern, input_text, flags):
        start, end = m.start(), m.end()
        text = m.group(0)
        overlaps = any(not (end <= s_start or start >= s_end) for s_start, s_end in used_spans)
        if not overlaps and text.strip():
            matches.append((start, end, text))
    return matches


VAGUE_MODIFIERS = [
    {
        "pattern": r"\bsuper\s+simple\b",
        "reason": "Subjective complexity modifier that conflicts with multi-feature systems and hides real engineering effort.",
        "question": 'When you say "super simple," which features are strictly essential for v1 versus nice-to-haves?',
        "category": "Scope",
    },
    {
        "pattern": r"\bmodern\b",
        "reason": "Subjective visual style with no concrete layout, typography, or reference sites specified.",
        "question": 'Could you share 2–3 websites whose visual style represents what you mean by "modern"?',
        "category": "Design",
    },
    {
        "pattern": r"\bclean\b",
        "reason": "Subjective design preference that means different things to different stakeholders.",
        "question": 'What visual references or layout style define a "clean" look for your brand?',
        "category": "Design",
    },
    {
        "pattern": r"\bsleek\b|\bminimalist\b|\bpretty\b|\bstunning\b|\bfresh\s+look\b|\bhigh[- ]end\b|\bcutting[- ]edge\b|\bprofessional\s+look(?:ing)?\b",
        "reason": "Subjective aesthetic modifier without measurable design criteria or reference links.",
        "question": "Can you share reference links or brand guidelines showing the exact look and feel you want?",
        "category": "Design",
    },
    {
        "pattern": r"\bquickly\b|\bfast\b|\basap\b|\bas\s+soon\s+as\s+possible\b|\burgent(?:ly)?\b|\bright\s+away\b|\bsoon\b",
        "reason": "Relative urgency phrase without a concrete calendar date or milestone schedule.",
        "question": "What exact calendar date do you need this live, and are there hard external deadlines?",
        "category": "Timeline",
    },
    {
        "pattern": r"\bbefore\s+(?:our|the|my)\s+[a-z0-9\s-]{2,25}(?:starts?|begins?|launches?|opens?)\b",
        "reason": "Deadline references an internal event without specifying the actual date.",
        "question": "What exact calendar date does that event/promo start so we can set a target launch date?",
        "category": "Timeline",
    },
    {
        "pattern": r"\baffordable\b|\bcheap\b|\bbudget[- ]friendly\b|\breasonable(?:\s+price)?\b|\bfair\s+price\b|\blow\s+cost\b|\bnot\s+too\s+expensive\b",
        "reason": 'Unquantified pricing expectation; "affordable" varies widely by scope.',
        "question": 'What specific budget range in numbers fits what you consider "affordable" for this project?',
        "category": "Budget",
    },
    {
        "pattern": r"\bmobile[- ]friendly\b|\bresponsive\b",
        "reason": "Does not specify target viewports, iOS/Android browser versions, or whether mobile requires different layouts.",
        "question": "Which specific devices and browsers (e.g., iOS Safari, Android Chrome) must be tested, and do mobile users need any distinct workflows?",
        "category": "Technical",
    },
    {
        "pattern": r"\bmaybe\b|\bsort\s+of\b|\bkind\s+of\b|\bsomething\s+like\b|\betc\.?\b|\band\s+more\b|\bstuff\s+like\s+that\b",
        "reason": "Open-ended or tentative wording that leaves scope boundaries undefined.",
        "question": "Could you confirm whether the tentative items are definitely in scope or should be excluded for now?",
        "category": "Scope",
    },
    {
        "pattern": r"\buser[- ]friendly\b|\bintuitive\b|\beasy\s+to\s+use\b",
        "reason": "Subjective usability goal without specific user journeys or accessibility standards.",
        "question": "Which key user tasks should take minimal steps, and do you require specific accessibility standards (e.g., WCAG AA)?",
        "category": "UX",
    },
    {
        "pattern": r"\bsimple\b|\bbasic\b|\blightweight\b",
        "reason": "Ambiguous complexity label that can mask hidden requirements (auth, integrations, admin needs).",
        "question": 'Can you clarify the exact minimum capabilities needed so we agree on what "simple" covers?',
        "category": "Scope",
    },
    {
        "pattern": r"\bseo[- ]friendly\b|\bscalable\b|\bfast\s+loading\b",
        "reason": "Broad technical expectation without concrete targets (e.g., metadata, traffic volume, or speed score).",
        "question": "Do you have concrete technical targets (e.g., specific Lighthouse scores, expected traffic, or SEO metadata requirements)?",
        "category": "Technical",
    },
]

FEATURE_PATTERNS = [
    (r"\buser\s+logins?\b|\bauthentication\b|\buser\s+accounts?\b|\bsign[- ]?in\b|\bsign[- ]?up\b", "User login / authentication", "Implement user login / authentication flow", True),
    (r"\bbooking\s+calendar\b|\bappointment\s+(?:booking|scheduling)\b|\bscheduling\s+calendar\b", "Booking calendar", "Implement booking calendar", True),
    (r"\bStripe\s+payments?\b|\bPayPal\b|\bApple\s+Pay\b|\bpayment\s+(?:gateway|processing|integration)\b|\bonline\s+payments?\b", "Payment integration", "Integrate payment processing", True),
    (r"\bshopping\s+cart\b|\bcheckout\b|\be-?commerce\b", "Shopping cart / checkout", "Implement shopping cart and checkout", True),
    (r"\bblog\b", "Blog", "Set up blog functionality", True),
    (r"\bfilterable\s+project\s+gallery(?:\s+by\s+category\s*\([^)]+\))?\b", "Filterable project gallery", "Build filterable project gallery", False),
    (r"\bcontact\s+(?:inquiry\s+)?form(?:\s+that\s+emails\s+submissions\s+to\s+[\w.+-]+@[\w.-]+\.[A-Za-z]{2,})?", "Contact / inquiry form", "Build contact / inquiry form", False),
    (r"\bnewsletter\s+(?:signup|form|subscription)\b", "Newsletter signup", "Add newsletter signup form", False),
    (r"\bsearch\s+(?:bar|functionality|feature)\b", "Search functionality", "Implement search functionality", False),
    (r"\badmin\s+(?:panel|dashboard)\b|\bdashboard\b|\bCMS\b", "Dashboard / CMS", "Build dashboard / CMS management view", True),
    (r"\b\d+\s+services\b", "Display listed services", "Add services overview section", False),
    (r"\bclinic\s+hours\b|\bopening\s+hours\b|\bbusiness\s+hours\b", "Display business / clinic hours", "Display business / clinic hours", False),
    (r"\b(?:our|the|digital|online|food|drink|restaurant)\s+menu\b", "Menu display", "Add menu section", False),
    (r"\bphoto\s+gallery\b|\bgallery\b", "Gallery", "Build gallery section", False),
]

def _clean_pages_scope_deliverable(quote: str) -> str:
    cleaned = re.sub(r"^pages?\s*/\s*scope:\s*", "", quote, flags=re.IGNORECASE).strip()
    return f"Build {cleaned}"


PAGE_SCOPE_PATTERNS = [
    (r"\b\d+\s+pages?\s+total(?:\s*[—–-]\s*[^.\n]+)?", "Defined page count and list", _clean_pages_scope_deliverable, True),
    (r"\b\d+\s+(?:main\s+|core\s+)?(?:pages?|screens?|views?|routes?|tabs?)\s*:\s*[^.\n]+", "Defined pages / screens", lambda q: f"Build {q}", True),
    (r"\b\d+[- ]page\s+(?:site|website|web\s+app|microsite)\b", "Page structure constraint", lambda q: f"Build {q} layout", True),
    (r"\blanding\s+page\b", "Landing page", lambda q: "Build landing page", True),
    (r"\b(?:home|about(?:\s+us)?|contact|pricing|faq|services|projects\s+gallery)\s+page\b", "Named page", lambda q: f"Build {q}", True),
]

PROJECT_TYPE_PATTERNS = [
    (r"\bPortfolio\s*&\s*Booking\s+Website\s+for\s+[^.\n]+", "Project & client", lambda q: f"Build {q}"),
    (r"\b(?:Shopify|WordPress|Webflow|Wix|Squarespace)\s+(?:site|store|website)\b", "Platform-specific website", lambda q: f"Build {q}"),
    (r"\b(?:mobile\s+app|iOS\s+app|Android\s+app|web\s+app|SaaS\s+platform)\b", "Application type", lambda q: f"Build {q}"),
    (r"\bwebsite\b", "Project type: Website", lambda q: "Build website"),
    (r"\bsite\b", "Project type: Site", lambda q: "Build site"),
]

SUBJECT_PATTERNS = [
    (r"\bfor\s+(?:my|our)\s+[a-z0-9\s'-]{2,40}?(?=[.!?\n]|$|\s+(?:and|with|that|who|also|need|patients|by|before))", "Client / Business context", re.IGNORECASE),
    (r"\bfor\s+[A-Z][A-Za-z0-9 &'().-]{2,45}(?=[.!?\n]|$)", "Client / Business context", 0),
]

CONTENT_OWNER_PATTERNS = [
    r"\b(?:Client(?:\s*\([^)]+\))?|we|our\s+team|I)\s+will\s+(?:provide|supply|send|deliver|share)\s+[^.\n]+(?:photos|images|copy|text|content|logo|brand\s+colors|assets|SVG)[^.\n]*",
    r"\b(?:copy|content|photos|images|assets|logo)\s+(?:will\s+be\s+)?(?:provided|supplied)\s+by\s+[^.\n]+",
]

TIMELINE_PATTERNS = [
    r"\b(?:Kickoff|Start|Staging(?:\s+review)?|Launch|Deadline|Due(?:\s+date)?)\s+(?:is\s+|on\s+|by\s+)?(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2}(?:,\s*\d{4})?(?:[^.\n]*)",
    r"\b(?:by|on|before)\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2}(?:,\s*\d{4})?\b",
    r"\b(?:within|in)\s+\d+\s+(?:days?|weeks?|months?)\b",
    r"\b\d{4}-\d{2}-\d{2}\b",
    r"\b\d{1,2}/\d{1,2}/\d{2,4}\b",
]

BUDGET_PATTERNS = [
    r"\bFixed\s+budget\s+of\s+[$€£]\s?\d[\d,]*(?:\.\d{2})?(?:\s*(?:USD|EUR|GBP|CAD|AUD))?(?:\s*\([^)]+\))?",
    r"\bbudget\s+(?:of|is|around|between)\s+[$€£]\s?\d[\d,]*(?:\.\d{2})?(?:\s*[kK])?(?:\s*(?:to|-|and)\s*[$€£]?\s?\d[\d,]*(?:\.\d{2})?(?:\s*[kK])?)?(?:\s*(?:USD|EUR|GBP|CAD|AUD))?",
    r"[$€£]\s?\d[\d,]*(?:\.\d{2})?(?:\s*[kK])?(?:\s*(?:USD|EUR|GBP|CAD|AUD))?",
]

DOD_PATTERNS = [
    r"\bApproved\s+staging\s+build\s+deployed\s+to\s+[^.\n]+",
    r"\bdeployed\s+to\s+[A-Za-z0-9 .-]+(?:\s+on\s+[^\s.,;]+)?(?:[^.\n]*)",
    r"\btested\s+on\s+[^.\n]+",
    r"\bacceptance\s+criteria[:\s]+[^.\n]+",
    r"\bDefinition\s+of\s+Done:\s*([^\n]+)",
]


def calculate_clarity_score(confirmed_count: int, unclear_count: int, missing_count: int) -> dict:
    total = confirmed_count + unclear_count + missing_count
    if total == 0:
        return {"score": 0, "label": "Waiting for Input", "tone": "neutral"}

    score = round((confirmed_count / total) * 100)
    if score == 100 and unclear_count == 0 and missing_count == 0:
        return {"score": 100, "label": "Scope Locked — Ready to Build", "tone": "emerald"}
    if score >= 75:
        return {"score": score, "label": "Nearly Ready — Minor Gaps", "tone": "teal"}
    if score >= 45:
        return {"score": score, "label": "Needs Clarification", "tone": "amber"}
    return {"score": score, "label": "High Risk of Scope Creep", "tone": "red"}


def detect_client_tone(raw_input: str) -> str:
    """Automatically infer the best reply tone ('whatsapp', 'email', or 'bullets') from client input."""
    text = (raw_input or "").strip()
    if not text:
        return "whatsapp"

    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    bullet_lines = sum(1 for ln in lines if re.match(r"^(?:[-*•]|\d+[.)])\s+", ln))
    if len(lines) >= 2 and bullet_lines >= max(2, len(lines) // 2):
        return "bullets"

    casual_hits = len(
        re.findall(
            r"\b(?:hey|hiya|yo|u|ur|pls|plz|thx|btw|asap|awesome|cool|super)\b|[!]{2,}|[?]{2,}",
            text,
            re.IGNORECASE,
        )
    )
    formal_hits = len(
        re.findall(
            r"\b(?:dear|regards|sincerely|kindly|specification|deliverables|acceptance\s+criteria|"
            r"fixed\s+budget|definition\s+of\s+done|stakeholder|requirements)\b|"
            r"^\s*(?:Project|Pages?\s*/?\s*Scope|Features|Content|Timeline|Budget|Definition)\s*:",
            text,
            re.IGNORECASE | re.MULTILINE,
        )
    )

    if formal_hits > casual_hits:
        return "email"
    if casual_hits >= 1 or len(text) < 120:
        return "whatsapp"
    return "email"


def analyze_client_request(raw_input: str, use_ml: bool = True) -> dict:
    """Hybrid ML + deterministic, offline, quote-verified client brief analyzer."""
    input_text = (raw_input or "").strip()
    if not input_text:
        return {
            "confirmedRequirements": [],
            "unclearWording": [],
            "missingDecisions": [],
            "deliverables": [],
            "clientQuestions": [],
            "detectedTone": "whatsapp",
            "engine": "hybrid-ml" if use_ml else "deterministic",
        }

    confirmed_requirements = []
    unclear_wording = []
    confirmed_spans: list[tuple[int, int]] = []
    unclear_spans: list[tuple[int, int]] = []
    answered_pillars: set[str] = set()
    detected_complex_features: list[str] = []

    def add_confirmed(label: str, candidate_quote: str, pillar: str | None = None, deliverable_text=_SENTINEL):
        exact_quote = snap_quote_to_input(input_text, candidate_quote)
        if not exact_quote or not is_quote_verified(input_text, exact_quote):
            return
        start = input_text.lower().find(exact_quote.lower())
        end = start + len(exact_quote)
        if any(not (end <= s or start >= e) for s, e in confirmed_spans):
            return
        confirmed_spans.append((start, end))
        if pillar:
            answered_pillars.add(pillar)
        resolved_deliverable = label if deliverable_text is _SENTINEL else deliverable_text
        confirmed_requirements.append(
            {
                "id": next_id("conf"),
                "label": label,
                "exactQuote": exact_quote,
                "pillar": pillar,
                "deliverableText": resolved_deliverable,
            }
        )

    def structured_match(prefix_pattern: str, label: str, pillar: str | None, deliverable_builder=None):
        line_re = re.compile(rf"^\s*(?:{prefix_pattern})\s*:\s*(.+)$", re.IGNORECASE | re.MULTILINE)
        for m in line_re.finditer(input_text):
            value = m.group(1).strip().rstrip(".")
            has_vague_only = any(re.fullmatch(vm["pattern"], value, re.IGNORECASE) for vm in VAGUE_MODIFIERS)
            if value and not has_vague_only:
                deliv = deliverable_builder(value) if deliverable_builder else None
                add_confirmed(label, value, pillar, deliv)

    structured_match(r"Project", "Project & client", None, lambda v: f"Build {v}")
    structured_match(r"Pages?\s*/?\s*Scope|Pages", "Pages / Scope", "pages-scope", lambda v: f"Build {v}")
    structured_match(
        r"Content\s*(?:&|and)?\s*Assets(?:\s*Owner)?",
        "Content & Assets Owner",
        "content-assets",
        lambda v: f"Integrate client-provided assets ({v})",
    )
    structured_match(r"Timeline\s*/?\s*Deadline|Timeline|Deadline", "Timeline / Deadline", "timeline-deadline", None)
    structured_match(r"Budget\s*/?\s*Pricing|Budget|Pricing", "Budget / Pricing", "budget-pricing", None)
    structured_match(
        r"Definition\s+of\s+Done|Acceptance\s+Criteria",
        "Definition of Done",
        "definition-of-done",
        lambda v: f"Verify launch criteria: {v}",
    )

    for pattern in CONTENT_OWNER_PATTERNS:
        for _, _, text in _find_unique_matches(input_text, pattern, confirmed_spans):
            add_confirmed("Content & Assets Owner", text, "content-assets", f"Coordinate content & assets: {text}")

    for pattern in TIMELINE_PATTERNS:
        for _, _, text in _find_unique_matches(input_text, pattern, confirmed_spans):
            add_confirmed("Timeline / Deadline", text, "timeline-deadline", None)

    for pattern in BUDGET_PATTERNS:
        for _, _, text in _find_unique_matches(input_text, pattern, confirmed_spans):
            add_confirmed("Budget / Pricing", text, "budget-pricing", None)

    for pattern in DOD_PATTERNS:
        for _, _, text in _find_unique_matches(input_text, pattern, confirmed_spans):
            add_confirmed("Definition of Done", text, "definition-of-done", f"Verify launch criteria: {text}")

    has_one_page_claim = False
    one_page_quote = None
    for pattern, label, deliv_fn, is_concrete in PAGE_SCOPE_PATTERNS:
        for _, _, text in _find_unique_matches(input_text, pattern, confirmed_spans):
            if re.search(r"\b1[- ]page\b|\bone[- ]page\b|\bsingle[- ]page\b", text, re.IGNORECASE):
                has_one_page_claim = True
                one_page_quote = text
            add_confirmed(f"{label}: {text}", text, "pages-scope" if is_concrete else None, deliv_fn(text))

    for pattern, _, deliv_text, is_complex in FEATURE_PATTERNS:
        for _, _, text in _find_unique_matches(input_text, pattern, confirmed_spans):
            if is_complex:
                detected_complex_features.append(text)
            add_confirmed(f"Feature: {text}", text, "features-functionality", deliv_text)

    for pattern, label, flags in SUBJECT_PATTERNS:
        for _, _, text in _find_unique_matches(input_text, pattern, confirmed_spans, flags):
            cleaned = text.strip()
            if len(cleaned) >= 4 and not re.search(r"for\s+(?:my|our)\s+promo", cleaned, re.IGNORECASE):
                add_confirmed(f"{label}: {cleaned}", cleaned, None, None)

    for pattern, label, deliv_fn in PROJECT_TYPE_PATTERNS:
        for _, _, text in _find_unique_matches(input_text, pattern, confirmed_spans):
            add_confirmed(label, text, None, deliv_fn(text))

    def add_unclear(candidate_quote: str, reason: str, question: str, category: str = "Ambiguity"):
        exact_quote = snap_quote_to_input(input_text, candidate_quote)
        if not exact_quote or not is_quote_verified(input_text, exact_quote):
            return
        start = input_text.lower().find(exact_quote.lower())
        end = start + len(exact_quote)
        if any(not (end <= s or start >= e) for s, e in unclear_spans):
            return
        unclear_spans.append((start, end))
        unclear_wording.append(
            {
                "id": next_id("unc"),
                "exactQuote": exact_quote,
                "reason": reason,
                "question": question,
                "category": category,
            }
        )

    for vm in VAGUE_MODIFIERS:
        for _, _, text in _find_unique_matches(input_text, vm["pattern"], unclear_spans):
            reason = vm["reason"]
            question = vm["question"]
            if re.search(r"simple", text, re.IGNORECASE) and len(detected_complex_features) >= 2:
                joined = ", ".join(detected_complex_features)
                reason = f"Contradicts the multi-feature scope requested ({joined}), which typically requires authentication, backend logic, and multiple views."
                question = f'You asked for a "{text}" build alongside {joined}. Which features are mandatory for launch versus Phase 2?'
            add_unclear(text, reason, question, vm["category"])

    if has_one_page_claim and one_page_quote and len(detected_complex_features) >= 3:
        joined = ", ".join(detected_complex_features)
        add_unclear(
            f"just a {one_page_quote}",
            f'Scope contradiction: "{one_page_quote}" conflicts with requesting {len(detected_complex_features)} complex features ({joined}), which usually require separate routes/views.',
            f"Should {joined} live on dedicated pages/views instead of a strict 1-page layout?",
            "Contradiction",
        )

    if use_ml:
        ml_findings = ml_extract_supplementary_findings(input_text, confirmed_spans, unclear_spans)
        for item in ml_findings["confirmedAdditions"]:
            exact_quote = snap_quote_to_input(input_text, item["exactQuote"])
            if not exact_quote or not is_quote_verified(input_text, exact_quote):
                continue
            start, end = item["start"], item["end"]
            if any(not (end <= s or start >= e) for s, e in confirmed_spans):
                continue
            confirmed_spans.append((start, end))
            if item.get("pillar"):
                answered_pillars.add(item["pillar"])
            confirmed_requirements.append(
                {
                    "id": next_id("conf"),
                    "label": item["label"],
                    "exactQuote": exact_quote,
                    "pillar": item.get("pillar"),
                    "deliverableText": item.get("deliverableText"),
                    "mlConfidence": item.get("mlConfidence"),
                }
            )

        for item in ml_findings["unclearAdditions"]:
            exact_quote = snap_quote_to_input(input_text, item["exactQuote"])
            if not exact_quote or not is_quote_verified(input_text, exact_quote):
                continue
            start, end = item["start"], item["end"]
            if any(not (end <= s or start >= e) for s, e in unclear_spans):
                continue
            unclear_spans.append((start, end))
            unclear_wording.append(
                {
                    "id": next_id("unc"),
                    "exactQuote": exact_quote,
                    "reason": item["reason"],
                    "question": item["question"],
                    "category": item.get("category", "ML Ambiguity"),
                    "mlConfidence": item.get("mlConfidence"),
                }
            )

    missing_decisions = [
        {
            "id": next_id("miss"),
            "pillar": pillar["name"],
            "pillarId": pillar["id"],
            "reason": f"No explicit {pillar['name'].lower()} details found in the client request.",
            "question": pillar["defaultQuestion"],
        }
        for pillar in SIX_PILLARS
        if pillar["id"] not in answered_pillars
    ]

    has_gaps = bool(unclear_wording or missing_decisions)
    needs_tbd = has_gaps and (
        any(m["pillarId"] in {"pages-scope", "features-functionality", "definition-of-done"} for m in missing_decisions)
        or any(u.get("category") in {"Contradiction", "Scope"} for u in unclear_wording)
    )

    seen_deliverables: set[str] = set()
    deliverables = []
    for conf in confirmed_requirements:
        deliv = conf.get("deliverableText")
        if not deliv:
            continue
        if conf.get("pillar") in {"timeline-deadline", "budget-pricing"}:
            continue
        title = deliv.strip()
        if needs_tbd and "[Scope TBD]" not in title:
            title = f"{title} [Scope TBD]"
        key = title.lower()
        if key not in seen_deliverables:
            seen_deliverables.add(key)
            deliverables.append(
                {
                    "id": next_id("del"),
                    "text": title,
                    "done": False,
                    "sourceConfirmedId": conf["id"],
                }
            )

    client_questions = [
        *[
            {
                "id": next_id("q"),
                "text": u["question"],
                "sourceType": "unclear",
                "sourceId": u["id"],
                "badge": f'Unclear: "{u["exactQuote"]}"',
            }
            for u in unclear_wording
        ],
        *[
            {
                "id": next_id("q"),
                "text": m["question"],
                "sourceType": "missing",
                "sourceId": m["id"],
                "badge": f"Missing: {m['pillar']}",
            }
            for m in missing_decisions
        ],
    ]

    return {
        "confirmedRequirements": confirmed_requirements,
        "unclearWording": unclear_wording,
        "missingDecisions": missing_decisions,
        "deliverables": deliverables,
        "clientQuestions": client_questions,
        "detectedTone": detect_client_tone(input_text),
        "engine": "hybrid-ml" if use_ml else "deterministic",
    }


_SENTINEL = object()


def analyze_with_gemini(raw_input: str, api_key: str) -> dict:
    """Optional Gemini 2.5 Flash analyzer with strict code-verified quote enforcement."""
    input_text = (raw_input or "").strip()
    if not input_text:
        return analyze_client_request("")

    system_prompt = """You are BriefReady, a strict anti-assumption project brief auditor.
Analyze the client's raw request and return JSON ONLY matching this exact schema:
{
  "confirmedRequirements": [
    { "label": "short concrete fact label", "exactQuote": "exact character-for-character substring from input", "deliverableText": "concrete build task or null if non-deliverable metadata like budget/timeline" }
  ],
  "unclearWording": [
    { "exactQuote": "exact character-for-character substring from input", "reason": "why it is ambiguous or contradictory", "question": "polite direct question to clarify this exact phrase" }
  ],
  "missingDecisions": [
    { "pillar": "one of: Pages / Scope | Features / Functionality | Content & Assets Owner | Timeline / Deadline | Budget / Pricing | Definition of Done", "reason": "why it is missing or unanswered", "question": "polite direct question to resolve this missing pillar" }
  ]
}

STRICT RULES:
1. ZERO FABRICATION: Never invent pages, features, tech stack, timelines, budgets, or deliverables not explicitly stated in the input.
2. VERBATIM QUOTES: Every "exactQuote" MUST be copied character-for-character from the user's input text. Never paraphrase a quote.
3. AUDIT ALL 6 PILLARS: Pages / Scope, Features / Functionality, Content & Assets Owner, Timeline / Deadline, Budget / Pricing, Definition of Done. Only include a pillar in missingDecisions if it is NOT explicitly and concretely answered in the input (vague words like "quickly" or "affordable" do NOT answer Timeline or Budget).
4. Temperature is 0: be literal and conservative."""

    endpoint = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        f"gemini-2.5-flash:generateContent?key={urllib.parse.quote(api_key.strip())}"
    )

    payload = json.dumps(
        {
            "contents": [
                {
                    "role": "user",
                    "parts": [{"text": f'{system_prompt}\n\nCLIENT INPUT:\n"""\n{input_text}\n"""'}],
                }
            ],
            "generationConfig": {
                "temperature": 0,
                "responseMimeType": "application/json",
            },
        }
    ).encode("utf-8")

    req = urllib.request.Request(
        endpoint,
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )

    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="ignore")[:200]
        raise RuntimeError(f"Gemini API error ({exc.code}): {body}") from exc
    except Exception as exc:
        raise RuntimeError(f"Gemini request failed: {exc}") from exc

    raw_text = (
        data.get("candidates", [{}])[0]
        .get("content", {})
        .get("parts", [{}])[0]
        .get("text")
    )
    if not raw_text:
        raise RuntimeError("Gemini returned an empty response.")

    parsed = json.loads(raw_text)

    confirmed_requirements = []
    for item in parsed.get("confirmedRequirements", []) or []:
        snapped = snap_quote_to_input(input_text, (item or {}).get("exactQuote", ""))
        if not snapped or not is_quote_verified(input_text, snapped):
            continue
        deliv = item.get("deliverableText")
        confirmed_requirements.append(
            {
                "id": next_id("conf"),
                "label": str(item.get("label") or snapped),
                "exactQuote": snapped,
                "pillar": None,
                "deliverableText": str(deliv) if deliv else None,
            }
        )

    unclear_wording = []
    for item in parsed.get("unclearWording", []) or []:
        snapped = snap_quote_to_input(input_text, (item or {}).get("exactQuote", ""))
        if not snapped or not is_quote_verified(input_text, snapped):
            continue
        unclear_wording.append(
            {
                "id": next_id("unc"),
                "exactQuote": snapped,
                "reason": str(item.get("reason") or "Subjective or ambiguous phrasing."),
                "question": str(item.get("question") or f'Could you clarify what you mean by "{snapped}"?'),
                "category": "Ambiguity",
            }
        )

    valid_pillars = {p["name"]: p for p in SIX_PILLARS}
    missing_decisions = []
    for item in parsed.get("missingDecisions", []) or []:
        pillar_name = (item or {}).get("pillar")
        if pillar_name not in valid_pillars:
            continue
        meta = valid_pillars[pillar_name]
        missing_decisions.append(
            {
                "id": next_id("miss"),
                "pillar": pillar_name,
                "pillarId": meta["id"],
                "reason": str(item.get("reason") or f"No explicit {pillar_name.lower()} details provided."),
                "question": str(item.get("question") or meta["defaultQuestion"]),
            }
        )

    has_gaps = bool(unclear_wording or missing_decisions)
    seen_deliverables: set[str] = set()
    deliverables = []
    for conf in confirmed_requirements:
        deliv = conf.get("deliverableText")
        if not deliv:
            continue
        title = deliv.strip()
        if has_gaps and "[Scope TBD]" not in title:
            title = f"{title} [Scope TBD]"
        key = title.lower()
        if key not in seen_deliverables:
            seen_deliverables.add(key)
            deliverables.append(
                {
                    "id": next_id("del"),
                    "text": title,
                    "done": False,
                    "sourceConfirmedId": conf["id"],
                }
            )

    client_questions = [
        *[
            {
                "id": next_id("q"),
                "text": u["question"],
                "sourceType": "unclear",
                "sourceId": u["id"],
                "badge": f'Unclear: "{u["exactQuote"]}"',
            }
            for u in unclear_wording
        ],
        *[
            {
                "id": next_id("q"),
                "text": m["question"],
                "sourceType": "missing",
                "sourceId": m["id"],
                "badge": f"Missing: {m['pillar']}",
            }
            for m in missing_decisions
        ],
    ]

    return {
        "confirmedRequirements": confirmed_requirements,
        "unclearWording": unclear_wording,
        "missingDecisions": missing_decisions,
        "deliverables": deliverables,
        "clientQuestions": client_questions,
        "detectedTone": detect_client_tone(input_text),
        "engine": "gemini-2.5-flash",
    }
