"""Builds the web app page app/index.html from src/ and refreshes the sample files.

    python tools/build.py

* src/base.css + src/page.css + src/body.html  ->  app/index.html
* samples/*.step  ->  app/samples/<name>.json  ({"name", "step"}; some hosts refuse to serve
  .step files to fetch, JSON always works)
"""
import json
import pathlib

ROOT = pathlib.Path(__file__).resolve().parents[1]
SRC, APP = ROOT / "src", ROOT / "app"

css = (SRC / "base.css").read_text(encoding="utf-8") + "\n" + (SRC / "page.css").read_text(encoding="utf-8")
body = (SRC / "body.html").read_text(encoding="utf-8")
html = f'''<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Sheet metal feasibility checker</title>
<meta name="claude:search" content="Sheet metal feasibility checker: upload a STEP file to check manufacturability against design rules, get one-click design fixes, the cheapest process and tooling cost by volume, an optimised strip layout with its reasons, a complete progressive die set in 3D, STEP files of the strip and the die, and the forming physics (springback, forming limits, anisotropy, deep drawing).">
<meta name="description" content="Upload a STEP file of a sheet metal part: design-rule findings with one-click fixes, the cheapest process, an optimised strip layout and a complete die set in 3D, both explained and saved as STEP files, and the forming physics.">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:opsz,wght@14..32,400..700&display=swap">
<style>
{css}
</style>
</head>
<body>
{body}
<script src="https://cdn.jsdelivr.net/npm/three@0.147.0/build/three.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/three@0.147.0/examples/js/controls/OrbitControls.js"></script>
<script src="lib/polygon-clipping.umd.min.js"></script>
<script src="lib/earcut.min.js"></script>
<script type="module" src="js/app.js"></script>
</body>
</html>
'''
(APP / "index.html").write_text(html, encoding="utf-8")
print(f"app/index.html: {len(html):,} characters")

(APP / "samples").mkdir(exist_ok=True)
for step in sorted((ROOT / "samples").glob("*.step")):
    text = step.read_text(encoding="utf-8")
    (APP / "samples" / f"{step.stem}.json").write_text(json.dumps({"name": step.name, "step": text}), encoding="utf-8")
    print(f"app/samples/{step.stem}.json")
