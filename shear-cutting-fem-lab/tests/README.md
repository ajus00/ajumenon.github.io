# Tests

| Script | What it checks | Time |
|---|---|---|
| `js/smoke.js` | force coefficient, zone sum, every edge type, chamfer tool stress, edge-rounding measure (assertions) | ~15 s |
| `js/validate.js` | validation table of METHOD.md (writes /tmp/validation.json) | minutes |
| `js/t13.js` | legacy and new edge profiles give the same result | ~1 min |
| `js/t14.js` | burr and rollover sensitivity to worn punch and die edges | ~1 min |
| `js/t15.js` | wear-evolution study (worn shapes, burr, rollover, force) | ~30 s |
| `js/t16.js` | wear-work distribution against the slip-averaging interval | ~10 s |
| `../python/tests` | Python interface (pytest) | ~10 s |
| `shot_designer.py`, `shot_site.py` | browser screenshots (Playwright + Chrome) for visual checks | – |
