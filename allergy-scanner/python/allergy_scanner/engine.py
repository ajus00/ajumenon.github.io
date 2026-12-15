"""Allergen detection engine.

The same rules are implemented in the web app (web/index.html) and the iPhone app
(ios/AllergyScanner/AllergenEngine.swift), all driven by shared/allergens.json.
"""
from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Iterable

DATA = json.loads((Path(__file__).with_name("allergens.json")).read_text(encoding="utf-8"))
ALLERGENS: dict[str, dict] = {a["id"]: a for a in DATA["allergens"]}
TRACE_MARKERS: list[str] = DATA["trace_markers"]

SEVERITIES = ("mild", "moderate", "severe")

# Result levels, worst first
DANGER, CAUTION, UNKNOWN, SAFE = "danger", "caution", "unknown", "safe"


@dataclass
class Product:
    barcode: str = ""
    name: str = ""
    brand: str = ""
    ingredients_text: str = ""
    allergens_tags: list[str] = field(default_factory=list)
    traces_tags: list[str] = field(default_factory=list)
    image_url: str = ""

    @property
    def has_data(self) -> bool:
        return bool(self.ingredients_text.strip() or self.allergens_tags or self.traces_tags)


@dataclass
class Finding:
    allergen: str          # allergen id, or "custom:<term>"
    name: str
    severity: str
    kind: str              # "contains" or "may_contain"
    evidence: list[str]    # matched words / tags


@dataclass
class Result:
    status: str
    findings: list[Finding]
    message: str


def _norm(text: str) -> str:
    text = text.lower().replace("_", " ")
    return re.sub(r"\s+", " ", text)


def split_traces(text: str) -> tuple[str, str]:
    """Split ingredient text into (main ingredients, 'may contain' statement)."""
    t = _norm(text)
    first = min((i for i in (t.find(m) for m in TRACE_MARKERS) if i >= 0), default=-1)
    if first < 0:
        return t, ""
    return t[:first], t[first:]


def _pattern(word: str) -> re.Pattern:
    return re.compile(r"(^|[^a-z])" + re.escape(word) + r"(?![a-z])")


def find_keywords(text: str, keywords: Iterable[str], exclude: Iterable[str] = ()) -> list[str]:
    """Whole-word keyword search after blanking out excluded phrases."""
    for ex in sorted(exclude, key=len, reverse=True):
        text = _pattern(ex).sub(lambda m: m.group(1) + " " * len(ex), text)
    hits = []
    for kw in keywords:
        if _pattern(kw).search(text) and kw not in hits:
            hits.append(kw)
    return hits


def definition_for(allergen: str) -> dict:
    """Built-in allergen, or a custom one ('custom:kiwi') matched by its own name."""
    if allergen in ALLERGENS:
        return ALLERGENS[allergen]
    term = allergen.split(":", 1)[-1].strip().lower()
    kws = [term] + ([term + "s"] if not term.endswith("s") else [])
    return {"id": allergen, "name": term.capitalize(), "off_tags": ["en:" + term.replace(" ", "-")],
            "keywords": kws, "exclude": []}


def analyze(product: Product, profile_allergens: dict[str, str]) -> Result:
    """Check a product against {allergen_id: severity}."""
    if not profile_allergens:
        return Result(UNKNOWN, [], "Your profile has no allergies yet. Add some first.")
    if not product.has_data:
        return Result(UNKNOWN, [], "No ingredient or allergen information for this product. Read the label.")

    main, traces = split_traces(product.ingredients_text)
    a_tags = {t.lower() for t in product.allergens_tags}
    t_tags = {t.lower() for t in product.traces_tags}
    findings: list[Finding] = []

    for aid, severity in profile_allergens.items():
        d = definition_for(aid)
        tag_hit = [t for t in d["off_tags"] if t in a_tags]
        word_hit = find_keywords(main, d["keywords"], d["exclude"])
        if tag_hit or word_hit:
            findings.append(Finding(aid, d["name"], severity, "contains", tag_hit + word_hit))
            continue
        ttag_hit = [t for t in d["off_tags"] if t in t_tags]
        tword_hit = find_keywords(traces, d["keywords"], d["exclude"])
        if ttag_hit or tword_hit:
            findings.append(Finding(aid, d["name"], severity, "may_contain", ttag_hit + tword_hit))

    contains = [f for f in findings if f.kind == "contains"]
    severe_traces = [f for f in findings if f.kind == "may_contain" and f.severity == "severe"]
    if contains or severe_traces:
        parts = []
        if contains:
            parts.append("Contains " + ", ".join(f.name for f in contains) + ".")
        if severe_traces:
            parts.append("May contain " + ", ".join(f.name for f in severe_traces) + " (marked severe).")
        return Result(DANGER, findings, "Do not eat. " + " ".join(parts))
    if findings:
        return Result(CAUTION, findings, "Caution. May contain " + ", ".join(f.name for f in findings) + ".")
    if not product.ingredients_text.strip():
        return Result(UNKNOWN, [], "No listed allergens match, but the ingredient list is missing. Check the label.")
    return Result(SAFE, [], "No matching allergens found. Always double-check the label.")


def barcode_from_scan(data: str) -> str | None:
    """Get a product barcode from a scanned barcode or QR code.

    Handles plain EAN/UPC digits and GS1 Digital Link QR codes (https://.../01/<GTIN>...).
    """
    s = data.strip()
    if re.fullmatch(r"\d{8}|\d{12,14}", s):
        return s
    m = re.search(r"/01/(\d{8,14})", s) or re.search(r"\(01\)(\d{14})", s)
    if m:
        gtin = m.group(1)
        if len(gtin) == 14 and gtin.startswith("0"):
            gtin = gtin[1:]
        return gtin
    return None
