# Changelog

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
