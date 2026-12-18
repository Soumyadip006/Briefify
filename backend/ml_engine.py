"""Self-contained Hybrid ML Brain for BriefReady.

Combines:
1. L2-regularized Multinomial Softmax classifier (trained via Adam + cosine LR decay)
2. Associative Cosine Prototype Memory (class centroids over TF-IDF space)
3. Structural + Deferred-Decision Trap signals

Loads pre-trained weights from brief_brain.npz + brief_brain_meta.json when available,
or trains automatically from training_data.py in milliseconds.
All extracted spans remain strictly bound to verbatim quote verification.
"""

from __future__ import annotations

import json
import math
import os
import re
import sys
import threading
from collections import Counter
from datetime import datetime, timezone

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

from training_data import TRAINING_CORPUS
from security import (
    contains_high_entropy_secret,
    has_attack_payload,
    redact_secrets,
    restrict_file_permissions,
    sanitize_plain_text,
)

try:
    import numpy as np
    HAS_NUMPY = True
except ImportError:
    np = None
    HAS_NUMPY = False

BRAIN_WEIGHTS_PATH = os.path.join(BASE_DIR, "brief_brain.npz")
BRAIN_META_PATH = os.path.join(BASE_DIR, "brief_brain_meta.json")
LEARNED_MEMORY_PATH = os.path.join(BASE_DIR, "learned_memory.json")
MAX_LEARNED_EXAMPLES = 500
_TRAIN_LOCK = threading.Lock()

CLASSES = [
    "pages-scope",
    "features-functionality",
    "content-assets",
    "timeline-deadline",
    "budget-pricing",
    "definition-of-done",
    "unclear-ambiguous",
    "conversational-filler",
]

_VAGUE_SIGNAL_RE = re.compile(
    r"\b(?:modern|clean|simple|super\s+simple|quickly|fast|asap|soon|affordable|cheap|"
    r"not\s+too\s+(?:expensive|pricey)|reasonable|maybe|etc|cool|nice|sleek|futuristic|"
    r"pop|wow\s+factor|standard\s+stuff|like\s+that|intuitive|user-friendly|mobile-friendly|"
    r"lightweight|scalable|seo-friendly|premium|luxury|viral|snappy|effortless|elevated|"
    r"bells\s+and\s+whistles|apple-like)\b",
    re.IGNORECASE,
)

_DEFERRED_TRAP_RE = re.compile(
    r"\b(?:tbd|figure\s+(?:it\s+|them\s+)?out\s+later|haven'?t\s+decided|up\s+in\s+the\s+air|"
    r"play\s+(?:it|the\s+deadline)\s+by\s+ear|open\s+to\s+(?:your\s+)?ideas|whatever\s+(?:works|makes\s+sense)|"
    r"depends\s+on\s+what\s+you\s+quote|pretty\s+open|flexible\s+depending|not\s+sure\s+about\s+exact)\b",
    re.IGNORECASE,
)

_CURRENCY_RE = re.compile(r"[$€£]\s?\d|\b\d+(?:\.\d+)?\s*(?:k|USD|EUR|GBP|CAD|AUD)\b", re.IGNORECASE)
_DATE_RE = re.compile(
    r"\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2}|\bQ[1-4]\s+\d{4}\b|"
    r"\b\d+\s+(?:business\s+|calendar\s+)?(?:days?|weeks?|months?)\b|\b\d{4}-\d{2}-\d{2}\b|"
    r"\b\d{1,2}/\d{1,2}/\d{2,4}\b|\bby\s+(?:Monday|Tuesday|Wednesday|Thursday|Friday)\b",
    re.IGNORECASE,
)
_PAGE_RE = re.compile(
    r"\b(?:\d+[- ]page|\d+\s+(?:main\s+|core\s+)?(?:pages?|screens?|views?|sections?|routes?|tabs?)|"
    r"landing\s+page|pages?:|screens?:|views?:|microsite)\b",
    re.IGNORECASE,
)
_ACTION_RE = re.compile(
    r"\b(?:export|approve|review|sync|upload|download|filter|search|notify|track|manage|"
    r"schedule|book|pay|integrate|login|auth|checkout|webhook|csv|pdf|oauth|rbac|sms|crm|"
    r"scanner|qr|docusign|stripe|hubspot|salesforce|mailchimp|calendly|zoom|signature|referral)\b",
    re.IGNORECASE,
)
_OWNER_RE = re.compile(
    r"\b(?:provide|supply|send|share|deliver|prepare|own|copy|photography|headshots|figma|"
    r"brand\s+(?:kit|guidelines|colors|book)|logo|illustrations|assets|wireframes|zeplin|seed\s+data)\b",
    re.IGNORECASE,
)
_DOD_RE = re.compile(
    r"\b(?:deploy|deployed|vercel|netlify|aws|fly\.io|render|cloudflare|wcag|lighthouse|"
    r"safari|chrome|firefox|ipad|audit|accessibility|ssl|ci/cd|e2e|playwright|pytest|"
    r"unit\s+tests|gdpr|walkthrough|backups|observatory|testflight|pagespeed|dkim|spf|"
    r"verified|cross-browser|horizontal\s+scroll|load\s+tested|cutover|sign-off|coverage|1password|robots\.txt|sitemap)\b",
    re.IGNORECASE,
)
_FILLER_RE = re.compile(
    r"^(?:hey|hi|hello|thanks|thank\s+you|best\s+regards|warm\s+regards|all\s+the\s+best|"
    r"cheers|talk\s+soon|speak\s+soon|let\s+me\s+know|hope\s+(?:you|this)|appreciate\s+your|"
    r"sorry\s+for|looking\s+forward|sent\s+from|good\s+morning|ping\s+me|happy\s+to\s+clarify|"
    r"just\s+following\s+up|does\s+that\s+make\s+sense|please\s+(?:advise|send\s+over)|excited\s+to\s+hear|have\s+a\s+great)\b",
    re.IGNORECASE,
)


def tokenize_features(text: str) -> list[str]:
    cleaned = re.sub(r"[^a-z0-9$€£/@+.'-]+", " ", text.lower()).strip()
    words = cleaned.split()
    feats: list[str] = []
    for i, w in enumerate(words):
        feats.append(f"w:{w}")
        if i + 1 < len(words):
            feats.append(f"bg:{w}_{words[i + 1]}")
    compact = re.sub(r"\s+", "_", cleaned)
    if len(compact) >= 4:
        for i in range(len(compact) - 3):
            feats.append(f"c4:{compact[i : i + 4]}")

    if _CURRENCY_RE.search(text):
        feats.extend(["sig:currency"] * 3)
    if _DATE_RE.search(text):
        feats.extend(["sig:date"] * 3)
    if _PAGE_RE.search(text):
        feats.extend(["sig:page"] * 3)
    if _ACTION_RE.search(text):
        feats.extend(["sig:action"] * 3)
    if _OWNER_RE.search(text):
        feats.extend(["sig:owner"] * 3)
    if _DOD_RE.search(text):
        feats.extend(["sig:dod"] * 3)
    if _VAGUE_SIGNAL_RE.search(text):
        feats.extend(["sig:vague"] * 3)
    if _DEFERRED_TRAP_RE.search(text):
        feats.extend(["sig:deferred"] * 4)
    if _FILLER_RE.search(text.strip()):
        feats.extend(["sig:filler"] * 3)
    return feats


class BriefMLClassifier:
    """Dual-Head Brain: Adam-trained Softmax + Associative Cosine Prototype Memory."""

    def __init__(
        self,
        corpus: list[tuple[str, str]] | None = None,
        load_saved: bool = True,
        weights: list[float] | None = None,
    ) -> None:
        self.classes = CLASSES
        self.class_to_idx = {c: i for i, c in enumerate(self.classes)}
        self.vocab: dict[str, int] = {}
        self.idf: list[float] = []
        self.weights = None
        self.bias = None
        self.prototypes = None
        self.exemplars_X = None
        self.exemplars_y = None
        self.exemplars_w = None
        self.meta: dict = {
            "corpusSize": len(corpus or TRAINING_CORPUS),
            "cvAccuracy": None,
            "macroF1": None,
            "classMargins": {},
            "loadedFromDisk": False,
        }

        if load_saved and corpus is None and HAS_NUMPY and os.path.exists(BRAIN_WEIGHTS_PATH) and os.path.exists(BRAIN_META_PATH):
            if self._load_brain():
                return

        self.fit(corpus or TRAINING_CORPUS, weights=weights)

    def _vectorize_batch(self, texts: list[str]):
        n_docs = len(texts)
        n_feats = len(self.vocab)
        X = np.zeros((n_docs, n_feats), dtype=np.float64)
        for row, text in enumerate(texts):
            counts = Counter(tokenize_features(text))
            for tok, cnt in counts.items():
                col = self.vocab.get(tok)
                if col is not None:
                    X[row, col] = (1.0 + math.log(cnt)) * self.idf[col]
            norm = np.linalg.norm(X[row])
            if norm > 0:
                X[row] /= norm
        return X

    def _compute_class_margins(self, X, y, W, b, P) -> dict[str, float]:
        if not HAS_NUMPY or X is None or y is None or len(X) == 0:
            return {}
        logits = X @ W + b
        logits -= np.max(logits, axis=1, keepdims=True)
        exp_l = np.exp(logits)
        s_probs = exp_l / np.sum(exp_l, axis=1, keepdims=True)

        p_scores = (X @ P.T) * 14.0
        p_scores -= np.max(p_scores, axis=1, keepdims=True)
        exp_p = np.exp(p_scores)
        p_probs = exp_p / np.sum(exp_p, axis=1, keepdims=True)

        blended = 0.74 * s_probs + 0.26 * p_probs
        sorted_p = np.sort(blended, axis=1)
        row_margins = sorted_p[:, -1] - sorted_p[:, -2]
        out: dict[str, float] = {}
        for c_idx, cls_name in enumerate(self.classes):
            mask = y == c_idx
            if np.any(mask):
                out[cls_name] = round(float(np.mean(row_margins[mask])), 4)
        return out

    def fit(self, corpus: list[tuple[str, str]], weights: list[float] | None = None) -> None:
        tokenized = [tokenize_features(text) for text, _ in corpus]
        doc_freq: Counter[str] = Counter()
        for feats in tokenized:
            doc_freq.update(set(feats))

        n_docs = len(corpus)
        sample_weights = [
            max(0.1, float(weights[i])) if (weights is not None and i < len(weights) and weights[i] is not None) else 1.0
            for i in range(n_docs)
        ]

        # Keep words/signals with df >= 1, and char 4-grams with df >= 2 to prevent noise bloat
        vocab_items = sorted(
            tok for tok, df in doc_freq.items() if (not tok.startswith("c4:") or df >= 2)
        )
        self.vocab = {tok: idx for idx, tok in enumerate(vocab_items)}
        n_feats = len(self.vocab)
        self.idf = [math.log((1 + n_docs) / (1 + doc_freq[tok])) + 1.0 for tok in vocab_items]

        if HAS_NUMPY:
            X = self._vectorize_batch([t for t, _ in corpus])
            y = np.array([self.class_to_idx[label] for _, label in corpus], dtype=np.int64)
            w_arr = np.array(sample_weights, dtype=np.float64)
            weight_sum = float(np.sum(w_arr)) or float(n_docs)
            n_classes = len(self.classes)
            Y_onehot = np.eye(n_classes)[y]

            # Head 1: Weighted L2-regularized Multinomial Softmax via Adam + Cosine LR Decay
            W = np.zeros((n_feats, n_classes), dtype=np.float64)
            b = np.zeros(n_classes, dtype=np.float64)
            mW, vW = np.zeros_like(W), np.zeros_like(W)
            mb, vb = np.zeros_like(b), np.zeros_like(b)
            beta1, beta2, eps = 0.9, 0.999, 1e-8
            epochs = 250
            base_lr = 0.09
            l2 = 0.00018

            for step in range(1, epochs + 1):
                lr = base_lr * 0.5 * (1.0 + math.cos(math.pi * step / epochs)) + 0.002
                logits = X @ W + b
                logits -= np.max(logits, axis=1, keepdims=True)
                exp_logits = np.exp(logits)
                probs = exp_logits / np.sum(exp_logits, axis=1, keepdims=True)
                diff = ((probs - Y_onehot) * w_arr[:, None]) / weight_sum

                gW = X.T @ diff + l2 * W
                gb = np.sum(diff, axis=0)

                mW = beta1 * mW + (1 - beta1) * gW
                vW = beta2 * vW + (1 - beta2) * (gW * gW)
                mb = beta1 * mb + (1 - beta1) * gb
                vb = beta2 * vb + (1 - beta2) * (gb * gb)

                mW_hat = mW / (1 - beta1 ** step)
                vW_hat = vW / (1 - beta2 ** step)
                mb_hat = mb / (1 - beta1 ** step)
                vb_hat = vb / (1 - beta2 ** step)

                W -= lr * mW_hat / (np.sqrt(vW_hat) + eps)
                b -= lr * mb_hat / (np.sqrt(vb_hat) + eps)

            # Head 2: Weighted Class Prototype Memory (L2-normalized class centroids)
            P = np.zeros((n_classes, n_feats), dtype=np.float64)
            for c_idx in range(n_classes):
                mask = y == c_idx
                if np.any(mask):
                    centroid = np.average(X[mask], axis=0, weights=w_arr[mask])
                    norm = np.linalg.norm(centroid)
                    if norm > 0:
                        P[c_idx] = centroid / norm

            self.weights = W
            self.bias = b
            self.prototypes = P
            self.exemplars_X = X
            self.exemplars_y = y
            self.exemplars_w = w_arr
            self.meta["corpusSize"] = n_docs
            self.meta["classMargins"] = self._compute_class_margins(X, y, W, b, P)
        else:
            n_classes = len(self.classes)
            centroids = [[0.0] * n_feats for _ in range(n_classes)]
            weight_totals = [0.0] * n_classes
            for idx_doc, (feats, (_, label)) in enumerate(zip(tokenized, corpus)):
                c_idx = self.class_to_idx[label]
                w_doc = sample_weights[idx_doc]
                weight_totals[c_idx] += w_doc
                tf = Counter(feats)
                vec = [0.0] * n_feats
                norm_sq = 0.0
                for tok, cnt in tf.items():
                    col = self.vocab.get(tok)
                    if col is not None:
                        val = (1.0 + math.log(cnt)) * self.idf[col]
                        vec[col] = val
                        norm_sq += val * val
                norm = math.sqrt(norm_sq) or 1.0
                for col, val in enumerate(vec):
                    if val:
                        centroids[c_idx][col] += (val / norm) * w_doc
            for c_idx in range(n_classes):
                cnt = weight_totals[c_idx] or 1.0
                centroids[c_idx] = [v / cnt for v in centroids[c_idx]]
            self.weights = centroids
            self.bias = [0.0] * n_classes
            self.prototypes = centroids
            self.meta["classMargins"] = {}

    def save_brain(self, cv_accuracy: float | None = None, macro_f1: float | None = None) -> None:
        if not HAS_NUMPY:
            return
        ex_w = (
            self.exemplars_w
            if self.exemplars_w is not None
            else np.ones(len(self.exemplars_y) if self.exemplars_y is not None else 0, dtype=np.float64)
        )
        np.savez_compressed(
            BRAIN_WEIGHTS_PATH,
            weights=self.weights,
            bias=self.bias,
            prototypes=self.prototypes,
            exemplars_X=self.exemplars_X,
            exemplars_y=self.exemplars_y,
            exemplars_w=ex_w,
            idf=np.array(self.idf, dtype=np.float64),
        )
        self.meta.update(
            {
                "corpusSize": self.meta.get("corpusSize", len(TRAINING_CORPUS)),
                "vocabSize": len(self.vocab),
                "cvAccuracy": round(cv_accuracy, 4) if cv_accuracy is not None else self.meta.get("cvAccuracy"),
                "macroF1": round(macro_f1, 4) if macro_f1 is not None else self.meta.get("macroF1"),
                "classMargins": self.meta.get("classMargins", {}),
                "classes": self.classes,
                "vocab": self.vocab,
            }
        )
        with open(BRAIN_META_PATH, "w", encoding="utf-8") as f:
            json.dump(self.meta, f)
        restrict_file_permissions(BRAIN_WEIGHTS_PATH)
        restrict_file_permissions(BRAIN_META_PATH)

    def _load_brain(self) -> bool:
        try:
            with open(BRAIN_META_PATH, "r", encoding="utf-8") as f:
                meta = json.load(f)
            if meta.get("classes") != self.classes:
                return False
            data = np.load(BRAIN_WEIGHTS_PATH)
            self.vocab = meta["vocab"]
            self.idf = data["idf"].tolist()
            self.weights = data["weights"]
            self.bias = data["bias"]
            self.prototypes = data["prototypes"]
            self.exemplars_X = data["exemplars_X"] if "exemplars_X" in data else None
            self.exemplars_y = data["exemplars_y"] if "exemplars_y" in data else None
            if "exemplars_w" in data:
                self.exemplars_w = data["exemplars_w"]
            elif self.exemplars_y is not None:
                self.exemplars_w = np.ones(len(self.exemplars_y), dtype=np.float64)
            else:
                self.exemplars_w = None

            class_margins = meta.get("classMargins")
            if not isinstance(class_margins, dict) or not class_margins:
                class_margins = self._compute_class_margins(
                    self.exemplars_X, self.exemplars_y, self.weights, self.bias, self.prototypes
                )
            self.meta = {
                "corpusSize": meta.get("corpusSize", len(TRAINING_CORPUS)),
                "vocabSize": meta.get("vocabSize", len(self.vocab)),
                "cvAccuracy": meta.get("cvAccuracy"),
                "macroF1": meta.get("macroF1"),
                "classMargins": class_margins,
                "loadedFromDisk": True,
            }
            return True
        except Exception:
            return False

    def predict(self, text: str) -> tuple[str, float, dict[str, float]]:
        counts = Counter(tokenize_features(text))

        if HAS_NUMPY:
            x = np.zeros(len(self.vocab), dtype=np.float64)
            for tok, cnt in counts.items():
                col = self.vocab.get(tok)
                if col is not None:
                    x[col] = (1.0 + math.log(cnt)) * self.idf[col]
            norm = np.linalg.norm(x)
            if norm > 0:
                x /= norm

            logits = x @ self.weights + self.bias
            logits -= np.max(logits)
            exp_l = np.exp(logits)
            softmax_probs = exp_l / np.sum(exp_l)

            proto_scores = (self.prototypes @ x) * 14.0
            proto_scores -= np.max(proto_scores)
            exp_p = np.exp(proto_scores)
            proto_probs = exp_p / np.sum(exp_p)

            if self.exemplars_X is not None and self.exemplars_y is not None and len(self.exemplars_X) > 0:
                sims = self.exemplars_X @ x
                if self.exemplars_w is not None and len(self.exemplars_w) == len(self.exemplars_X):
                    sims = sims * np.where(self.exemplars_w > 1.0, 1.05, 1.0)
                n_classes = len(self.classes)
                ex_scores = np.zeros(n_classes, dtype=np.float64)
                for c_idx in range(n_classes):
                    mask = self.exemplars_y == c_idx
                    if np.any(mask):
                        ex_scores[c_idx] = float(np.max(sims[mask])) * 14.0
                ex_scores -= np.max(ex_scores)
                exp_e = np.exp(ex_scores)
                ex_probs = exp_e / np.sum(exp_e)
                probs = 0.64 * softmax_probs + 0.18 * proto_probs + 0.18 * ex_probs
            else:
                probs = 0.74 * softmax_probs + 0.26 * proto_probs
            best_idx = int(np.argmax(probs))
            prob_map = {self.classes[i]: float(probs[i]) for i in range(len(self.classes))}
            return self.classes[best_idx], float(probs[best_idx]), prob_map

        vec: dict[int, float] = {}
        norm_sq = 0.0
        for tok, cnt in counts.items():
            col = self.vocab.get(tok)
            if col is not None:
                val = (1.0 + math.log(cnt)) * self.idf[col]
                vec[col] = val
                norm_sq += val * val
        norm = math.sqrt(norm_sq) or 1.0
        scores = []
        for c_idx in range(len(self.classes)):
            s = sum((val / norm) * self.weights[c_idx][col] for col, val in vec.items())
            scores.append(s * 6.0)
        m = max(scores)
        exps = [math.exp(s - m) for s in scores]
        total = sum(exps) or 1.0
        probs = [e / total for e in exps]
        best_idx = max(range(len(probs)), key=lambda i: probs[i])
        prob_map = {self.classes[i]: probs[i] for i in range(len(self.classes))}
        return self.classes[best_idx], probs[best_idx], prob_map


_MODEL_INSTANCE: BriefMLClassifier | None = None


def load_learned_memory() -> list[dict]:
    if not os.path.exists(LEARNED_MEMORY_PATH):
        return []
    try:
        with open(LEARNED_MEMORY_PATH, "r", encoding="utf-8") as f:
            data = json.load(f)
        if isinstance(data, list):
            normalized = []
            for x in data:
                if isinstance(x, dict) and x.get("text") and x.get("label") in CLASSES:
                    entry = dict(x)
                    entry["weight"] = float(x.get("weight", 1.0) or 1.0)
                    normalized.append(entry)
            return normalized
    except Exception:
        pass
    return []


def get_suppressed_filler_quotes() -> set[str]:
    """Return lowercase phrases explicitly marked by the user as conversational-filler."""
    return {
        entry["text"].strip().lower()
        for entry in load_learned_memory()
        if entry.get("label") == "conversational-filler"
    }


def _save_learned_memory(entries: list[dict]) -> None:
    trimmed = entries[-MAX_LEARNED_EXAMPLES:]
    with open(LEARNED_MEMORY_PATH, "w", encoding="utf-8") as f:
        json.dump(trimmed, f, indent=2)
    restrict_file_permissions(LEARNED_MEMORY_PATH)


def get_ml_model() -> BriefMLClassifier:
    global _MODEL_INSTANCE
    if _MODEL_INSTANCE is None:
        _MODEL_INSTANCE = BriefMLClassifier()
    return _MODEL_INSTANCE


def get_brain_info() -> dict:
    model = get_ml_model()
    learned = load_learned_memory()
    user_correction_count = sum(
        1
        for entry in learned
        if entry.get("source") in ("user_correction", "user-teach", "resolve-feedback")
        or float(entry.get("weight", 1.0)) > 1.0
    )
    return {
        "baseCorpusSize": len(TRAINING_CORPUS),
        "learnedCount": len(learned),
        "userCorrectionCount": user_correction_count,
        "corpusSize": model.meta.get("corpusSize", len(TRAINING_CORPUS) + len(learned)),
        "vocabSize": model.meta.get("vocabSize", len(model.vocab)),
        "cvAccuracy": model.meta.get("cvAccuracy"),
        "macroF1": model.meta.get("macroF1"),
        "classMargins": model.meta.get("classMargins", {}),
        "loadedFromDisk": model.meta.get("loadedFromDisk", False),
        "hasNumpy": HAS_NUMPY,
        "recentLearned": [
            {**entry, "text": redact_secrets(entry.get("text", ""))}
            for entry in learned[-6:][::-1]
        ],
    }


def learn_and_retrain(candidates: list[tuple]) -> dict:
    """Absorb validated new examples (or weighted user corrections) into memory and retrain."""
    global _MODEL_INSTANCE
    with _TRAIN_LOCK:
        learned = load_learned_memory()
        base_texts = {t.strip().lower() for t, _ in TRAINING_CORPUS}
        learned_by_key = {entry["text"].strip().lower(): idx for idx, entry in enumerate(learned)}

        added_items = []
        now_iso = datetime.now(timezone.utc).isoformat(timespec="seconds")

        for item in candidates[:50]:
            if not item or len(item) < 3:
                continue
            raw_text, label, source = item[0], item[1], item[2]
            raw_weight = item[3] if len(item) > 3 else None
            if label not in CLASSES:
                continue
            cleaned = sanitize_plain_text(raw_text, max_len=280)
            if len(cleaned) < 4 or len(cleaned) > 280:
                continue
            if contains_high_entropy_secret(cleaned) or has_attack_payload(cleaned):
                continue

            is_user_corr = source in ("user_correction", "user-teach")
            try:
                parsed_w = float(raw_weight) if raw_weight is not None else (2.0 if is_user_corr else 1.0)
                if not math.isfinite(parsed_w):
                    parsed_w = 2.0 if is_user_corr else 1.0
                weight = min(3.0, max(0.5, parsed_w))
            except (TypeError, ValueError):
                weight = 2.0 if is_user_corr else 1.0

            key = cleaned.lower()
            if key in learned_by_key:
                existing_idx = learned_by_key[key]
                existing_entry = learned[existing_idx]
                if not is_user_corr or (existing_entry.get("label") == label and float(existing_entry.get("weight", 1.0)) == weight):
                    continue
                updated = {
                    "text": cleaned,
                    "label": label,
                    "source": source,
                    "weight": weight,
                    "timestamp": now_iso,
                }
                learned[existing_idx] = updated
                added_items.append(updated)
                continue

            if key in base_texts and not is_user_corr:
                continue

            # Avoid poisoning concrete pillar classes during passive auto-learning; allow explicit user supervision
            if not is_user_corr and label not in ("unclear-ambiguous", "conversational-filler") and (
                _VAGUE_SIGNAL_RE.search(cleaned) or _DEFERRED_TRAP_RE.search(cleaned)
            ):
                continue

            entry = {
                "text": cleaned,
                "label": label,
                "source": source,
                "weight": weight,
                "timestamp": now_iso,
            }
            learned_by_key[key] = len(learned)
            learned.append(entry)
            added_items.append(entry)

        if not added_items:
            info = get_brain_info()
            info["added"] = 0
            info["addedItems"] = []
            return info

        _save_learned_memory(learned)
        combined_corpus = list(TRAINING_CORPUS) + [(e["text"], e["label"]) for e in learned]
        combined_weights = [1.0] * len(TRAINING_CORPUS) + [float(e.get("weight", 1.0)) for e in learned]

        prev_model = get_ml_model()
        cv_acc = prev_model.meta.get("cvAccuracy")
        macro_f1 = prev_model.meta.get("macroF1")

        new_model = BriefMLClassifier(corpus=combined_corpus, load_saved=False, weights=combined_weights)
        new_model.save_brain(cv_accuracy=cv_acc, macro_f1=macro_f1)
        new_model.meta["loadedFromDisk"] = True
        _MODEL_INSTANCE = new_model

        info = get_brain_info()
        info["added"] = len(added_items)
        info["addedItems"] = added_items
        return info


def auto_learn_from_analysis(brief_result: dict) -> dict:
    """Automatically extract high-precision new phrasing from user analysis and self-train."""
    candidates: list[tuple[str, str, str]] = []

    for item in brief_result.get("confirmedRequirements", []):
        quote = (item.get("exactQuote") or "").strip()
        pillar = item.get("pillar")
        ml_conf = item.get("mlConfidence")
        if not quote or pillar not in CLASSES or len(quote) < 10:
            continue
        if contains_high_entropy_secret(quote) or has_attack_payload(quote):
            continue
        # Learn from deterministic/Gemini discoveries or high-confidence ML discoveries
        if ml_conf is None or ml_conf >= 0.65:
            candidates.append((quote, pillar, "auto-prompt"))

    for item in brief_result.get("unclearWording", []):
        quote = (item.get("exactQuote") or "").strip()
        ml_conf = item.get("mlConfidence")
        category = item.get("category")
        if not quote or len(quote) < 10:
            continue
        if contains_high_entropy_secret(quote) or has_attack_payload(quote):
            continue
        if category == "Deferred Scope" or (ml_conf is not None and ml_conf >= 0.70):
            candidates.append((quote, "unclear-ambiguous", "auto-prompt"))

    if not candidates:
        info = get_brain_info()
        info["added"] = 0
        info["addedItems"] = []
        return info

    return learn_and_retrain(candidates)


def reset_learned_memory() -> dict:
    """Clear self-learned memory and restore the base 324-prompt trained brain."""
    global _MODEL_INSTANCE
    with _TRAIN_LOCK:
        if os.path.exists(LEARNED_MEMORY_PATH):
            os.remove(LEARNED_MEMORY_PATH)
        prev_model = get_ml_model()
        cv_acc = prev_model.meta.get("cvAccuracy")
        macro_f1 = prev_model.meta.get("macroF1")
        base_model = BriefMLClassifier(corpus=TRAINING_CORPUS, load_saved=False)
        base_model.save_brain(cv_accuracy=cv_acc, macro_f1=macro_f1)
        base_model.meta["loadedFromDisk"] = True
        _MODEL_INSTANCE = base_model
        return get_brain_info()


def split_candidate_clauses(input_text: str) -> list[tuple[int, int, str]]:
    """Split text into verbatim clause spans (start, end, text) preserving decimals, domains & emails."""
    clauses: list[tuple[int, int, str]] = []
    parts = re.finditer(r"(?:[^\n.;!?]|(?<=[A-Za-z0-9])\.(?=[a-z0-9]))+", input_text)
    for m in parts:
        raw = m.group(0)
        trimmed = raw.strip()
        if len(trimmed) < 6:
            continue
        lead_ws = len(raw) - len(raw.lstrip())
        start = m.start() + lead_ws
        end = start + len(trimmed)
        clauses.append((start, end, trimmed))
    return clauses


def _covered_fraction(start: int, end: int, spans: list[tuple[int, int]]) -> float:
    length = max(1, end - start)
    covered = 0
    for s, e in spans:
        ov_s = max(start, s)
        ov_e = min(end, e)
        if ov_e > ov_s:
            covered += ov_e - ov_s
    return covered / length


def ml_extract_supplementary_findings(
    input_text: str,
    existing_confirmed_spans: list[tuple[int, int]],
    existing_unclear_spans: list[tuple[int, int]],
) -> dict:
    """Use the trained Dual-Head ML Brain to classify uncovered clauses without fabricating quotes."""
    model = get_ml_model()
    raw_clauses = split_candidate_clauses(input_text)
    clauses: list[tuple[int, int, str]] = []
    for start, end, clause_text in raw_clauses:
        # Check if a long compound clause mixes two different ideas; if so, split safely at compound boundary
        if len(clause_text) > 55 and re.search(r"(?:,\s+and\s+|\s+and\s+(?:it|we|they|our|the)\s+)", clause_text, re.IGNORECASE):
            _, _, pmap = model.predict(clause_text)
            sp = sorted(pmap.values(), reverse=True)
            if (sp[0] - (sp[1] if len(sp) > 1 else 0.0)) < 0.22:
                last = 0
                for sep in re.finditer(r"(?:,\s+and\s+|\s+and\s+(?:it|we|they|our|the)\s+)", clause_text, re.IGNORECASE):
                    part = clause_text[last:sep.start()].strip(" ,;-")
                    if len(part) >= 10:
                        p_idx = input_text.find(part, start + last, end)
                        if p_idx != -1:
                            clauses.append((p_idx, p_idx + len(part), part))
                    last = sep.end()
                tail = clause_text[last:].strip(" ,;-")
                if len(tail) >= 10:
                    t_idx = input_text.find(tail, start + last, end)
                    if t_idx != -1:
                        clauses.append((t_idx, t_idx + len(tail), tail))
                continue
        clauses.append((start, end, clause_text))

    confirmed_additions = []
    unclear_additions = []

    for start, end, clause_text in clauses:
        if re.match(r"^(?:Project|Pages?\s*/?\s*Scope|Features|Content|Timeline|Budget|Definition)\b[^:]*:", clause_text, re.IGNORECASE):
            continue

        conf_cov = _covered_fraction(start, end, existing_confirmed_spans)
        unc_cov = _covered_fraction(start, end, existing_unclear_spans)

        if conf_cov >= 0.55 or unc_cov >= 0.45:
            continue

        sub_start, sub_end, sub_text = start, end, clause_text
        if conf_cov > 0:
            overlapping = [(s, e) for s, e in existing_confirmed_spans if not (e <= start or s >= end)]
            if overlapping:
                first_s, first_e = sorted(overlapping)[0]
                left_part = input_text[start:first_s].strip(" ,;-")
                right_part = input_text[first_e:end].strip(" ,;-")
                right_part = re.sub(r"^and\s+", "", right_part, flags=re.IGNORECASE).strip()
                if len(right_part) >= 12 and len(right_part) >= len(left_part):
                    idx = input_text.find(right_part, first_e, end)
                    if idx != -1:
                        sub_start, sub_end, sub_text = idx, idx + len(right_part), right_part
                elif len(left_part) >= 12:
                    idx = input_text.find(left_part, start, first_s)
                    if idx != -1:
                        sub_start, sub_end, sub_text = idx, idx + len(left_part), left_part

        pred_class, confidence, prob_map = model.predict(sub_text)
        sorted_probs = sorted(prob_map.values(), reverse=True)
        margin = sorted_probs[0] - (sorted_probs[1] if len(sorted_probs) > 1 else 0.0)

        if pred_class == "conversational-filler":
            continue

        has_vague_words = bool(_VAGUE_SIGNAL_RE.search(sub_text))
        is_deferred_trap = bool(_DEFERRED_TRAP_RE.search(sub_text))

        if pred_class == "unclear-ambiguous" or is_deferred_trap:
            if unc_cov == 0 and conf_cov == 0 and (is_deferred_trap or (confidence >= 0.50 and margin >= 0.18)):
                reason = (
                    f"ML Brain ({round(confidence * 100)}% confidence) detected a deferred or undecided requirement that cannot be treated as confirmed scope."
                    if is_deferred_trap
                    else f"ML Brain ({round(confidence * 100)}% confidence) detected subjective or unquantified scope phrasing."
                )
                unclear_additions.append(
                    {
                        "start": sub_start,
                        "end": sub_end,
                        "exactQuote": sub_text,
                        "reason": reason,
                        "question": f'Could you clarify "{sub_text}" with concrete, locked-in details?',
                        "category": "Deferred Scope" if is_deferred_trap else "ML Ambiguity",
                        "mlConfidence": round(confidence, 3),
                    }
                )
            continue

        if not has_vague_words and confidence >= 0.45 and margin >= 0.18:
            pillar_labels = {
                "pages-scope": ("Pages / Scope (ML)", f"Build {sub_text}"),
                "features-functionality": ("Feature (ML)", sub_text),
                "content-assets": ("Content & Assets Owner (ML)", f"Coordinate assets: {sub_text}"),
                "timeline-deadline": ("Timeline / Deadline (ML)", None),
                "budget-pricing": ("Budget / Pricing (ML)", None),
                "definition-of-done": ("Definition of Done (ML)", f"Verify launch criteria: {sub_text}"),
            }
            if pred_class in pillar_labels:
                label_prefix, deliv = pillar_labels[pred_class]
                confirmed_additions.append(
                    {
                        "start": sub_start,
                        "end": sub_end,
                        "label": f"{label_prefix}: {sub_text}",
                        "exactQuote": sub_text,
                        "pillar": pred_class,
                        "deliverableText": deliv,
                        "mlConfidence": round(confidence, 3),
                    }
                )

    return {
        "confirmedAdditions": confirmed_additions,
        "unclearAdditions": unclear_additions,
        "hasNumpy": HAS_NUMPY,
    }
