"""Sample client request presets for BriefReady."""

SAMPLE_PRESETS = [
    {
        "id": "vague-1-liner",
        "label": "Vague 1-Liner",
        "description": "Minimal request packed with subjective modifiers and zero project parameters.",
        "text": "Build a modern website quickly for my bakery.",
    },
    {
        "id": "contradictory",
        "label": "Contradictory",
        "description": "Claims to want a simple 1-page site while requesting complex multi-view features.",
        "text": "Keep it super simple, just a 1-page site with user logins, a booking calendar, Stripe payments, and a blog.",
    },
    {
        "id": "messy-chat",
        "label": "Messy Chat",
        "description": "Multi-line WhatsApp message mixing concrete facts, vague modifiers, and missing owners.",
        "text": (
            "Hey! Need a clean landing page + contact form for our dental clinic in Austin.\n"
            "Patients should be able to see our 4 services and clinic hours.\n"
            "Also maybe something affordable & mobile-friendly? Need it live ASAP before our promo starts.\n"
            "Let me know what u think!!"
        ),
    },
    {
        "id": "detailed-spec",
        "label": "Detailed Spec",
        "description": "Complete spec answering all 6 pillars to verify zero false-positive flags.",
        "text": (
            "Project: Portfolio & Booking Website for Studio North (architecture firm).\n"
            "Pages / Scope: 4 pages total — Home, Projects Gallery, About Us, and Contact.\n"
            "Features / Functionality: Filterable project gallery by category (Residential, Commercial) and a contact inquiry form that emails submissions to hello@studionorth.example.\n"
            "Content & Assets Owner: Client (Studio North) will provide all project photos, copy, logo SVG, and brand colors by May 10, 2026.\n"
            "Timeline / Deadline: Kickoff May 12, 2026; staging review May 26, 2026; final launch on June 2, 2026.\n"
            "Budget / Pricing: Fixed budget of $4,500 USD (50% deposit upfront, 50% upon launch).\n"
            "Definition of Done: Approved staging build deployed to Vercel on studionorth.com, all 4 pages tested on desktop Chrome and iOS Safari, and contact form verified delivering to hello@studionorth.example."
        ),
    },
]
