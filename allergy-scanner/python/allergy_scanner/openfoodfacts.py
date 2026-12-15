"""Product lookup through the free Open Food Facts database (https://world.openfoodfacts.org)."""
from __future__ import annotations

import json
import urllib.request
from urllib.error import HTTPError, URLError

from .engine import Product

API = "https://world.openfoodfacts.org/api/v2/product/{code}.json?fields=" + ",".join(
    ["product_name", "brands", "ingredients_text", "ingredients_text_en", "allergens_tags", "traces_tags",
     "image_front_small_url"])
USER_AGENT = "AllergyScanner/1.0 (python)"


class LookupError_(Exception):
    pass


def product_from_off(code: str, data: dict) -> Product | None:
    if data.get("status") != 1 or "product" not in data:
        return None
    p = data["product"]
    return Product(
        barcode=code,
        name=p.get("product_name") or "Unnamed product",
        brand=p.get("brands") or "",
        ingredients_text=p.get("ingredients_text_en") or p.get("ingredients_text") or "",
        allergens_tags=p.get("allergens_tags") or [],
        traces_tags=p.get("traces_tags") or [],
        image_url=p.get("image_front_small_url") or "",
    )


def lookup(code: str, timeout: float = 10) -> Product | None:
    req = urllib.request.Request(API.format(code=code), headers={"User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return product_from_off(code, json.load(r))
    except HTTPError as e:
        if e.code == 404:
            return None
        raise LookupError_(f"Lookup failed (HTTP {e.code})") from e
    except URLError as e:
        raise LookupError_(f"No connection to Open Food Facts: {e.reason}") from e
