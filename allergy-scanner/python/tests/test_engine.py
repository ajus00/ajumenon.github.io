from allergy_scanner.engine import Product, analyze, barcode_from_scan, split_traces, find_keywords, ALLERGENS
from allergy_scanner.openfoodfacts import product_from_off

NUTELLA_LIKE = Product(barcode="3017624010701", name="Hazelnut spread",
                       ingredients_text="Sugar, palm oil, hazelnuts 13%, skimmed milk powder 8.7%, fat-reduced cocoa, emulsifier: lecithins (soya), vanillin.",
                       allergens_tags=["en:milk", "en:nuts", "en:soybeans"])


def test_contains_from_tags_and_words():
    r = analyze(NUTELLA_LIKE, {"milk": "severe", "tree_nuts": "moderate"})
    assert r.status == "danger"
    assert {f.allergen for f in r.findings} == {"milk", "tree_nuts"}


def test_safe_when_no_match():
    r = analyze(NUTELLA_LIKE, {"fish": "severe", "sesame": "mild"})
    assert r.status == "safe"


def test_traces_caution_and_severe_escalation():
    p = Product(ingredients_text="Oats, sugar, salt. May contain traces of peanuts and sesame.")
    assert analyze(p, {"peanuts": "mild"}).status == "caution"
    assert analyze(p, {"peanuts": "severe"}).status == "danger"
    assert analyze(p, {"peanuts": "mild"}).findings[0].kind == "may_contain"


def test_off_traces_tags():
    p = Product(ingredients_text="Rice, salt", traces_tags=["en:eggs"])
    assert analyze(p, {"eggs": "moderate"}).status == "caution"


def test_false_friends_are_ignored():
    p = Product(ingredients_text="Sugar, cocoa butter, coconut milk, nutmeg, eggplant, buckwheat, peanut oil")
    r = analyze(p, {"milk": "severe", "tree_nuts": "severe", "eggs": "severe", "gluten": "severe"})
    assert r.status == "safe", r.findings
    # but peanuts must still be caught
    assert analyze(p, {"peanuts": "severe"}).status == "danger"


def test_synonyms():
    p = Product(ingredients_text="Sodium caseinate, albumen, tahini, semolina")
    r = analyze(p, {"milk": "mild", "eggs": "mild", "sesame": "mild", "gluten": "mild"})
    assert len([f for f in r.findings if f.kind == "contains"]) == 4


def test_custom_allergen():
    p = Product(ingredients_text="Apple, kiwis, banana")
    assert analyze(p, {"custom:kiwi": "severe"}).status == "danger"
    assert analyze(p, {"custom:mango": "severe"}).status == "safe"


def test_unknown_without_data():
    assert analyze(Product(name="x"), {"milk": "severe"}).status == "unknown"
    assert analyze(NUTELLA_LIKE, {}).status == "unknown"


def test_barcode_from_scan():
    assert barcode_from_scan("3017624010701") == "3017624010701"
    assert barcode_from_scan("https://id.gs1.org/01/03017624010701/10/ABC") == "3017624010701"
    assert barcode_from_scan("https://example.com/menu") is None
    assert barcode_from_scan("(01)03017624010701(10)X") == "3017624010701"


def test_split_traces():
    main, tr = split_traces("Wheat flour, water. Made in a facility that also handles nuts.")
    assert "nuts" not in main and "nuts" in tr


def test_off_parsing():
    p = product_from_off("1", {"status": 1, "product": {"product_name": "Bar", "ingredients_text": "milk",
                                                       "allergens_tags": ["en:milk"]}})
    assert p.name == "Bar" and p.allergens_tags == ["en:milk"]
    assert product_from_off("1", {"status": 0}) is None


def test_all_allergens_have_keywords():
    for a in ALLERGENS.values():
        assert a["keywords"] and a["off_tags"]
