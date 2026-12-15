"""Profiles, scan history and product cache, saved as JSON in ~/.allergy_scanner/."""
from __future__ import annotations

import json
import time
from dataclasses import asdict
from pathlib import Path

from .engine import Product

HOME = Path.home() / ".allergy_scanner"


class Store:
    def __init__(self, root: Path = HOME):
        self.root = root
        root.mkdir(parents=True, exist_ok=True)
        self.path = root / "data.json"
        self.data = {"profiles": {}, "active": None, "history": [], "cache": {}}
        if self.path.exists():
            self.data.update(json.loads(self.path.read_text(encoding="utf-8")))

    def save(self):
        self.path.write_text(json.dumps(self.data, indent=2), encoding="utf-8")

    # profiles: {name: {"allergens": {id: severity}, "emergency": {...}}}
    @property
    def profiles(self) -> dict:
        return self.data["profiles"]

    @property
    def active(self) -> str | None:
        return self.data["active"]

    def set_active(self, name: str):
        self.data["active"] = name
        self.save()

    def upsert_profile(self, name: str, allergens: dict, emergency: dict | None = None):
        p = self.profiles.setdefault(name, {"allergens": {}, "emergency": {}})
        p["allergens"] = allergens
        if emergency is not None:
            p["emergency"] = emergency
        if not self.active:
            self.data["active"] = name
        self.save()

    def delete_profile(self, name: str):
        self.profiles.pop(name, None)
        if self.active == name:
            self.data["active"] = next(iter(self.profiles), None)
        self.save()

    def add_history(self, product: Product, profile: str, status: str):
        self.data["history"].insert(0, {"barcode": product.barcode, "name": product.name, "brand": product.brand,
                                        "profile": profile, "status": status, "time": int(time.time())})
        del self.data["history"][200:]
        self.save()

    def cache_product(self, p: Product):
        self.data["cache"][p.barcode] = asdict(p)
        self.save()

    def cached(self, code: str) -> Product | None:
        d = self.data["cache"].get(code)
        return Product(**d) if d else None
