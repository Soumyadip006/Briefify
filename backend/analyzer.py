"""Deterministic rule-based NLP analyzer and optional Gemini 2.5 Flash client for BriefReady."""
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request

_BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
if _BACKEND_DIR not in sys.path:
    sys.path.insert(0, _BACKEND_DIR)

from ml_engine import get_suppressed_filler_quotes, ml_extract_supplementary_findings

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

DOMAIN_PROFILES = [
    {
        "id": "general",
        "label": "General Software",
        "shortLabel": "General",
        "description": "Balanced 6-pillar audit for general websites and custom software.",
    },
    {
        "id": "web-saas",
        "label": "Web / SaaS App",
        "shortLabel": "Web / SaaS",
        "description": "Tailored for multi-tenant RBAC, SSO/API integrations, billing tiers, and CI/CD hosting.",
    },
    {
        "id": "mobile-app",
        "label": "Mobile App (iOS/Android)",
        "shortLabel": "Mobile App",
        "description": "Tailored for iOS/Android targets, App Store/Play Store builds, push notifications, and offline sync.",
    },
    {
        "id": "ui-ux",
        "label": "UI/UX Design",
        "shortLabel": "UI/UX Design",
        "description": "Tailored for Figma handoff deliverables, responsive breakpoints, design systems, and revision rounds.",
    },
]

PROFILE_FEATURE_PATTERNS = {
    "web-saas": [
        (r"\bmulti[- ]tenant\b|\brole[- ]based\s+access\b|\bRBAC\b|\badmin\s+roles?\b|\bteam\s+permissions?\b", "SaaS roles & multi-tenant permissions", "Implement role-based access & tenant permissions", True),
        (r"\b(?:REST|GraphQL)\s+API\b|\bwebhooks?\b|\bSSO\b|\bOAuth\b", "API / SSO integration", "Integrate API / SSO & webhooks", True),
        (r"\bsubscription(?:s|\s+tiers|\s+plans)?\b|\bSaaS\s+billing\b|\brecurring\s+billing\b|\bpricing\s+tiers?\b|\bfree\s+trial\b", "Subscription billing tiers", "Implement subscription billing & plans", True),
    ],
    "mobile-app": [
        (r"\biOS\s+and\s+Android\b|\bAndroid\s+and\s+iOS\b|\b(?:React\s+Native|Flutter|SwiftUI?|Kotlin)\b|\biOS\b|\bAndroid\b", "Mobile platform target", "Build for specified mobile OS platform(s)", True),
        (r"\bpush\s+notifications?\b", "Push notifications", "Implement mobile push notifications", True),
        (r"\boffline\s+(?:mode|sync|support|first|caching)\b|\bbackground\s+sync\b|\blocal\s+cach(?:e|ing)\b", "Offline mode / sync", "Support offline storage & sync", True),
        (r"\bApp\s+Store\b|\bGoogle\s+Play\b|\bPlay\s+Store\b|\bTestFlight\b|\b(?:IPA|APK|AAB)\s+builds?\b", "Mobile store distribution", "Prepare App Store / Play Store release build", True),
    ],
    "ui-ux": [
        (r"\bFigma\b|\bSketch\b|\bAdobe\s+XD\b", "Design tool deliverable", "Deliver organized design source files", False),
        (r"\binteractive\s+prototypes?\b|\bclickable\s+prototypes?\b|\bwireframes?\b", "Wireframes / Prototype", "Create wireframes & interactive prototype", True),
        (r"\bdesign\s+system\b|\bcomponent\s+library\b|\bUI\s+kit\b|\bdesign\s+tokens?\b", "Design system / UI kit", "Build reusable component library & tokens", True),
        (r"(?:\b(?:desktop|tablet|mobile|responsive)(?:\s*,\s*(?:and\s+)?|\s+and\s+|\s+))*(?:desktop|tablet|mobile|responsive)\s+breakpoints?\b", "Responsive breakpoints", "Design artboards for target responsive breakpoints", False),
        (r"\b(?:\d+|one|two|three|four|five|unlimited)\s+(?:rounds?\s+of\s+)?revisions?\b", "Design revision rounds", "Complete contracted design revision rounds", False),
    ],
}

PROFILE_DOD_PATTERNS = {
    "web-saas": [
        r"\b(?:CI/CD|staging\s+environment|Docker|Kubernetes|automated\s+tests?)\b",
    ],
    "mobile-app": [
        r"\b(?:submitted\s+to|released\s+on|distributed\s+via|published\s+(?:on|to)|delivered\s+(?:as|via))\s+(?:the\s+)?(?:App\s+Store|Google\s+Play|Play\s+Store|TestFlight|IPA|APK|AAB)(?:\s+(?:and|or)\s+(?:App\s+Store|Google\s+Play|Play\s+Store|TestFlight|IPA|APK|AAB))?\b",
    ],
    "ui-ux": [
        r"\b(?:developer\s+handoff|Figma\s+handoff|design\s+handoff|dev\s+mode|auto[- ]layout\s+components)\b",
    ],
}

PROFILE_MISSING_CHECKS = {
    "web-saas": [
        {
            "pillar": "Web / SaaS Auth & Roles",
            "pillarId": "saas-roles",
            "detect": r"\b(?:RBAC|role[- ]based|permissions?|roles?|SSO|OAuth|user\s+logins?|multi[- ]tenant)\b",
            "reason": "Web / SaaS App profile expects explicit user roles, permissions, or authentication flow (e.g., SSO/OAuth, RBAC).",
            "question": "Which user roles/permissions (admin vs. standard member) and authentication methods (email, SSO/OAuth) are required for the SaaS app?",
        },
        {
            "pillar": "API / Webhooks & Billing Model",
            "pillarId": "saas-billing-api",
            "detect": r"\b(?:API|webhooks?|subscription|billing|pricing\s+tiers?|Stripe|PayPal|free\s+trial)\b",
            "reason": "SaaS subscription billing tiers, third-party API integrations, or webhook events are not explicitly defined.",
            "question": "Does the SaaS build include subscription billing/tiers or external API/webhook integrations at launch?",
        },
    ],
    "mobile-app": [
        {
            "pillar": "Mobile Platform Targets (iOS / Android)",
            "pillarId": "mobile-platforms",
            "detect": r"\b(?:iOS|Android|React\s+Native|Flutter|SwiftUI?|Kotlin)\b",
            "reason": "Mobile App profile selected, but target mobile OS platforms (iOS, Android, or cross-platform stack) are missing.",
            "question": "Which mobile platforms must we target (iOS, Android, or both), and is there a framework preference (React Native, Flutter, or native)?",
        },
        {
            "pillar": "App Store / Play Store Deployment",
            "pillarId": "mobile-store-deploy",
            "detect": r"\b(?:App\s+Store|Google\s+Play|Play\s+Store|TestFlight|IPA|APK|AAB)\b",
            "reason": "No App Store, Google Play, or TestFlight release/review criteria are stated.",
            "question": "Who owns the Apple Developer & Google Play Console accounts, and should launch include full Store submission or TestFlight/APK handoff?",
        },
        {
            "pillar": "Offline & Push Notification Needs",
            "pillarId": "mobile-offline-push",
            "detect": r"\b(?:push\s+notifications?|offline|background\s+sync|local\s+cache)\b",
            "reason": "Offline caching behavior and push notification requirements are not specified for mobile users.",
            "question": "Does the mobile app require push notifications or offline mode/caching when users lose connectivity?",
        },
    ],
    "ui-ux": [
        {
            "pillar": "Figma Deliverables & Prototype Scope",
            "pillarId": "ux-figma",
            "detect": r"\b(?:Figma|Sketch|Adobe\s+XD|wireframes?|prototypes?)\b",
            "reason": "UI/UX Design profile selected, but design tool format (Figma) and prototype vs. static wireframe scope are unstated.",
            "question": "Which deliverables are required: low-fi wireframes, clickable Figma prototypes, and/or developer-ready high-fidelity Figma files?",
        },
        {
            "pillar": "Responsive Breakpoints",
            "pillarId": "ux-breakpoints",
            "detect": r"\b(?:breakpoints?|desktop|tablet|mobile|375px|1440px)\b",
            "reason": "Responsive viewport breakpoints (Desktop, Tablet, Mobile) are not specified for UI artboards.",
            "question": "Which responsive breakpoints (e.g., Desktop, Tablet, Mobile artboards) should be designed for every screen?",
        },
        {
            "pillar": "Design System & Revision Rounds",
            "pillarId": "ux-revisions",
            "detect": r"\b(?:design\s+system|component\s+library|UI\s+kit|revisions?|revision\s+rounds?)\b",
            "reason": "No component library expectation or stakeholder revision-round limit is defined.",
            "question": "Do we need a reusable UI component library/design system, and how many structured revision rounds are included?",
        },
    ],
}


def normalize_domain_profile(profile: str | None) -> str:
    raw = (profile or "general").strip().lower()
    if raw in ("general", "general software", "default"):
        return "general"
    if raw in ("web-saas", "web / saas app", "web", "saas"):
        return "web-saas"
    if raw in ("mobile-app", "mobile app (ios/android)", "mobile", "ios", "android"):
        return "mobile-app"
    if raw in ("ui-ux", "ui/ux design", "ui-ux-design", "design", "ui/ux"):
        return "ui-ux"
    return "general"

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
    (r"\b\d+\s+(?:main\s+|core\s+)?(?:pages?|screens?|views?|routes?|tabs?|artboards?|frames?)\s*:\s*[^.\n]+", "Defined pages / screens", lambda q: f"Build {q}", True),
    (r"\b\d+[- ](?:page|screen|view|artboard|frame)s?\s+(?:[a-z0-9&/+-]+\s+){0,4}?(?:site|website|web\s+app|saas\s+app|mobile\s+app|app|ui\s+kit|design\s+system|prototype|dashboard|portal|microsite)\b", "Page / screen structure constraint", lambda q: f"Build {q} layout", True),
    (r"\b\d+\s+(?:main\s+|core\s+|key\s+|total\s+)?(?:pages?|screens?|views?|artboards?|Figma\s+frames?|frames?)(?:\s+total)?\b", "Defined page / screen count", lambda q: f"Build {q}", True),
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
    r"\b(?:Kickoff|Start|Staging(?:\s+review)?|Launch|Deadline|Due(?:\s+date)?)\s+(?:is\s+|on\s+|by\s+)?(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2}(?:,\s*\d{4})?(?:(?:(?!\s+(?:and|with|deployed|hosted|tested|passed)\b)[^.,\n])*)",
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


def analyze_client_request(raw_input: str, use_ml: bool = True, domain_profile: str = "general") -> dict:
    """Hybrid ML + deterministic, offline, quote-verified client brief analyzer."""
    active_profile = normalize_domain_profile(domain_profile)
    input_text = (raw_input or "").strip()
    if not input_text:
        return {
            "confirmedRequirements": [],
            "unclearWording": [],
            "missingDecisions": [],
            "deliverables": [],
            "clientQuestions": [],
            "detectedTone": "whatsapp",
            "domainProfile": active_profile,
            "engine": "hybrid-ml" if use_ml else "deterministic",
        }

    suppressed_fillers = get_suppressed_filler_quotes()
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
        if exact_quote.strip().lower() in suppressed_fillers:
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

    for pattern in PROFILE_DOD_PATTERNS.get(active_profile, []):
        for _, _, text in _find_unique_matches(input_text, pattern, confirmed_spans):
            add_confirmed(f"Definition of Done ({active_profile})", text, "definition-of-done", f"Verify launch criteria: {text}")

    for pattern, _, deliv_text, is_complex in PROFILE_FEATURE_PATTERNS.get(active_profile, []):
        for _, _, text in _find_unique_matches(input_text, pattern, confirmed_spans):
            if is_complex:
                detected_complex_features.append(text)
            add_confirmed(f"Feature ({active_profile}): {text}", text, "features-functionality", deliv_text)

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
        if exact_quote.strip().lower() in suppressed_fillers:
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

    for check in PROFILE_MISSING_CHECKS.get(active_profile, []):
        if not re.search(check["detect"], input_text, re.IGNORECASE):
            missing_decisions.append(
                {
                    "id": next_id("miss"),
                    "pillar": check["pillar"],
                    "pillarId": check["pillarId"],
                    "reason": check["reason"],
                    "question": check["question"],
                }
            )

    domain_critical_scope_ids = {
        "pages-scope",
        "features-functionality",
        "definition-of-done",
        "saas-roles",
        "saas-billing-api",
        "mobile-platforms",
        "mobile-store-deploy",
        "ux-figma",
        "ux-breakpoints",
        "ux-revisions",
    }
    has_gaps = bool(unclear_wording or missing_decisions)
    needs_tbd = has_gaps and (
        any(m["pillarId"] in domain_critical_scope_ids for m in missing_decisions)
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
        "domainProfile": active_profile,
        "engine": "hybrid-ml" if use_ml else "deterministic",
    }


_SENTINEL = object()


def analyze_with_gemini(raw_input: str, api_key: str, domain_profile: str = "general") -> dict:
    """Optional Gemini 2.5 Flash analyzer with strict code-verified quote enforcement."""
    active_profile = normalize_domain_profile(domain_profile)
    input_text = (raw_input or "").strip()
    if not input_text:
        return analyze_client_request("", domain_profile=active_profile)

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
        "gemini-2.5-flash:generateContent"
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
        headers={
            "Content-Type": "application/json",
            "x-goog-api-key": api_key.strip(),
        },
        method="POST",
    )

    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        raise RuntimeError(f"Gemini API error ({exc.code})") from None
    except Exception:
        raise RuntimeError("Gemini request failed.") from None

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
        "domainProfile": active_profile,
        "engine": "gemini-2.5-flash",
    }


_PILLAR_BY_ID = {p["id"]: p for p in SIX_PILLARS}
_PILLAR_BY_NAME = {p["name"].lower(): p["id"] for p in SIX_PILLARS}
_HOSTING_PLATFORMS = (
    "vercel",
    "netlify",
    "aws",
    "azure",
    "gcp",
    "google cloud",
    "heroku",
    "render",
    "railway",
    "digitalocean",
    "webflow",
    "wordpress",
    "shopify",
    "squarespace",
    "wix",
)
_NEGATION_RE = re.compile(
    r"\b(?:remove|removed|removing|drop|dropped|dropping|cancel|canceled|cancelled|"
    r"skip|skipping|cut|exclude|eliminate|scratch|scrap|instead\s+of|replace\s+with|"
    r"no\s+longer\s+need|don'?t\s+need|do\s+not\s+need|don'?t\s+want|do\s+not\s+want|"
    r"won'?t\s+need|will\s+not\s+need|without)\b",
    re.IGNORECASE,
)
_MONTH_DATE_RE = re.compile(
    r"\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}(?:,\s*\d{4})?\b",
    re.IGNORECASE,
)
_ISO_DATE_RE = re.compile(r"\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}/\d{1,2}/\d{2,4}\b")
_DURATION_RE = re.compile(r"\b(\d+)\s+(days?|weeks?|months?)\b", re.IGNORECASE)
_NAMED_PAGE_RE = re.compile(
    r"\b(landing|home|about(?:\s+us)?|contact|pricing|faq|services|projects\s+gallery|portfolio|blog|portal|dashboard)\s+page\b",
    re.IGNORECASE,
)
_STOPWORDS = {
    "the", "and", "for", "with", "that", "this", "from", "will", "have", "your",
    "our", "are", "was", "were", "can", "could", "would", "should", "need", "want",
    "also", "just", "very", "into", "onto", "about", "client", "project", "feature",
    "build", "page", "pages", "section", "site", "website", "defined", "named",
    "main", "core", "total", "fixed", "budget", "timeline", "deadline", "launch",
    "include", "including", "please", "actually", "instead", "change", "changed",
}


def _snap_verified(source_text: str, *candidates: str | None) -> str | None:
    if not source_text:
        return None
    for cand in candidates:
        if not cand or not isinstance(cand, str):
            continue
        snapped = snap_quote_to_input(source_text, cand)
        if snapped and is_quote_verified(source_text, snapped):
            return snapped
    return None


def _infer_pillar_id(item: dict) -> str | None:
    if not isinstance(item, dict):
        return None
    raw_pillar = (item.get("pillar") or "").strip()
    if raw_pillar in _PILLAR_BY_ID:
        return raw_pillar
    if raw_pillar.lower() in _PILLAR_BY_NAME:
        return _PILLAR_BY_NAME[raw_pillar.lower()]

    combined = f"{item.get('label') or ''} {item.get('exactQuote') or ''} {item.get('deliverableText') or ''}".lower()
    if re.search(r"[$€£]\s?\d|\bbudget\b|\bpricing\b", combined):
        return "budget-pricing"
    if _MONTH_DATE_RE.search(combined) or _ISO_DATE_RE.search(combined) or _DURATION_RE.search(combined) or re.search(r"\b(?:timeline|deadline|launch|kickoff|staging)\b", combined):
        return "timeline-deadline"
    if re.search(r"\b\d+[- ]pages?\b|\bsingle[- ]page\b|\bone[- ]page\b|pages\s*/\s*scope", combined) or _NAMED_PAGE_RE.search(combined):
        return "pages-scope"
    if re.search(r"content\s*&\s*assets|copy|photos|images|logo|brand\s+colors|assets|svg", combined):
        return "content-assets"
    if re.search(r"definition\s+of\s+done|acceptance\s+criteria|deployed\s+to|tested\s+on", combined):
        return "definition-of-done"
    if re.search(r"\bfeature\b|\bbooking\b|\bpayment\b|\bstripe\b|\bpaypal\b|\blogin\b|\bauth\b|\bgallery\b|\bform\b|\bcart\b|\bcheckout\b|\bdashboard\b|\bcms\b|\bblog\b|\bsearch\b|\bnewsletter\b|\bmenu\b|\bhours\b", combined):
        return "features-functionality"
    return None


def _pillar_name(pillar_id: str | None) -> str:
    if pillar_id and pillar_id in _PILLAR_BY_ID:
        return _PILLAR_BY_ID[pillar_id]["name"]
    return "Scope"


def _extract_money_values(text: str) -> list[float]:
    values: list[float] = []
    for m in re.finditer(r"[$€£]\s?(\d[\d,]*(?:\.\d{1,2})?)(\s*[kK])?", text or ""):
        num = float(m.group(1).replace(",", ""))
        if m.group(2):
            num *= 1000.0
        values.append(round(num, 2))
    return sorted(set(values))


def _extract_page_count(text: str) -> int | None:
    lower = (text or "").lower()
    if re.search(r"\b(?:1[- ]page|one[- ]page|single[- ]page)\b", lower):
        return 1
    m = re.search(r"\b(\d+)\s*(?:[- ]?pages?\b|(?:main\s+|core\s+)?(?:pages|screens|views|routes|tabs)\s*:)", lower)
    if m:
        return int(m.group(1))
    return None


def _extract_timeline_signature(text: str) -> tuple[str, list[str]]:
    lower = (text or "").lower()
    milestone = "general"
    for key in ("kickoff", "start", "staging", "launch", "deadline", "due"):
        if re.search(rf"\b{key}\b", lower):
            milestone = key
            break
    tokens: list[str] = []
    for m in _MONTH_DATE_RE.finditer(lower):
        norm = re.sub(r"\s+", " ", m.group(0).replace(",", "")).strip()
        tokens.append(norm)
    for m in _ISO_DATE_RE.finditer(lower):
        tokens.append(m.group(0))
    for m in _DURATION_RE.finditer(lower):
        num = m.group(1)
        unit = m.group(2).rstrip("s")
        tokens.append(f"{num} {unit}")
    return milestone, sorted(set(tokens))


def _extract_keywords(text: str) -> set[str]:
    words = re.findall(r"[a-z0-9]+", (text or "").lower())
    return {w for w in words if len(w) >= 3 and w not in _STOPWORDS and not w.isdigit()}


def _canonical_topic_key(item: dict) -> str:
    combined = f"{item.get('label') or ''} {item.get('exactQuote') or ''}".lower()
    for idx, (pat, name, _, _) in enumerate(FEATURE_PATTERNS):
        if re.search(pat, combined, re.IGNORECASE):
            return f"feat:{idx}:{name.lower()}"
    m_page = _NAMED_PAGE_RE.search(combined)
    if m_page:
        return f"page:{m_page.group(1).lower()}"
    kws = sorted(_extract_keywords(combined))
    return "kw:" + "-".join(kws[:4]) if kws else combined.strip()[:40]


def _split_clauses_with_spans(text: str) -> list[tuple[int, int, str]]:
    clauses: list[tuple[int, int, str]] = []
    for m in re.finditer(r"[^\n.!?;]+[.!?;]?", text or ""):
        chunk = m.group(0)
        trimmed = chunk.strip()
        if not trimmed:
            continue
        lead_ws = len(chunk) - len(chunk.lstrip())
        trail_ws = len(chunk) - len(chunk.rstrip())
        clauses.append((m.start() + lead_ws, m.end() - trail_ws, trimmed))
    return clauses


def _is_quote_negated_in_text(full_text: str, quote: str) -> bool:
    if not full_text or not quote:
        return False
    q_lower = quote.strip().lower()
    for _, _, clause in _split_clauses_with_spans(full_text):
        c_lower = clause.lower()
        idx = c_lower.find(q_lower)
        if idx != -1:
            prefix = clause[:idx]
            if _NEGATION_RE.search(prefix) or _NEGATION_RE.search(clause):
                # Ensure negation appears before or immediately around the referenced phrase
                neg_match = _NEGATION_RE.search(clause)
                if neg_match and neg_match.start() < idx + len(q_lower):
                    return True
    return False


def analyze_thread_followup(
    existing_brief: dict | None,
    previous_text: str,
    followup_text: str,
    use_ml: bool = True,
    domain_profile: str = "general",
) -> dict:
    """Compare a follow-up client message against an existing brief using quote-verified diffing."""
    prev_src = str(previous_text or "")
    fup_src = str(followup_text or "").strip()
    base_brief = existing_brief if isinstance(existing_brief, dict) else {}

    followup_brief = analyze_client_request(fup_src, use_ml=use_ml, domain_profile=domain_profile)
    if not fup_src:
        return {
            "diffedBrief": base_brief,
            "followupBrief": followup_brief,
            "contradictions": [],
            "scope_creep": [],
        }

    existing_confirmed = list(base_brief.get("confirmedRequirements") or [])
    if not existing_confirmed and prev_src.strip():
        existing_confirmed = analyze_client_request(prev_src, use_ml=use_ml, domain_profile=domain_profile)["confirmedRequirements"]

    # Pre-index existing confirmed facts with verified previous quotes
    indexed_prev: list[dict] = []
    for item in existing_confirmed:
        if not isinstance(item, dict):
            continue
        label_str = str(item.get("label") or "")
        stripped_label = re.sub(r"^(?:Feature|Project & client|Client / Business context|Pages / Scope|Timeline / Deadline|Budget / Pricing|Definition of Done|Content & Assets Owner):\s*", "", label_str, flags=re.IGNORECASE).strip()
        snapped_prev = _snap_verified(prev_src, item.get("exactQuote"), stripped_label, label_str)
        indexed_prev.append(
            {
                "item": item,
                "pillarId": _infer_pillar_id(item),
                "label": label_str or (snapped_prev or ""),
                "prev_quote": snapped_prev,
                "topic_key": _canonical_topic_key(item),
                "keywords": _extract_keywords(f"{label_str} {snapped_prev or ''}"),
            }
        )

    contradictions: list[dict] = []
    scope_creep: list[dict] = []
    seen_contradiction_keys: set[tuple[str, str, str]] = set()
    used_new_quotes_in_contradictions: set[str] = set()

    def add_contradiction(
        pillar_id: str | None,
        prev_entry: dict,
        new_claim: str,
        new_quote_cand: str,
        severity: str = "medium",
        deliverable_text: str | None = None,
    ) -> bool:
        prev_quote = _snap_verified(prev_src, prev_entry.get("prev_quote"), prev_entry.get("label"))
        new_quote = _snap_verified(fup_src, new_quote_cand)
        if not prev_quote or not new_quote:
            return False
        dedup_key = (_pillar_name(pillar_id), prev_quote.lower(), new_quote.lower())
        if dedup_key in seen_contradiction_keys:
            return False
        seen_contradiction_keys.add(dedup_key)
        used_new_quotes_in_contradictions.add(new_quote.lower())
        contradictions.append(
            {
                "id": next_id("diffc"),
                "pillar": _pillar_name(pillar_id),
                "pillarId": pillar_id or "scope",
                "previous_fact": prev_entry["label"],
                "previous_quote": prev_quote,
                "new_claim": new_claim,
                "new_quote": new_quote,
                "severity": severity,
                "targetConfirmedId": prev_entry["item"].get("id"),
                "deliverableText": deliverable_text,
            }
        )
        return True

    # 1. Explicit removal / cancellation / replacement contradictions from follow-up clauses
    for _, _, clause in _split_clauses_with_spans(fup_src):
        if not _NEGATION_RE.search(clause):
            continue
        clause_kws = _extract_keywords(clause)
        for prev_entry in indexed_prev:
            if not prev_entry["prev_quote"]:
                continue
            prev_q_lower = prev_entry["prev_quote"].lower()
            overlap = clause_kws & prev_entry["keywords"]
            phrase_hit = len(prev_q_lower) >= 4 and prev_q_lower in clause.lower()
            if phrase_hit or len(overlap) >= 2 or (
                prev_entry["pillarId"] in {"features-functionality", "pages-scope"} and len(overlap) >= 1 and any(len(w) >= 5 for w in overlap)
            ):
                add_contradiction(
                    prev_entry["pillarId"],
                    prev_entry,
                    f"Follow-up removes or replaces: {prev_entry['label']}",
                    clause,
                    severity="high",
                    deliverable_text=None,
                )

    # 2. Pillar-by-pillar value conflicts for confirmed follow-up findings
    fup_confirmed = followup_brief.get("confirmedRequirements") or []
    for f_item in fup_confirmed:
        f_quote = _snap_verified(fup_src, f_item.get("exactQuote"))
        if not f_quote:
            continue
        f_pillar = _infer_pillar_id(f_item)

        if f_pillar == "budget-pricing":
            new_vals = _extract_money_values(f_quote)
            for prev_entry in indexed_prev:
                if prev_entry["pillarId"] != "budget-pricing" or not prev_entry["prev_quote"]:
                    continue
                prev_vals = _extract_money_values(prev_entry["prev_quote"])
                if prev_vals and new_vals and prev_vals != new_vals:
                    add_contradiction(
                        "budget-pricing",
                        prev_entry,
                        f"Budget updated to {f_quote}",
                        f_quote,
                        severity="high",
                    )

        elif f_pillar == "timeline-deadline":
            new_mile, new_tokens = _extract_timeline_signature(f_quote)
            for prev_entry in indexed_prev:
                if prev_entry["pillarId"] != "timeline-deadline" or not prev_entry["prev_quote"]:
                    continue
                prev_mile, prev_tokens = _extract_timeline_signature(prev_entry["prev_quote"])
                compatible_mile = new_mile == prev_mile or new_mile == "general" or prev_mile == "general"
                if compatible_mile and prev_tokens and new_tokens and prev_tokens != new_tokens:
                    add_contradiction(
                        "timeline-deadline",
                        prev_entry,
                        f"Timeline shifted to {f_quote}",
                        f_quote,
                        severity="high",
                    )

        elif f_pillar == "pages-scope":
            new_count = _extract_page_count(f_quote)
            if new_count is not None:
                for prev_entry in indexed_prev:
                    if prev_entry["pillarId"] != "pages-scope" or not prev_entry["prev_quote"]:
                        continue
                    prev_count = _extract_page_count(prev_entry["prev_quote"])
                    if prev_count is not None and prev_count != new_count:
                        add_contradiction(
                            "pages-scope",
                            prev_entry,
                            f"Page scope changed from {prev_count} to {new_count} pages ({f_quote})",
                            f_quote,
                            severity="high",
                            deliverable_text=f_item.get("deliverableText"),
                        )

        elif f_pillar == "definition-of-done":
            new_hosts = {h for h in _HOSTING_PLATFORMS if re.search(rf"\b{re.escape(h)}\b", f_quote, re.IGNORECASE)}
            if new_hosts:
                for prev_entry in indexed_prev:
                    if prev_entry["pillarId"] != "definition-of-done" or not prev_entry["prev_quote"]:
                        continue
                    prev_hosts = {h for h in _HOSTING_PLATFORMS if re.search(rf"\b{re.escape(h)}\b", prev_entry["prev_quote"], re.IGNORECASE)}
                    if prev_hosts and new_hosts != prev_hosts:
                        add_contradiction(
                            "definition-of-done",
                            prev_entry,
                            f"Deployment/hosting target changed to {', '.join(sorted(new_hosts))}",
                            f_quote,
                            severity="medium",
                            deliverable_text=f_item.get("deliverableText"),
                        )

    # 3. Hosting/platform contradictions when follow-up sentence wasn't caught by DoD patterns
    for _, _, clause in _split_clauses_with_spans(fup_src):
        clause_hosts = {h for h in _HOSTING_PLATFORMS if re.search(rf"\b{re.escape(h)}\b", clause, re.IGNORECASE)}
        if not clause_hosts:
            continue
        deploy_span = re.search(r"\bdeployed\s+to\s+[^.,;\n]+", clause, re.IGNORECASE)
        host_quote_cand = deploy_span.group(0) if deploy_span else next(iter(sorted(clause_hosts)))
        for prev_entry in indexed_prev:
            if not prev_entry["prev_quote"]:
                continue
            prev_hosts = {h for h in _HOSTING_PLATFORMS if re.search(rf"\b{re.escape(h)}\b", prev_entry["prev_quote"], re.IGNORECASE)}
            if prev_hosts and clause_hosts != prev_hosts:
                already_dod = any(
                    c["pillarId"] == "definition-of-done" and c["previous_quote"].lower() == prev_entry["prev_quote"].lower()
                    for c in contradictions
                )
                if not already_dod:
                    add_contradiction(
                        "definition-of-done",
                        prev_entry,
                        f"Platform/hosting changed to {', '.join(sorted(clause_hosts)).title()}",
                        host_quote_cand,
                        severity="medium",
                    )

    # 4. Content & Assets ownership flips
    for _, _, clause in _split_clauses_with_spans(fup_src):
        if re.search(r"\b(?:you|your\s+team|agency|freelancer)\s+(?:will\s+)?(?:write|create|supply|provide|draft|source)\s+[^.\n]*(?:copy|text|content|photos|images|assets)", clause, re.IGNORECASE):
            for prev_entry in indexed_prev:
                if prev_entry["pillarId"] == "content-assets" and prev_entry["prev_quote"]:
                    add_contradiction(
                        "content-assets",
                        prev_entry,
                        f"Content responsibility shifted: {clause}",
                        clause,
                        severity="medium",
                    )

    # 5. Scope Creep detection: net-new features, pages, deliverables, or acceptance criteria absent in existing_brief
    existing_topic_keys = {entry["topic_key"] for entry in indexed_prev}
    existing_keywords_union = set().union(*(entry["keywords"] for entry in indexed_prev)) if indexed_prev else set()
    existing_deliverable_texts = " ".join(str(d.get("text") or "") for d in (base_brief.get("deliverables") or [])).lower()

    seen_creep_keys: set[str] = set()
    for f_item in fup_confirmed:
        f_quote = _snap_verified(fup_src, f_item.get("exactQuote"))
        if not f_quote:
            continue
        if _is_quote_negated_in_text(fup_src, f_quote):
            continue

        f_pillar = _infer_pillar_id(f_item)
        if f_quote.lower() in used_new_quotes_in_contradictions:
            continue
        if any(
            c.get("pillarId") == f_pillar
            and (f_quote.lower() in c["new_quote"].lower() or c["new_quote"].lower() in f_quote.lower())
            for c in contradictions
        ):
            continue

        if f_pillar not in {"features-functionality", "pages-scope", "definition-of-done", "content-assets"} and not f_item.get("deliverableText"):
            continue

        topic_key = _canonical_topic_key(f_item)
        if topic_key in existing_topic_keys or topic_key in seen_creep_keys:
            continue

        f_kws = _extract_keywords(f"{f_item.get('label') or ''} {f_quote}")
        # Skip if quote itself already exists verbatim in previous_text or existing deliverables cover all keywords
        if is_quote_verified(prev_src, f_quote):
            continue
        if f_pillar == "pages-scope" and _extract_page_count(f_quote) is not None:
            # Pure page-count conflicts are already handled under contradictions
            if any(entry["pillarId"] == "pages-scope" and _extract_page_count(entry["prev_quote"] or "") is not None for entry in indexed_prev):
                continue
        if f_kws and f_kws <= existing_keywords_union and existing_deliverable_texts and all(k in existing_deliverable_texts for k in f_kws):
            continue

        seen_creep_keys.add(topic_key)
        scope_creep.append(
            {
                "id": next_id("creep"),
                "pillar": _pillar_name(f_pillar),
                "pillarId": f_pillar or "features-functionality",
                "item": str(f_item.get("deliverableText") or f_item.get("label") or f_quote),
                "new_quote": f_quote,
                "deliverableText": f_item.get("deliverableText") or str(f_item.get("label") or f_quote),
            }
        )

    return {
        "diffedBrief": base_brief,
        "followupBrief": followup_brief,
        "contradictions": contradictions,
        "scope_creep": scope_creep,
    }
