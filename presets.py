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
    {
        "id": "saas-b2b-portal",
        "label": "B2B SaaS Portal",
        "description": "Web/SaaS app with multi-tenant RBAC, Google OAuth, Stripe billing, and Playwright CI/CD.",
        "text": (
            "Project: Multi-tenant B2B Analytics SaaS for MetricPulse.\n"
            "Pages / Scope: 4 main screens: Login, Analytics Dashboard, Team Permissions, and Billing Settings.\n"
            "Features / Functionality: Role-based access control for admins and viewers, Google OAuth login, webhook alerts, and Stripe subscription billing.\n"
            "Timeline / Deadline: Kickoff June 1, 2026 with beta release July 15, 2026.\n"
            "Budget / Pricing: Allocated $14,000 USD for Phase 1.\n"
            "Definition of Done: Automated Playwright E2E checks passing in GitHub Actions and deployed to AWS."
        ),
    },
    {
        "id": "mobile-fitness-app",
        "label": "Mobile Fitness App",
        "description": "iOS & Android React Native brief testing mobile platforms, push alerts, and offline sync.",
        "text": (
            "Hi! We are building a mobile fitness app for iOS and Android in React Native.\n"
            "4 core tabs: Today, Exercise Library, Workout Player, and Profile.\n"
            "Users need offline mode caching for workouts and push notifications for daily reminders.\n"
            "Our trainer team will supply all workout video clips and brand assets by August 5, 2026.\n"
            "TestFlight beta due September 10, 2026; App Store and Google Play release October 1, 2026.\n"
            "Fixed budget of $16,500 USD."
        ),
    },
    {
        "id": "ui-ux-figma-kit",
        "label": "UI/UX Figma Redesign",
        "description": "Design-focused brief with Figma prototype, responsive breakpoints, and revision rounds.",
        "text": (
            "Project: E-commerce UI/UX Redesign for Atelier Bloom.\n"
            "Deliverables include an interactive prototype in Figma covering Desktop 1440px, Tablet 768px, and Mobile 375px breakpoints plus a reusable component library.\n"
            "Client will share our brand guidelines and product photography by May 18, 2026.\n"
            "Includes 2 rounds of revisions with final Figma handoff due June 19, 2026.\n"
            "Budget cap is $5,800 USD."
        ),
    },
    {
        "id": "ecommerce-black-friday",
        "label": "Shopify Rush Promo",
        "description": "Urgent e-commerce request mixing concrete cart needs with loose deadline & pricing wording.",
        "text": (
            "Hey team! Need a Shopify storefront with home page, collections, shopping cart, and Stripe payments checkout.\n"
            "Can we also add newsletter signup and maybe something cool with animations?\n"
            "Need costs super affordable and want this live ASAP before our Black Friday promo starts!"
        ),
    },
    {
        "id": "telehealth-clinic",
        "label": "Telehealth Intake",
        "description": "Clinic web portal covering patient forms, SMS booking alerts, and HIPAA/WCAG criteria.",
        "text": (
            "Project: Telehealth Patient Portal for Harbor Care Clinic.\n"
            "Pages / Scope: 5 pages total — Home, Doctors, Intake Form, Waiting Room, and Contact.\n"
            "Features / Functionality: Booking calendar, user accounts, and SMS appointment reminders.\n"
            "Content & Assets Owner: Clinical director will provide all medical copy and doctor headshots by July 1, 2026.\n"
            "Timeline / Deadline: Launch August 14, 2026.\n"
            "Budget / Pricing: Approved budget of $18,500 USD.\n"
            "Definition of Done: Deployed to Vercel and verified for WCAG 2.1 AA accessibility."
        ),
    },
    {
        "id": "deferred-scope-trap",
        "label": "Deferred Scope Trap",
        "description": "High-risk client message deferring copy, budget, and launch dates until 'later'.",
        "text": (
            "Building a sleek B2B portal with user logins and an admin dashboard.\n"
            "We'll figure out the copy and images later once kickoff starts.\n"
            "Budget TBD once we see your rough estimate, and let's play the deadline by ear after week 1.\n"
            "Just keep everything super simple and intuitive!"
        ),
    },
]
