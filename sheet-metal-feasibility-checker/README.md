<p align="center">
  <img src="assets/app-tray.jpg" width="760" alt="Sheet Metal Feasibility Checker: a tray read from a STEP file, scored 55 out of 100, not manufacturable as designed">
</p>

# Sheet Metal Feasibility Checker

Open a STEP file of a sheet metal part and find out, before the first meeting with tooling,
whether it can be made, what to change, which process is cheapest at your volume, how the strip
looks and what the material will do. Every finding names the design rule or forming model behind
it and comes with a one-click fix. Run it in the browser, from Python or from the command line:
all three use the same engine and give the same numbers.

**[Open the app](https://ajumenon.com/sheet-metal-feasibility-checker/app/)** ·
[Website](https://ajumenon.com/sheet-metal-feasibility-checker/) ·
[How to use](docs/how-to-use.md) · [Method](docs/method.md) · [Design rules](docs/design-rules.md) ·
[Research and sources](docs/references.md) · [Notebooks](python/notebooks)

> Product development and tooling often go back and forth over the same questions: Is this
> radius too tight? Will this hole distort? Why does this flange need special tooling? What will
> it cost at 20 000 a year? The checker puts the answers, and the reasons, in front of both
> sides at once.

## What it does

| | |
|---|---|
| **Reads the part** | STEP AP203, AP214 and AP242 solids, parsed and meshed in your browser (nothing is uploaded). Finds the sheet thickness, the two skins, every bend with its radius and angle, holes, cut-outs and drawn shells. |
| **Unfolds it** | Flat pattern with the DIN 6935 K-factor (or your own), animated from the formed part to the blank. |
| **Checks the design** | 37 checks for bend radii and grain direction, springback, flanges, holes near edges, bends and each other, bend reliefs, webs, slots, flat-pattern overlaps and deep-drawn cups, each with its source. A score out of 100 and a plain verdict. |
| **Fixes it** | One click per finding: a standard radius, a longer flange, a moved or resized hole, a relief, pierce after forming, a standard gauge. *Apply all fixes*, undo, and the effect on score and cost. |
| **Chooses the process** | Ten routes (laser, turret, compound die, line dies, progressive die, transfer die, fine blanking, roll forming, draw dies, hydroforming) with feasibility, tooling, cost per part against volume and the volumes where the cheapest route changes. |
| **Lays out the strip** | Blanking and progressive strips nested over 90 rotations with bridges, carrier and rolling direction; station plan, force per station and press size. |
| **Explains the physics** | Forming limit diagram, flow curve and strain rate, springback against radius, Hill 1948 yield locus and r-values, draw plan with blank-holder pressure. |
| **Hands it over** | HTML report, change list (CSV), flat pattern (SVG and DXF), full analysis (JSON). |

<p align="center">
  <img src="assets/app-checks.jpg" width="49%" alt="Design checks with one-click fixes next to the flat pattern">
  <img src="assets/app-strip.jpg" width="49%" alt="Progressive die strip with six stations, material use and force per station">
</p>
<p align="center">
  <img src="assets/app-cost.jpg" width="49%" alt="Cost per part against annual volume for every process route">
  <img src="assets/app-physics.jpg" width="49%" alt="Forming limit diagram, flow curves, springback and yield locus">
</p>

## Quick start

### In the browser

Open **[the app](https://ajumenon.com/sheet-metal-feasibility-checker/app/)**, drop a STEP file
on it or pick a sample part, set the material and annual volume, and work through the findings.
The [how-to-use guide](docs/how-to-use.md#1-the-web-app) walks through every panel.

To run your own copy: `python -m http.server 8000 --directory app`, then open
<http://localhost:8000>.

### In Python

```bash
git clone https://github.com/ajus00/sheet-metal-feasibility-checker.git
cd sheet-metal-feasibility-checker
pip install -e "python[plots]"
```

```python
from sheetmetal_checker import load_part

part = load_part("samples/tray.step")
res = part.evaluate(material="dc01", volume=20000)
print(res.score, res.label)        # 55 Not manufacturable as designed
print(res.report())                # findings, fixes, routes, strip, stations

passes = part.fix_all(material="dc01", volume=20000)
print([r.score for r in passes])   # [55, 100]
print(passes[-1].best.o.name)      # Progressive die
```

### From the command line

```bash
python -m sheetmetal_checker samples/tray.step --fix-all --json tray.json --plots figures/
```

<p align="center">
  <img src="assets/py-flat-pattern.png" width="49%" alt="Flat pattern of the tray with bends and numbered findings, drawn with Matplotlib">
  <img src="assets/py-cost.png" width="49%" alt="Cost per part against volume for six routes, drawn with Matplotlib">
</p>

### Notebooks

Seven Jupyter notebooks explain the method step by step, with the code and its output:

1. [Quick start](python/notebooks/01_quick_start.ipynb): from a STEP file to the verdict, the fixes and the route
2. [From STEP to the flat pattern](python/notebooks/02_step_to_flat_pattern.ipynb): reading, meshing, recognition, unfolding
3. [Bending physics](python/notebooks/03_bending_physics.ipynb): strain, minimum radius, springback, dies and force
4. [Material flow and rheology](python/notebooks/04_material_flow_and_rheology.ipynb): flow curve, strain rate, anisotropy, forming limits
5. [Deep drawing](python/notebooks/05_deep_drawing.ipynb): blank, draw ratio, stages, forces, thinning, earing
6. [Strip layout and progressive die](python/notebooks/06_strip_layout_and_progressive_die.ipynb): nesting, stations, press size
7. [Process selection and cost](python/notebooks/07_process_selection_and_cost.ipynb): ten routes, the cost model, crossovers

## How it works

```
STEP ─► B-rep ─► mesh from surface equations ─► thickness, skins, bends ─► flat pattern
     ─► measurements ─► design rules ─► findings + one-click fixes ─► verdict
     ─► strip layouts ─► die stations, forces, press ─► process routes, cost against volume
```

The principles in one paragraph each:

* **Geometry.** Faces that face each other at a constant distance give the thickness; the faces
  that belong to such pairs are the two skins of the sheet; side-A cylinders are bends. The flat
  pattern unrolls each face onto the base face with the bend allowance `BA = θ (R + K t)`, K from
  DIN 6935.
* **Design rules.** Distances are measured in the flat (hole to edge, to bend, to hole; flange
  length; webs; reliefs) and compared with limits from design guidelines (Protolabs, The
  Fabricator, common practice) and from material models: minimum radius by Datsko–Yang and bend
  tables, springback by the Gardiner/Kalpakjian model, punchable hole size from punch stress.
* **Material.** A Swift flow curve calibrated to Rp, Rm and n with strain-rate sensitivity;
  r-values and the Hill 1948 yield locus; a Keeler–Brazier forming limit curve; the limiting draw
  ratio from r̄ (Hosford and Caddell), Siebel's blank-holder pressure.
* **Process and cost.** Every route gets a feasibility check, tooling cost scaled by size,
  stations, thickness and material, material cost from the strip or nest, machine time and
  set-ups; `unit(V) = material + cycle + set-up / batch + tooling / (V · years)`.

[docs/method.md](docs/method.md) gives every formula and threshold;
[docs/design-rules.md](docs/design-rules.md) lists every rule with its source; and
[docs/references.md](docs/references.md) lists the research behind them.

## Validation

* The Python package reproduces the web app's results exactly on all six sample parts, through
  every pass of *Apply all fixes* (13 tests, `python/tests`).
* The mesher agrees with OpenCascade within 0.18 % on every face area (0.022 % over a part).
* The unfolded width of the U-channel matches a DIN 6935 hand calculation to the micrometre.

| Sample | Score as designed | After *Apply all fixes* | Cheapest at 20 000 a year |
|---|--:|--:|---|
| Flat plate, 1.5 mm | 90 | 100 | Compound blanking die |
| L-bracket, 2 mm | 97 | 100 | Progressive die |
| U-channel, 2 mm | 80 | 100 | Progressive die |
| Z-bracket, 1.5 mm | 100 | 100 | Progressive die |
| Tray, 1.2 mm | 55 | 100 | Progressive die |
| Drawn cup, 1 mm DC04 | 91 | 94 | Progressive die |

## Repository

| Folder | What is in it |
|---|---|
| [`app/`](app) | The web app: `index.html`, the engine in `js/` (STEP reader, mesher, recognition, rules, strip, process, physics), `lib/` (earcut, polygon-clipping), sample parts |
| [`src/`](src), [`tools/build.py`](tools/build.py) | The page source (HTML and CSS) that `build.py` turns into `app/index.html`, plus the sample JSON files |
| [`python/sheetmetal_checker/`](python/sheetmetal_checker) | The Python package: the same engine, a command-line tool and Matplotlib figures |
| [`python/notebooks/`](python/notebooks) | Seven notebooks with their output |
| [`python/tests/`](python/tests) | Parity tests against reference results written by the web app's engine |
| [`tests/js/`](tests/js) | Node scripts that run the web app's engine headless: reference export and fix-loop check |
| [`samples/`](samples) | Six STEP sample parts; [`tools/make_samples.py`](tools/make_samples.py) builds them with CadQuery |
| [`docs/`](docs) | How to use, method, design rules, research and sources |

### Development

```bash
python tools/build.py                       # app/index.html and app/samples/*.json from src/ and samples/
cd tests/js && npm install && node export_reference.mjs && node fix_loop.mjs
cd ../../python && pip install -e ".[test]" && pytest
python tools/make_notebooks.py              # rebuild and run the notebooks
```

When a rule or model changes, change it in both `app/js` and `python/sheetmetal_checker`, then
export the reference results again and run the tests.

## Limits

The checker is an early-stage estimate built from public design guidelines and textbook forming
models. Material data are typical values; costs are planning figures for ranking routes, not
quotes; the forming checks flag risk and do not replace a forming simulation. Confirm with your
toolmaker. See [the full list of limits](docs/method.md#15-limits).

## Research

This tool grew out of research on knowledge reuse in sheet metal forming tooling design at
Jönköping University:
A. S. Menon, R. Stolt, F. Elgh, K.-J. Jonsson (2026), *A Framework for Knowledge Reuse in Sheet
Metal Forming Tooling Design: From Tacit Expertise to Data-Driven Decision*, Metals 16(9), 1043,
[doi:10.3390/met16091043](https://doi.org/10.3390/met16091043). More in
[docs/references.md](docs/references.md).

## Citation and licence

If you use the checker in your work, please cite it ([CITATION.cff](CITATION.cff)):

> Menon, A. S. (2026). *Sheet Metal Feasibility Checker* (version 1.0.0).
> https://github.com/ajus00/sheet-metal-feasibility-checker

MIT licence, see [LICENSE](LICENSE). Bundled libraries keep their own licences: earcut (ISC) and
polygon-clipping (MIT); three.js (MIT) is loaded from a CDN.
