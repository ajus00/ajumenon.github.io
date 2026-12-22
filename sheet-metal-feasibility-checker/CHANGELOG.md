# Changelog

## 1.1.0 (2026-12-23)

* **Strip optimiser.** Every way of carrying the part (carrier on one or both sides, two parts on a
  shared carrier, linked parts, blanks in one or two rows, cups) at every 2° of part angle, priced
  part by part. The cheapest that can be built is designed station by station. The app shows the
  search, the reasons, the price of every alternative and why the rest was rejected, and lets you
  pick another layout.
* **Die generator.** A complete progressive die for that strip: punches, openings, bending and
  drawing tools, plates, springs, lifters, guides, screws. In 3D: taken apart, open, cut along or
  across, running. 12 to 15 checks on the finished die, a parts list, and the rule, formula and
  source behind every dimension.
* **STEP export** of the strip, the die set and any single die part, as exact solids (AP214).
* **Windows app.** `SheetMetalChecker.exe`, one file that works without internet.
* **Python and command line.** `plan_tooling()`, `--tooling`, `tools/plan_die.mjs` and
  `tools/check_step.py`.
* The process comparison takes the pitch, stations, forces and price of the progressive die from the
  strip that was designed. The report, the JSON export and notebook 06 include the strip and the
  die.
* A STEP file can be dropped anywhere on the page.
* Inside Claude, a new version of the page reloads it for whoever has it open. The open part, the
  settings, the changes and the chosen strip now come back by themselves.
* **Docs:** [How the strip and the die are designed](docs/strip-and-die.md), with 62 rules and their
  sources.

## 1.0.0 (2026-12-16)

First public release.

* **Web app** (`app/`): STEP reader and mesher that run in the browser, sheet metal recognition,
  unfolding with DIN 6935, 37 design checks with one-click fixes, ten process routes costed
  against volume, blanking and progressive strip layouts, station plan, forces and press size,
  forming physics charts, and hand-off files (HTML report, CSV change list, SVG and DXF flat
  pattern, JSON analysis).
* **Python package** (`python/sheetmetal_checker`): the same engine, line by line, with a
  command-line tool (`sheetmetal-check`) and Matplotlib figures; 13 parity tests against the
  web app's own results.
* **Notebooks** (`python/notebooks`): seven executed notebooks on the method and the physics.
* **Docs** (`docs/`): how to use, method, design rules, research and sources.
