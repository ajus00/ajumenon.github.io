# Allergy Scanner

Scan the barcode or QR code on a food package and get an instant warning if it contains something you or your family are allergic to. Three versions share the same allergen rules (`shared/allergens.json`):

| Folder | What it is | How to run |
|---|---|---|
| `index.html` | One-file web app (works on phones, can be added to the Home Screen) | Live at https://ajumenon.com/allergy-scanner/ (this folder's `index.html`) |
| `python/` | Terminal app with webcam / photo scanning | `cd python && pip install -r requirements.txt && python -m allergy_scanner` |
| `ios/` | Native iPhone/iPad app (SwiftUI, iOS 16+) | `cd ios && brew install xcodegen && xcodegen`, then open `AllergyScanner.xcodeproj` in Xcode and run on your iPhone |

## Features
- **Allergy profile**: the 14 major allergens (peanuts, tree nuts, milk, eggs, wheat/gluten, soy, fish, shellfish, molluscs, sesame, mustard, celery, lupin, sulphites) plus anything you type (kiwi, coconut…), each with a severity: mild, moderate or severe.
- **Scan**: live camera, a photo, or type the barcode number. Products are looked up in the free Open Food Facts database.
- **QR codes**: GS1 Digital Link QR codes (the new standard on packages) are read as product barcodes; QR codes holding plain text are checked as an ingredient list.
- **Clear verdict**: red *Not safe*, amber *Caution* (may contain traces), green *Looks safe*, grey *Not sure* (no data). "May contain" warnings for an allergy marked *severe* show as red.
- **Hidden names**: whey, casein and ghee count as milk; albumen as egg; tahini as sesame; semolina, spelt and malt as wheat, and so on. Look-alikes (cocoa butter, coconut milk, nutmeg, buckwheat, eggplant) are ignored.
- **Family mode**: several people, and a scan can be checked for everyone at once.
- **Paste ingredients**: check any ingredient list when a product isn't in the database.
- **Scan history** and an **offline cache** of products scanned before.
- **Allergy card** with emergency medication and contact, to show restaurant staff or print for school.
- Vibration / haptic alert on a dangerous result (phones).

## Tests
`cd python && python -m pytest` runs the engine tests (12 cases).

## Notes
- Product data comes from Open Food Facts (community data, ODbL). It can be incomplete or out of date. The app is an aid, not medical advice: always read the label.
- The iOS bundle id is `com.example.AllergyScanner`; change it in `ios/project.yml` to your own before signing.
