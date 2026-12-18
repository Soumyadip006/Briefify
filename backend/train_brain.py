"""Train, cross-validate, stress-test, and persist BriefReady's ML Brain."""

from __future__ import annotations

import os
import sys
from collections import defaultdict

_BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
if _BACKEND_DIR not in sys.path:
    sys.path.insert(0, _BACKEND_DIR)

from analyzer import analyze_client_request, calculate_clarity_score, is_quote_verified
from ml_engine import CLASSES, BriefMLClassifier, HAS_NUMPY
from presets import SAMPLE_PRESETS
from training_data import TRAINING_CORPUS


def run_stratified_kfold(k: int = 5) -> tuple[float, float]:
    buckets: dict[str, list[tuple[str, str]]] = defaultdict(list)
    for item in TRAINING_CORPUS:
        buckets[item[1]].append(item)

    folds: list[list[tuple[str, str]]] = [[] for _ in range(k)]
    for cls_items in buckets.values():
        for idx, item in enumerate(cls_items):
            folds[idx % k].append(item)

    confusion = {c: defaultdict(int) for c in CLASSES}
    total = 0
    correct = 0

    for fold_idx in range(k):
        val_set = folds[fold_idx]
        train_set = [x for i, f in enumerate(folds) if i != fold_idx for x in f]
        model = BriefMLClassifier(corpus=train_set, load_saved=False)

        for text, truth in val_set:
            pred, _, _ = model.predict(text)
            confusion[truth][pred] += 1
            total += 1
            if pred == truth:
                correct += 1

    acc = correct / max(1, total)
    f1_scores = []
    print(f"\n=== {k}-Fold Stratified Cross-Validation ({total} prompts) ===")
    print(f"{'Class':<25} {'Prec':>7} {'Rec':>7} {'F1':>7} {'Support':>8}")
    print("-" * 58)
    for cls in CLASSES:
        tp = confusion[cls][cls]
        fn = sum(confusion[cls].values()) - tp
        fp = sum(confusion[other][cls] for other in CLASSES if other != cls)
        prec = tp / (tp + fp) if (tp + fp) else 0.0
        rec = tp / (tp + fn) if (tp + fn) else 0.0
        f1 = (2 * prec * rec / (prec + rec)) if (prec + rec) else 0.0
        f1_scores.append(f1)
        support = tp + fn
        print(f"{cls:<25} {prec:>7.3f} {rec:>7.3f} {f1:>7.3f} {support:>8}")

    macro_f1 = sum(f1_scores) / len(f1_scores)
    print("-" * 58)
    print(f"Overall CV Accuracy: {acc * 100:.2f}% | Macro-F1: {macro_f1:.4f}")
    return acc, macro_f1


def run_held_out_stress_suite() -> None:
    print("\n=== Held-Out Real-World Multi-Sentence Stress Suite ===")
    scenarios = [
        {
            "name": "1. HR Internal Portal (Unseen)",
            "text": (
                "Hi team! We need an internal HR portal to approve PTO requests and export monthly payroll CSV reports. "
                "Sarah from marketing will send all copy and headshots by June 3. "
                "Make the layout pop with a futuristic vibe! "
                "Budget is $9,000 USD and it must pass WCAG 2.1 AA audit on Netlify."
            ),
            "expect_missing": {"pages-scope"},
            "expect_unclear_min": 1,
        },
        {
            "name": "2. SaaS MVP with Deferred Decisions Trap",
            "text": (
                "Building a B2B SaaS app with 3 screens: Login, Analytics Dashboard, and Billing Settings. "
                "Users authenticate via Google OAuth and pay via Stripe subscriptions. "
                "We'll figure out the copy and images later once we start. "
                "Budget TBD once we see your rough estimate. "
                "Let's play the deadline by ear after kickoff."
            ),
            "expect_missing": {"content-assets", "timeline-deadline", "budget-pricing", "definition-of-done"},
            "expect_unclear_min": 3,
        },
        {
            "name": "3. Complete Agency Spec (Zero False Positives)",
            "text": (
                "We need 5 pages: Home, Menu, Catering, Locations, and Contact. "
                "Customers book catering inquiries via a form emailing catering@bistro.example and filter menu items by dietary tag. "
                "Store manager will email PDF menus, hours, and interior photos by May 1. "
                "Soft launch on May 18, 2026 followed by public launch on May 25, 2026. "
                "Fixed budget of $3,800 USD with 50% upfront. "
                "Tested on desktop Chrome and iOS Safari and deployed to Vercel."
            ),
            "expect_missing": set(),
            "expect_unclear_min": 0,
        },
        {
            "name": "4. Vague Enterprise Pitch",
            "text": (
                "Hey there! Looking for something like Airbnb but simpler and cooler. "
                "Make it super fast and SEO-friendly with all the standard stuff. "
                "Keep costs super low since we are bootstrapping right now. "
                "Thanks again!"
            ),
            "expect_missing": {
                "pages-scope",
                "features-functionality",
                "content-assets",
                "timeline-deadline",
                "budget-pricing",
                "definition-of-done",
            },
            "expect_unclear_min": 3,
        },
        {
            "name": "5. Clinic Automation + HubSpot",
            "text": (
                "We need a 2-page microsite with a patient intake page and a confirmation page. "
                "Webhook integration sending new leads directly to HubSpot CRM. "
                "Clinical director reviews and supplies all medical service descriptions. "
                "Delivery timeline is 4 weeks from kickoff. "
                "Approved PO amount is $5,200 USD. "
                "No horizontal scroll at 375px mobile and deployed to Cloudflare Pages."
            ),
            "expect_missing": set(),
            "expect_unclear_min": 0,
        },
    ]

    for sc in scenarios:
        res = analyze_client_request(sc["text"], use_ml=True)
        conf = res["confirmedRequirements"]
        unc = res["unclearWording"]
        miss = res["missingDecisions"]
        qs = res["clientQuestions"]

        # Strict quote check on every single extracted item
        assert all(is_quote_verified(sc["text"], x["exactQuote"]) for x in conf), f"Unverified confirmed quote in {sc['name']}"
        assert all(is_quote_verified(sc["text"], x["exactQuote"]) for x in unc), f"Unverified unclear quote in {sc['name']}"
        assert len(qs) == len(unc) + len(miss), f"Question mismatch in {sc['name']}"

        actual_missing = {m["pillarId"] for m in miss}
        cl = calculate_clarity_score(len(conf), len(unc), len(miss))
        print(
            f"- {sc['name']}: {cl['score']}% | conf={len(conf)}, unc={len(unc)}, "
            f"missing={sorted(actual_missing)}"
        )
        assert actual_missing == sc["expect_missing"], (
            f"{sc['name']}: expected missing={sc['expect_missing']}, got={actual_missing}"
        )
        assert len(unc) >= sc["expect_unclear_min"], (
            f"{sc['name']}: expected >= {sc['expect_unclear_min']} unclear, got {len(unc)}"
        )

    print("\n=== Presets Regression Check ===")
    for p in SAMPLE_PRESETS:
        res = analyze_client_request(p["text"], use_ml=True)
        conf = res["confirmedRequirements"]
        unc = res["unclearWording"]
        miss = res["missingDecisions"]
        assert all(is_quote_verified(p["text"], x["exactQuote"]) for x in conf)
        assert all(is_quote_verified(p["text"], x["exactQuote"]) for x in unc)
        cl = calculate_clarity_score(len(conf), len(unc), len(miss))
        print(f"- {p['label']}: {cl['score']}% ({cl['label']}) | conf={len(conf)}, unc={len(unc)}, miss={len(miss)}")


def main() -> None:
    print(f"Training BriefReady ML Brain (corpus={len(TRAINING_CORPUS)}, numpy={HAS_NUMPY})...")
    cv_acc, macro_f1 = run_stratified_kfold(k=5)

    # Fit full model on all 324 examples and persist brain to disk
    full_model = BriefMLClassifier(corpus=TRAINING_CORPUS, load_saved=False)
    full_model.save_brain(cv_accuracy=cv_acc, macro_f1=macro_f1)
    print(f"\nSaved trained brain -> brief_brain.npz + brief_brain_meta.json (vocab={len(full_model.vocab)})")

    # Reload from disk and run full stress suite
    reloaded = BriefMLClassifier(load_saved=True)
    assert reloaded.meta.get("loadedFromDisk") is True
    run_held_out_stress_suite()
    print("\nALL TRAINING, BENCHMARK, AND STRESS TESTS PASSED PERFECTLY!")


if __name__ == "__main__":
    main()
