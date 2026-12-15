"""Interactive terminal app."""
from __future__ import annotations

import datetime as dt
import sys

from . import engine, openfoodfacts, scanner
from .engine import ALLERGENS, Product
from .storage import Store

COLORS = {"danger": "\033[1;97;41m", "caution": "\033[1;30;43m", "safe": "\033[1;97;42m", "unknown": "\033[1;97;100m"}
LABEL = {"danger": " NOT SAFE ", "caution": " CAUTION ", "safe": " LOOKS SAFE ", "unknown": " UNKNOWN "}
RESET = "\033[0m" if sys.stdout.isatty() else ""
if not sys.stdout.isatty():
    COLORS = {k: "" for k in COLORS}


def ask(prompt: str, default: str = "") -> str:
    try:
        v = input(f"{prompt}{f' [{default}]' if default else ''}: ").strip()
    except EOFError:
        v = ""
    return v or default


def choose(title: str, options: list[str]) -> int:
    print(f"\n{title}")
    for i, o in enumerate(options, 1):
        print(f"  {i}. {o}")
    while True:
        v = ask("Choose")
        if v.isdigit() and 1 <= int(v) <= len(options):
            return int(v) - 1
        print("  Please type one of the numbers.")


class App:
    def __init__(self, store: Store | None = None):
        self.store = store or Store()

    # ---------- profiles ----------
    def edit_profile(self, name: str | None = None):
        name = name or ask("Name of the person (e.g. Me, Anna)")
        if not name:
            return
        current = self.store.profiles.get(name, {}).get("allergens", {})
        ids = list(ALLERGENS)
        print("\nCommon allergens:")
        for i, aid in enumerate(ids, 1):
            mark = f"  <- {current[aid]}" if aid in current else ""
            print(f"  {i:2}. {ALLERGENS[aid]['name']}{mark}")
        picks = ask("Numbers of your allergies, separated by commas (e.g. 1,3,4)",
                    ",".join(str(ids.index(a) + 1) for a in current if a in ALLERGENS))
        allergens: dict[str, str] = {}
        for p in picks.replace(" ", "").split(","):
            if p.isdigit() and 1 <= int(p) <= len(ids):
                aid = ids[int(p) - 1]
                sev = ask(f"  How severe is {ALLERGENS[aid]['name']}? mild / moderate / severe",
                          current.get(aid, "severe")).lower()
                allergens[aid] = sev if sev in engine.SEVERITIES else "severe"
        old_custom = [a.split(":", 1)[1] for a in current if a.startswith("custom:")]
        extra = ask("Other things you react to (e.g. kiwi, coconut, banana), comma separated", ", ".join(old_custom))
        for term in [t.strip().lower() for t in extra.split(",") if t.strip()]:
            allergens["custom:" + term] = current.get("custom:" + term, "severe")
        em = self.store.profiles.get(name, {}).get("emergency", {})
        if ask("Add or update emergency info (medication, contact)? y/n", "n").lower().startswith("y"):
            em = {"medication": ask("Emergency medication (e.g. EpiPen in red bag)", em.get("medication", "")),
                  "contact": ask("Emergency contact name and phone", em.get("contact", "")),
                  "notes": ask("Other notes for helpers", em.get("notes", ""))}
        self.store.upsert_profile(name, allergens, em)
        print(f"\nSaved profile '{name}' with {len(allergens)} allergies.")

    def profiles_menu(self):
        names = list(self.store.profiles)
        opts = [f"Switch to {n}" + (" (active)" if n == self.store.active else "") for n in names]
        opts += ["Add a person", "Edit the active person", "Delete a person", "Back"]
        i = choose("Profiles", opts)
        if i < len(names):
            self.store.set_active(names[i])
            print(f"Now checking for {names[i]}.")
        elif opts[i] == "Add a person":
            self.edit_profile()
        elif opts[i] == "Edit the active person" and self.store.active:
            self.edit_profile(self.store.active)
        elif opts[i] == "Delete a person" and names:
            j = choose("Delete which profile?", names)
            if ask(f"Type yes to delete {names[j]}").lower() == "yes":
                self.store.delete_profile(names[j])

    # ---------- checking ----------
    def get_product(self, code: str) -> Product | None:
        try:
            p = openfoodfacts.lookup(code)
            if p:
                self.store.cache_product(p)
            return p
        except openfoodfacts.LookupError_ as e:
            cached = self.store.cached(code)
            print(f"  {e}." + (" Using the saved copy from an earlier scan." if cached else ""))
            return cached

    def handle_scan(self, data: str, everyone: bool = False):
        code = engine.barcode_from_scan(data)
        if code:
            print(f"\nLooking up barcode {code} ...")
            product = self.get_product(code)
            if not product:
                print("Product not found in Open Food Facts. You can paste the ingredient list instead (menu option 3),")
                print(f"or add it at https://world.openfoodfacts.org/product/{code}")
                return
        elif len(data) > 15 and not data.lower().startswith("http"):
            print("\nThis QR code holds text. Checking it as an ingredient list.")
            product = Product(name="Scanned QR text", ingredients_text=data)
        else:
            print(f"\nThis code doesn't point to a food product: {data}")
            return
        self.report(product, everyone)

    def report(self, product: Product, everyone: bool = False):
        targets = list(self.store.profiles) if everyone else [self.store.active]
        print(f"\n{product.name}" + (f"  ({product.brand})" if product.brand else ""))
        if product.ingredients_text:
            print("Ingredients: " + product.ingredients_text[:400] + ("..." if len(product.ingredients_text) > 400 else ""))
        for who in targets:
            res = engine.analyze(product, self.store.profiles[who]["allergens"])
            print(f"\n{COLORS[res.status]}{LABEL[res.status]}{RESET}  for {who}: {res.message}")
            for f in res.findings:
                kind = "contains" if f.kind == "contains" else "may contain"
                print(f"   - {f.name} ({f.severity}): {kind}  [found: {', '.join(f.evidence)}]")
            if product.barcode:
                self.store.add_history(product, who, res.status)
        print("\nThis app helps, but data can be wrong or out of date. Always read the package label.")

    def scan_menu(self, everyone=False):
        i = choose("How do you want to scan?", ["Use the webcam", "Use a photo of the barcode / QR code", "Type the barcode number", "Back"])
        try:
            if i == 0:
                data = scanner.scan_webcam()
            elif i == 1:
                codes = scanner.scan_image(ask("Path to the photo"))
                data = codes[0] if codes else None
                if not codes:
                    print("No barcode or QR code found in that photo.")
            elif i == 2:
                data = ask("Barcode number")
            else:
                return
        except ImportError:
            print("Camera scanning needs OpenCV: pip install opencv-python  (optional: pyzbar)")
            return
        except Exception as e:  # camera/photo problems
            print(f"Scan failed: {e}")
            return
        if data:
            self.handle_scan(data, everyone)

    def check_text(self):
        print("Paste the ingredient list (finish with an empty line):")
        lines = []
        while (line := ask("")):
            lines.append(line)
        if lines:
            self.report(Product(name="Pasted ingredients", ingredients_text=" ".join(lines)))

    def history(self):
        h = self.store.data["history"][:20]
        if not h:
            print("\nNo scans yet.")
        for e in h:
            t = dt.datetime.fromtimestamp(e["time"]).strftime("%d %b %H:%M")
            print(f"  {t}  {LABEL[e['status']].strip():11} {e['name'][:40]:40} for {e['profile']}")

    def emergency_card(self):
        name = self.store.active
        p = self.store.profiles[name]
        em = p.get("emergency", {})
        names = [engine.definition_for(a)["name"] + f" ({s})" for a, s in p["allergens"].items()]
        bar = "=" * 60
        print(f"\n{bar}\n  ALLERGY CARD: {name}\n{bar}")
        print("  I have food allergies. Please make sure my food does NOT contain:")
        for n in names:
            print(f"    * {n}")
        print("  Cross-contamination (shared pans, oil, utensils) can also harm me.")
        if em.get("medication"):
            print(f"\n  In an emergency: {em['medication']}. Call emergency services.")
        if em.get("contact"):
            print(f"  Emergency contact: {em['contact']}")
        if em.get("notes"):
            print(f"  Notes: {em['notes']}")
        print(bar)

    def run(self):
        print("\nAllergy Scanner\nScan food barcodes and QR codes and get warned about your allergies.")
        if not self.store.profiles:
            print("\nLet's set up your allergy profile first.")
            self.edit_profile()
        while True:
            who = self.store.active or "nobody"
            opts = ["Scan a product", "Scan for the whole family", "Check a pasted ingredient list",
                    "Profiles (" + who + ")", "Scan history", "Show my allergy card (for restaurants)", "Quit"]
            i = choose(f"Main menu (checking for {who})", opts)
            if i == 6:
                return
            if not self.store.active and i in (0, 1, 2, 5):
                print("Add a profile first.")
                continue
            [lambda: self.scan_menu(), lambda: self.scan_menu(everyone=True), self.check_text,
             self.profiles_menu, self.history, self.emergency_card][i]()


def main():
    try:
        App().run()
    except KeyboardInterrupt:
        print("\nBye.")


if __name__ == "__main__":
    main()
