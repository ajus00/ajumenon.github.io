"""Builds the web app page app/index.html from src/ and refreshes the sample files.

    python tools/build.py

* src/base.css + src/page.css + src/body.html  ->  app/index.html
* the sketch rules of src/page.css  ->  app/js/sketchstyle.js (the report draws the same pictures)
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
<meta name="claude:search" content="Sheet metal feasibility checker: open a STEP file to see whether the part can be made, which dimensions have to change, what a part and its tools cost at your yearly volume, the best strip layout with its proof, a complete progressive die in 3D as a STEP file, springback, bend radius and forming limits of the grade, and a page for design and tooling to sign. Every answer shows its rule, its numbers and its source.">
<meta name="description" content="Open the STEP file of a sheet metal part and see whether it can be made, which dimensions have to change, what a part costs at your volume, and which strip and die it needs. Every answer shows its rule, its numbers and its source.">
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

sketch = css.split("/* sketches */")[1].split("/* end sketches */")[0].strip()
(APP / "js/sketchstyle.js").write_text("// Written by tools/build.py from src/page.css. Change it there.\n"
                                       f"export const SKETCH_CSS = {json.dumps(sketch)};\n", encoding="utf-8")

(APP / "samples").mkdir(exist_ok=True)
for step in sorted((ROOT / "samples").glob("*.step")):
    text = step.read_text(encoding="utf-8")
    (APP / "samples" / f"{step.stem}.json").write_text(json.dumps({"name": step.name, "step": text}), encoding="utf-8")
    print(f"app/samples/{step.stem}.json")
