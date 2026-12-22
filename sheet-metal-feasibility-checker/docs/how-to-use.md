# How to use the checker

The same analysis runs in five places. Pick the one that suits the job:

| You want to | Use |
|---|---|
| Check a part before a design review, fix it and send the result to tooling | [the web app](#1-the-web-app) |
| The same app on your own computer, without internet | [the Windows app](#the-windows-app) |
| Check many parts, add the checker to your own scripts or PLM workflow | [the Python package](#2-the-python-package) |
| Check a file, or design its strip and die, from a terminal or a build pipeline | [the command line](#3-the-command-line) |
| Learn how it works, or teach it | [the notebooks](#4-the-notebooks) |

## 1. The web app

Open **<https://ajumenon.com/sheet-metal-feasibility-checker/app/>**. Everything runs in your
browser: the STEP file is read on your computer and never uploaded.

To run it from a copy of this repository, serve the `app` folder (browsers do not load the
app's JavaScript modules from a `file://` address):

```bash
python -m http.server 8000 --directory app
# then open http://localhost:8000
```

### The Windows app

`SheetMetalChecker.exe` is the same app as one file. It needs no installation, works without
internet, and nothing leaves the computer.

1. Download it from the [releases page](https://github.com/ajus00/sheet-metal-feasibility-checker/releases).
2. Start it. The file is not signed, so Windows SmartScreen may stop it the first time: choose
   **More info**, then **Run anyway**.
3. Open a part in the app, or drop a STEP file on `SheetMetalChecker.exe`.

It uses WebView2, the browser part of Windows: Windows 11 has it, and most Windows 10 computers got
it through updates. Without it, the app opens in your browser instead. Files are saved through the
usual *Save as* window. If something goes wrong,
`%LOCALAPPDATA%\SheetMetalChecker\last-run.log` says what happened.

To build it yourself, see [the README](../README.md#development).

### Step 1: open a part

* Click **Open STEP**, or drop a `.step` / `.stp` file anywhere on the page. AP203, AP214 and AP242
  files with a solid body work.
* Or pick one of the **sample parts** (tray, L-bracket, U-channel, Z-bracket, flat plate, drawn
  cup) to see what the checker does.
* If the file holds several bodies, choose one in **Body in this file**. The largest is chosen
  first.

The 3D view shows the part with its bends shaded and the selected finding highlighted. Drag to
turn, scroll to zoom, and use **Fit view** to recentre. The slider under the view folds the part
from **As designed** to **Flat**, so you can see the blank the press will cut.

### Step 2: set the material, volume and rates

| Setting | What it changes |
|---|---|
| **Material** | 14 grades: mild, deep-drawing, galvanised, HSLA and dual-phase steels, two stainless steels, three aluminium alloys, copper, brass and titanium. Every rule, force and cost follows it. |
| **Annual volume** | Parts a year. Decides which process is cheapest. |
| **Production years** | Years over which tooling is paid off (default 5). |
| **K-factor override** | Leave empty for DIN 6935, or enter your shop's K-factor (0.1 to 0.5). |
| **Laser, press brake and stamping press rates** | Machine-hour rates in your currency. Turret, small press and transfer press rates follow from them. |

Settings are remembered in your browser; **Reset settings** brings back the defaults.

### Step 3: read the verdict

The score card gives a score out of 100 and one of four verdicts: *Manufacturable*,
*Manufacturable, minor improvements*, *Manufacturable with changes* or *Not manufacturable as
designed*. Each critical finding costs 25 points, each major 10 and each minor 3.

### Step 4: work through the design checks

Findings are sorted from critical to info. Each one names the rule, the measured value, the
limit and the source.

* **Click a finding** to highlight it on the 3D part and on the flat pattern.
* **Click a fix** (for example *Set R = 2 mm*, *Move 1.4 mm inward*, *Add 1.5 × 1.0 mm
  relief*) to change the design model. The whole analysis runs again, so you see at once
  whether the fix worked and what it costs or saves.
* **Apply all fixes** applies the first fix of every finding, checks again and repeats until no
  fix is left. **Undo** takes back the last change; **Back to original** clears them all.
* **Effect of the changes** compares the changed part with the original: score, findings, cost
  per part and the list of changes. This list is what you send back to design.
* **Cheaper options to discuss** tries what-if changes on its own: all suggested fixes, other
  grades in the same material family and the next thinner sheet. It lists the ones that save
  money without adding serious findings, with the saving per part and per year.

### Step 5: bends and flat blank

The flat blank size, cut length, net mass and number of bends, then a table with one row per
bend: direction, angle, inside radius, R/t, K-factor, bend allowance, springback, the angle to
overbend to, the V-die, the minimum flange for that die, the press brake force per metre and a
suggested bending sequence. Drawn cups show the blank diameter, draw ratio, punch and die radii,
blank-holder pressure and draw force instead.

### Step 6: process and cost

* **Cost per part** splits the cheapest route's unit cost into material, machine time, set-up
  and tooling.
* **Cost per part against volume** draws the unit cost of every feasible route from 50 to
  1 000 000 parts a year and marks where the cheapest route changes. Hover for values.
* **All process options** lists every route, feasible or not, with the reason it is not
  feasible, its tooling cost, unit cost and lead time.

### Step 7: strip layout

The app tries every way of carrying the part through a progressive die, at every 2° of part angle,
and shows the one with the lowest price that can be built.

* **The drawing** shows the strip with every station, the tools that work there and the rolling
  direction. Click a station to see what it does, why it is there and its force.
* **Why this layout** answers the questions a toolmaker asks first: which face stays flat, which
  side is up, why this angle, this carrier, this pitch and this order of stations, and where the tab
  and the pilots sit.
* **What it was compared with** gives the price per part of every other way. Click one to see its
  strip and its die. Ways that cannot be built are listed with the reason.
* **How the best layout is found** shows the search step by step, the price against the part angle,
  and what the price is made of.
* **Every dimension and its rule** lists each number with its formula, the values put in, the reason
  and the source.

**Download strip (STEP)** saves the strip as exact solids; **Drawing (SVG)** saves the picture in
millimetres. The method is explained in [strip-and-die.md](strip-and-die.md).

### Step 8: the die set

The die is designed from the strip: punches, openings, bending and drawing tools, plates, springs,
lifters, guides and screws.

* **The 3D view** can take the die apart, open it, or cut it along or across the strip. The slider
  sets how far. **Run two strokes** shows the strip moving through the die. The buttons under the
  view hide the upper half, the stripper, the strip or the lower half.
* **Click a part** to see its size, material, hardness and standard, and why it is that size.
  **Download this part (STEP)** saves it on its own.
* **Does it hold up?** measures the finished die again: buckling and pressure of the punches, steel
  between the openings, sag of the shoe, springs, guiding, strip lift, load centre and press load.
  Each check shows its number, its limit and its formula.
* **All parts** is the parts list, with purchased parts by standard.

**Download die set (STEP)** saves the closed die as an assembly that opens in SOLIDWORKS, Inventor,
Creo, NX, CATIA, Fusion, Onshape and FreeCAD. It is a first design to discuss with your toolmaker:
[some things are left to them](strip-and-die.md#13-what-is-left-to-the-toolmaker).

### Step 9: the physics behind the verdict

Every chart has a data table under it (*Strain data*, *Stress data*, and so on).

* **Forming limit diagram**: the material's forming limit curve with a 10 % safety margin and
  the strain points of the bends (or of the drawn flange and the wall at the punch radius).
* **Flow curve and strain rate**: the material's true stress–strain curve in a tensile test,
  on a press brake and in a stamping press.
* **Springback against bend radius**: how the springback angle grows with the radius, with
  the part's bends marked.
* **Yield locus and anisotropy**: the Hill 1948 yield locus next to the isotropic one, with the
  r-values.
* **Draw plan** (drawn cups): the blank and every draw with its diameter, draw ratio and
  forces, and whether a blank holder is needed.

### Step 10: hand the result to tooling

| Button | What you get |
|---|---|
| **Download report** | One HTML file with the verdict, findings, change list, process ranking, strip, die with pictures, and the numbers, rules and sources behind them. Opens in any browser; print it to PDF if needed. |
| **Strip (STEP)** | The strip with every station, and the finished part, as exact solids. |
| **Die set (STEP)** | The complete die as an assembly with names and colours. |
| **Die parts (CSV)** | The parts list: number, size, material, hardness, standard. |
| **Change list (CSV)** | The design changes, one per row, for design or for a change request. |
| **Flat pattern (SVG)** | The blank in millimetres with cut and bend lines on separate layers. |
| **Analysis (JSON)** | Every number of the analysis, for your own tools. |
| **Download flat pattern (DXF)** | The blank for CAM or CAD. Inside Claude, where DXF files cannot be saved, the button copies the DXF text instead. |
| **Copy summary** | A short text summary for an email or a ticket. |

When the app runs inside Claude, **Ask Claude about this part** answers questions with the
analysis in hand (for example *Write the change request for design*). Nothing is sent until you
ask. Outside Claude this panel is hidden.

### A design review with the checker

1. **Design** opens the STEP file before the meeting, applies the fixes they accept and notes the
   ones they cannot accept (for example a hole that must stay where it is: choose *Pierce
   after forming* instead).
2. **Design** sends the report and the change list to tooling.
3. **Tooling** checks the recommended route, the strip, the die and the press size against their own
   presses and shop standards, and replies with what differs. Every number shows the rule it comes
   from, so a difference can be named. The STEP files are a starting point for their own design.
4. The meeting, if one is still needed, starts from the same facts.

## 2. The Python package

The package `sheetmetal_checker` is a line-by-line port of the web app's engine. It needs Python
3.10 or newer, NumPy and Shapely; Matplotlib for the figures.

```bash
git clone https://github.com/ajus00/sheet-metal-feasibility-checker.git
cd sheet-metal-feasibility-checker
pip install -e "python[plots]"          # or "python[notebooks]" for Jupyter as well
```

### Check a part

```python
from sheetmetal_checker import load_part

part = load_part("samples/u-channel.step")
print(part)                          # <Part 'u-channel': t = 2.00 mm, 2 bend(s), 18 faces>

res = part.evaluate(material="dc01", volume=20000)
print(res.score, res.label)          # 80 Manufacturable with changes
print(res.report())                  # the plain-text report

for issue in res.issues:
    print(issue.sev, issue.title)
    for fix in issue.get("fixes") or []:
        print("   fix:", fix.label)
```

### Apply fixes

```python
# all suggested fixes, pass by pass, like the "Apply all fixes" button
passes = part.fix_all(material="dc01", volume=20000)
print([r.score for r in passes])     # [80, 100]

# or choose fixes yourself: every fix carries a "mod" (a design change)
mods = [f.mod for issue, f in res.fixes][:1]
res2 = part.evaluate("dc01", 20000, mods=mods)
```

A mod is a small dict, so you can also write your own, for example
`{"type": "bendRadius", "bend": 0, "R": 2}`, `{"type": "thickness", "t": 1.5}` or
`{"type": "material", "id": "dc04"}`. The mod types are listed in
[method.md, section 6](method.md#6-design-model-and-one-click-fixes).

### Process, cost and volume

```python
best = res.best                      # cheapest feasible route at the chosen volume
print(best.o.name, round(best.unit, 3))

for o in res.options:                # every route, feasible or not
    print(o.name, o.ok, o.why, round(o.tool), round(o.unit(20000), 3))

rec = res.at_volume(2000)            # re-rank at another volume without re-running
print(rec.best.o.name, [(c.V, c["from"], c.to) for c in rec.cross])
```

### Your own rates and material data

```python
from sheetmetal_checker import app_rates, by_id

rates = app_rates(laser=95, brake=70, press=140, years=3)          # per hour, any currency
my_steel = dict(by_id("dc01"), id="my-dc01", Rp=230, Rm=345, n=0.19)  # from your mill certificate
res = part.evaluate(material=my_steel, volume=50000, rates=rates, k_factor=0.42)
```

### Strip layout and die set

```python
plan = res.plan_tooling()            # the cheapest strip and its die; or plan_tooling("two")
print(plan.strip["layout"], plan.strip["pitch_mm"], plan.strip["strip_width_mm"])
print(plan.die["press"], plan.die["pieces"])

for q in plan.reasons:               # question, answer, because, source
    print(q["question"], q["answer"])
for c in plan.checks:                # name, value, limit, result, formula, numbers, why, source
    print(c["name"], c["result"])

print(plan.report(rules=True))       # all of it as text, with every rule and its source
plan.save("u-channel-tooling")       # strip and die STEP, parts list, drawing, analysis, report
```

This runs the app's own engine with [Node.js](https://nodejs.org) 18.3 or newer, so install that
first; no Node.js packages are needed. When the package is not installed from a clone of the
repository, set the environment variable `SHEETMETAL_ENGINE` to the folder of the clone.

### Results as data and figures

```python
summary = res.summary()              # plain dict: verdict, findings, strips, stations, routes
open("u-channel.json", "w").write(res.to_json(indent=1))

from sheetmetal_checker import plots
plots.plot_part(part)                # 3D view
plots.plot_flat_pattern(res)         # flat pattern with bends and numbered findings
plots.plot_strip(res, "prog")        # progressive strip ("blank" for the blanking die)
plots.plot_cost(res)                 # cost per part against volume
plots.plot_forces(res)               # force per station
plots.plot_flc("dc01", 2.0)          # forming limit diagram
plots.plot_flow_curves(["dc04", "dp600", "al5754"])
plots.plot_springback(["dc01", "al6061t6"], t=2.0)
plots.plot_yield_locus("dc04")
```

For a drawn cup, `plots.plot_draw_plan(res)` shows the draw stages.

### The main objects

| Name | What it is |
|---|---|
| `load_part(path_or_text, body=None)` | Reads a STEP file (or STEP text) and analyses its largest body, or the body you choose. |
| `Part` | `name`, `analysis` (the recognised sheet metal model), `is_sheet`, `thickness`, `is_drawn`, `bends`, `evaluate(...)`, `fix_all(...)`, `plan_tooling(...)`. |
| `Part.evaluate(material, volume, mods=(), rates=None, k_factor=None)` | Every result for one material, annual volume, list of design changes, rates and K-factor. |
| `Result` | `ok`, `score`, `label`, `issues`, `fixes`, `best`, `options`, `at_volume(V)`, `material`, `thickness`, `summary()`, `to_json()`, `report()`, `plan_tooling(layout)`, and `raw` with everything else (design, measurements, strips, stations, forces). |
| `ToolingPlan` | `ok`, `strip`, `die`, `layouts`, `reasons`, `checks`, `parts`, `files`, `report(rules=False)`, `save(folder)`. |
| `MATERIALS`, `by_id(id)`, `materials_table()` | The material data. |
| `sheetmetal_checker.materials` | The forming physics: `flow_model`, `anisotropy`, `flc0`, `flc_curve`, `bend_limits`, `springback`, `pick_v_die`, `bend_force`, `cut_force`, `min_punch_dia`, `ldr`, `draw_plan`. |
| `sheetmetal_checker.plots` | The figures above. |

### Check a folder of parts

```python
import csv, glob
from sheetmetal_checker import load_part

with open("parts.csv", "w", newline="") as fh:
    w = csv.writer(fh)
    w.writerow(["file", "score", "verdict", "best route", "unit cost", "findings"])
    for path in sorted(glob.glob("parts/*.step")):
        res = load_part(path).evaluate("dc01", 20000)
        best = res.best
        w.writerow([path, res.score, res.label, best.o.name if best else "", round(best.unit, 3) if best else "",
                    "; ".join(i.title for i in res.issues)])
```

## 3. The command line

```bash
python -m sheetmetal_checker samples/tray.step                   # report for DC01 at 20 000 a year
python -m sheetmetal_checker samples/tray.step -m dc04 -v 50000 --fix-all
python -m sheetmetal_checker samples/u-channel.step --json result.json --plots figures/
python -m sheetmetal_checker samples/tray.step --tooling tray-tooling    # strip and die, STEP files
python -m sheetmetal_checker --materials                         # material ids
```

After `pip install`, `sheetmetal-check` is the same command.

| Option | Meaning |
|---|---|
| `-m`, `--material` | material id (default `dc01`; see `--materials`) |
| `-v`, `--volume` | parts a year (default 20 000) |
| `--years` | years to pay off tooling (default 5) |
| `--laser-rate`, `--brake-rate`, `--press-rate` | machine-hour rates (defaults 110, 75, 120) |
| `-k`, `--k-factor` | override the DIN 6935 K-factor |
| `--fix-all` | apply every suggested fix and print each pass |
| `--json FILE` | write the summary of every pass as JSON |
| `--plots DIR` | save the figures as PNG files |
| `--tooling DIR` | design the strip and the die, explain them, and save STEP files, parts list, drawing and report (needs Node.js) |
| `--layout ID` | with `--tooling`: `one`, `two`, `pair`, `link`, `single`, `double` or `cup1` instead of the cheapest |

The exit code is 0 for a sheet metal part and 2 when the file is not a sheet metal part, so a
script can stop on it.

### Strip and die without Python

The planner also runs on its own with Node.js 18.3 or newer:

```bash
node tools/plan_die.mjs samples/tray.step                   # the design and its reasons as text
node tools/plan_die.mjs samples/tray.step --rules           # plus every rule, formula and source
node tools/plan_die.mjs samples/tray.step -o tray-tooling   # STEP files, parts list, report
node tools/plan_die.mjs --help                              # material, volume, layout, rates
python tools/check_step.py tray-tooling                     # valid solids, no overlaps? (CadQuery)
```

## 4. The notebooks

| Notebook | What it covers |
|---|---|
| [01 Quick start](../python/notebooks/01_quick_start.ipynb) | From a STEP file to the verdict, the fixes, the route and the report |
| [02 From STEP to the flat pattern](../python/notebooks/02_step_to_flat_pattern.ipynb) | Reading STEP, meshing, recognising thickness, skins and bends, unfolding with DIN 6935, checked by hand |
| [03 Bending physics](../python/notebooks/03_bending_physics.ipynb) | Outer-fibre strain, minimum radius and grain direction, springback, V-die choice and force |
| [04 Material flow and rheology](../python/notebooks/04_material_flow_and_rheology.ipynb) | Swift flow curve and its calibration, strain rate, r-values, Hill 1948 yield locus, forming limit diagram |
| [05 Deep drawing](../python/notebooks/05_deep_drawing.ipynb) | Blank size, limiting draw ratio, draw stages, forces, thinning, earing |
| [06 Strip layout and progressive die](../python/notebooks/06_strip_layout_and_progressive_die.ipynb) | No-fit pitch, rotations, two-row layouts, rolling direction, stations and press size; then the full strip and die design with its reasons, checks and STEP files |
| [07 Process selection and cost](../python/notebooks/07_process_selection_and_cost.ipynb) | Ten routes, the cost model, crossovers, sensitivity to rates and volume |

They are saved with their output, so GitHub shows them as they are. To run them yourself:

```bash
pip install -e "python[notebooks]"
jupyter lab python/notebooks
```

`python tools/make_notebooks.py` rebuilds and runs them all.

## 5. Preparing a STEP file

* Export a **solid body**, not surfaces. The checker needs both skins of the sheet.
* Model bends as **real radii**. A sharp corner in the model is read as two separate faces, not
  as a bend.
* Export the **formed part**, not the flat pattern. The checker unfolds it itself.
* One part per file works best. With an assembly, pick the body in the app or pass `body=` in
  Python.
* Units are read from the file (millimetres, metres or inches).
* Typical exports: *Save As → STEP AP214* (SOLIDWORKS, Inventor, Fusion), *Export → STEP AP214
  or AP242* (Creo, NX, CATIA, Onshape).

## 6. Troubleshooting

| You see | What to do |
|---|---|
| *Not a sheet metal part* | The body is not one constant-thickness sheet: it may be machined, cast or a solid. The finding says which test failed. If it is a sheet metal part, check that the export is a solid and that the bends are real radii. |
| *The flat pattern splits into several pieces* | Closed or welded corners or an assembly. Open the corners (add a gap or relief) or check the parts one by one. |
| *Some faces could not be reached when unfolding* | A face is not connected to the rest through bends (for example a face joined only at a sharp edge). Check the model for sharp corners where a bend was meant. |
| No 3D view, but the rest works | The 3D view loads three.js from a CDN; a firewall may block it. Everything else works without it. The Windows app has it built in. |
| *No strip layout* | Every way of carrying the part broke a rule. The list says which rule stopped which way, for example a strip wider than 500 mm or a tab with no edge to sit on. |
| *No die for this strip* | The tools did not fit beside each other. Pick another layout under **What it was compared with**. |
| Windows stops `SheetMetalChecker.exe` | The file is not signed. Choose **More info**, then **Run anyway**, or use the web app. |
| The analysis is slow | Large B-spline surfaces take longest. Simplify cosmetic details (logos, text) before export. |
| Costs look off | Set your own machine-hour rates and production years. The cost model ranks routes; it is not a quote. |
| A rule does not match your shop | Shops differ. Change the limit in the rules (see [design-rules.md](design-rules.md#changing-a-rule)) or treat the finding as a question for tooling. |
