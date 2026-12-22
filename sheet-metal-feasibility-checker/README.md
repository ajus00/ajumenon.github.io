<p align="center">
  <img src="assets/app-tray.jpg" width="760" alt="Sheet Metal Feasibility Checker: a tray read from a STEP file, scored 55 out of 100, not manufacturable as designed">
</p>

# Sheet Metal Feasibility Checker

Open a STEP file of a sheet metal part and find out, before the first meeting with tooling,
whether it can be made, what to change, which process is cheapest at your volume and what the
material will do. Then get an optimised strip layout and a complete progressive die in 3D, both as
STEP files. Every number shows the rule, the formula and the source behind it. Run it in the
browser, as a Windows app, from Python or from the command line: all use the same engine and give
the same numbers.

**[Open the app](https://ajumenon.com/sheet-metal-feasibility-checker/app/)** ·
**[Download for Windows](https://github.com/ajus00/sheet-metal-feasibility-checker/releases/latest)** ·
[Website](https://ajumenon.com/sheet-metal-feasibility-checker/) ·
[How to use](docs/how-to-use.md) · [Method](docs/method.md) ·
[Strip and die](docs/strip-and-die.md) · [Design rules](docs/design-rules.md) ·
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
| **Lays out the strip** | Tries every way of carrying the part at every 2° of angle (631 layouts for a bent part), prices each one, and designs the cheapest that can be built, station by station. Says why, and why not the others. |
| **Designs the die** | Punches, openings, bending and drawing tools, plates, springs, lifters, guides and screws in 3D: take it apart, cut it open, run a stroke. Then checks the finished die for buckling, stress, sag, springs, guiding and press load. |
| **Saves STEP files** | The strip, the die set as an assembly, or any single part of it, as exact solids for SOLIDWORKS, Inventor, Creo, NX, CATIA, Fusion, Onshape and FreeCAD. |
| **Explains the physics** | Forming limit diagram, flow curve and strain rate, springback against radius, Hill 1948 yield locus and r-values, draw plan with blank-holder pressure. |
| **Hands it over** | HTML report with all reasons and sources, parts list and change list (CSV), flat pattern (SVG and DXF), full analysis (JSON). |

<p align="center">
  <img src="assets/app-checks.jpg" width="49%" alt="Design checks with one-click fixes next to the flat pattern">
  <img src="assets/app-strip.jpg" width="49%" alt="Strip layout of the tray with five stations, and the reasons for it">
</p>
<p align="center">
  <img src="assets/app-die.jpg" width="99%" alt="Progressive die of the tray taken apart in 3D: upper half, stripper, strip with five stations, and lower half">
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

### On Windows, without internet

Download `SheetMetalChecker.exe` from the
[latest release](https://github.com/ajus00/sheet-metal-feasibility-checker/releases/latest) and
start it. It is one file, needs no installation and sends nothing anywhere. It is not signed, so
Windows may stop it the first time: choose **More info**, then **Run anyway**.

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

plan = res.plan_tooling()          # strip and die set (needs Node.js)
print(plan.report())               # the design, the reasons and every check
plan.save("tray-tooling")          # STEP files, parts list, drawing, report
```

### From the command line

```bash
python -m sheetmetal_checker samples/tray.step --fix-all --json tray.json --plots figures/
node tools/plan_die.mjs samples/tray.step --rules -o tray-tooling      # strip and die, no Python needed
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
6. [Strip layout and progressive die](python/notebooks/06_strip_layout_and_progressive_die.ipynb): nesting, stations, press size, and the full strip and die design
7. [Process selection and cost](python/notebooks/07_process_selection_and_cost.ipynb): ten routes, the cost model, crossovers

## How it works

```
STEP ─► B-rep ─► mesh from surface equations ─► thickness, skins, bends ─► flat pattern
     ─► measurements ─► design rules ─► findings + one-click fixes ─► verdict
     ─► strip layouts ─► die stations, forces, press ─► process routes, cost against volume
     ─► every way of carrying the part, priced ─► best strip ─► die set ─► checks ─► STEP files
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
* **Strip.** An exhaustive search, not a random one: every way of carrying the part at every 2° of
  angle, the smallest pitch at which the punch between two parts does not buckle, and the price of
  each. Layouts that break a rule are dropped with the reason. The cheapest that can be built
  station by station wins, so the same part always gives the same strip.
* **Die.** Designed outwards from the strip: tools from the cut and bend lines, plates from the
  cutting force, springs from the stripping and holding force, lifters from the deepest shape, the
  press from the sum. Then 12 to 15 checks measure the finished design again.
* **Solids.** A small modeller builds planes, cylinders, cones and tori, not triangles, and writes
  them as an AP214 STEP assembly.

[docs/method.md](docs/method.md) gives every formula and threshold;
[docs/strip-and-die.md](docs/strip-and-die.md) explains how the strip and the die are designed;
[docs/design-rules.md](docs/design-rules.md) lists every design rule with its source; and
[docs/references.md](docs/references.md) lists the research behind them.

## Validation

* The Python package reproduces the web app's results exactly on all six sample parts, through
  every pass of *Apply all fixes* (13 tests, `python/tests`).
* The mesher agrees with OpenCascade within 0.18 % on every face area (0.022 % over a part).
* The unfolded width of the U-channel matches a DIN 6935 hand calculation to the micrometre.
* 258 dies were designed for 20 parts in three metals, every strip layout each, without an error.
  45 of them, with their strips, were read back with OpenCascade: every solid is valid, and no two
  of more than 7 000 placed parts overlap.

The strips and dies have not been compared with tools that were built and run.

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
| [`app/`](app) | The web app: `index.html`, the engine in `js/` (STEP reader, mesher, recognition, rules, process, physics, strip optimiser, die generator, solid modeller, STEP writer), `lib/` (earcut, polygon-clipping), sample parts |
| [`desktop/`](desktop) | The Windows app: a small Go program that shows the same page in a window of its own |
| [`src/`](src), [`tools/build.py`](tools/build.py) | The page source (HTML and CSS) that `build.py` turns into `app/index.html`, plus the sample JSON files |
| [`tools/plan_die.mjs`](tools/plan_die.mjs), [`tools/check_step.py`](tools/check_step.py) | Strip and die from the command line; validity and overlap test of STEP assemblies |
| [`python/sheetmetal_checker/`](python/sheetmetal_checker) | The Python package: the same engine, a command-line tool and Matplotlib figures |
| [`python/notebooks/`](python/notebooks) | Seven notebooks with their output |
| [`python/tests/`](python/tests) | Parity tests against reference results written by the web app's engine, and tests of the strip and die planner |
| [`tests/js/`](tests/js) | Node scripts that run the web app's engine headless: reference export, fix-loop check, and the strip and die of every layout |
| [`samples/`](samples) | Six STEP sample parts; [`tools/make_samples.py`](tools/make_samples.py) builds them with CadQuery |
| [`docs/`](docs) | How to use, method, strip and die, design rules, research and sources |

### Development

```bash
python tools/build.py                       # app/index.html and app/samples/*.json from src/ and samples/
node tests/js/export_reference.mjs          # reference results for the Python tests
node tests/js/fix_loop.mjs                  # every sample reaches a good score
node tests/js/tooling.mjs                   # every strip layout and die of the samples
(cd python && pip install -e ".[test]" && pytest)
python tools/make_notebooks.py              # rebuild and run the notebooks
python tools/build_desktop.py               # desktop/dist/SheetMetalChecker.exe, needs Go 1.22 or newer
```

When a rule or model changes, change it in both `app/js` and `python/sheetmetal_checker`, then
export the reference results again and run the tests. The strip optimiser, the die generator and
the STEP writer exist only in `app/js`; Python runs them through Node.js.

GitHub builds the Windows app after every push, tries it on Windows, and attaches it to the release
when a version tag such as `v1.1.0` is pushed
([`windows-app.yml`](.github/workflows/windows-app.yml)). The build is reproducible: the same source
gives the same file.

## Limits

The checker is an early-stage estimate built from public design guidelines and textbook forming
models. Material data are typical values; costs are planning figures for ranking routes, not
quotes; the forming checks flag risk and do not replace a forming simulation. The die is a first
design for discussion, not a released drawing. Confirm with your toolmaker. See
[the full list of limits](docs/method.md#15-limits).

## Research

This tool grew out of research on knowledge reuse in sheet metal forming tooling design at
Jönköping University:
A. S. Menon, R. Stolt, F. Elgh, K.-J. Jonsson (2026), *A Framework for Knowledge Reuse in Sheet
Metal Forming Tooling Design: From Tacit Expertise to Data-Driven Decision*, Metals 16(9), 1043,
[doi:10.3390/met16091043](https://doi.org/10.3390/met16091043). More in
[docs/references.md](docs/references.md).

## Citation and licence

If you use the checker in your work, please cite it ([CITATION.cff](CITATION.cff)):

> Menon, A. S. (2026). *Sheet Metal Feasibility Checker* (version 1.1.0).
> https://github.com/ajus00/sheet-metal-feasibility-checker

MIT licence, see [LICENSE](LICENSE). Bundled libraries keep their own licences: earcut (ISC) and
polygon-clipping (MIT); three.js (MIT) is loaded from a CDN. The Windows app also contains three.js
and the Inter typeface; the licences of everything in it are linked at the bottom of its page.
