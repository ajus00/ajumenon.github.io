# How to use the checker

One engine runs in five places, and gives the same answer in all of them. Pick the one that suits the job:

| You want to | Use |
|---|---|
| Check a part before you talk to tooling | [the web app](#1-the-web-app) |
| The same app on your own computer, without internet | [the Windows app](#the-windows-app) |
| Check many parts, or build the checker into your own scripts | [the Python package](#2-the-python-package) |
| Check a file from a terminal or a build pipeline | [the command line](#3-the-command-line) |
| Learn how it works, or teach it | [the notebooks](#4-the-notebooks) |

## 1. The web app

Open **<https://ajumenon.com/sheet-metal-feasibility-checker/app/>**. Everything runs in your browser: the STEP file is read on your
computer and never uploaded.

### Ten minutes from the STEP file to the meeting

1. **Open your STEP file.** Click the box on the first step, or drop the file anywhere on the page.
2. **Check what was read:** sheet thickness, size, openings. Confirm the material and set the parts a year at the top of the page.
3. **Lock the openings that have to fit another part.** The app then never suggests moving or resizing them.
4. **Read the answer** in the bar at the bottom: yes, yes if you change something, ask tooling, or no.
5. **Go through "What to change".** Every point shows which dimension of your model is off, what it is now and what it has to be. Accept the change,
   mark it for the meeting, or leave it as drawn.
6. **Open "For the meeting"**, answer what you know, and save the page to sign. It fits on one sheet of paper.

### How the page is laid out

* **On the left: the steps**, from "Your part" to "For the meeting", and two more: "Your shop data" and "How it works". A number beside a step says how
  many points wait there.
* **In the middle: your part.** Switch between **3D**, **Flat**, **Strip** and **Die**. Drag to turn, scroll to zoom; **Whole part** brings it back. The
  slider under the part folds it flat. As soon as you accept a change, **As drawn** and **With changes** show the part before and after.
* **On the right: the step you are on.** Every step ends with a button to the next one.
* **At the bottom: the answer**, with price, tooling, time to the first parts, open questions and what was not checked. It follows every change you make.

On a phone the steps become a row of tabs, and the part, the step and the answer sit below each other.

Words with a dotted line under them are explained when you tap them, most of them with a small drawing. All of them stand under "How it works", and
**Save the list to print** puts them on paper: [the words of the press shop](../examples/press-shop-words.html).

**Show the numbers** at the top adds the rule and its formula to every finding. Between findings you can move with the left and right arrow keys.

### The answer

| The app says | It means |
|---|---|
| Yes, it can be made | No rule is broken. |
| Yes, if you change … things | It can be made once the points listed under "What to change" are solved. |
| Ask tooling first | The app sees something that it cannot judge, and says what. It never guesses. |
| No, not as it is drawn | No way of making it is left, even with every change the app knows. |

There is no score. One broken rule stops a part, however many others are kept.

### The steps

**Your part.** What was read from the file, and the proof that it was read correctly: the app folds its own flat pattern back into the part and compares
it with your model. When a file holds several bodies, choose the one you mean. When the sheet looks far too thin for its size, the app asks whether the
numbers are inches.

**What to change.** Findings come in four groups: has to change, ask tooling, better to change, and good to know. Open one to see a picture of the
problem and of the solution, drawn with your numbers, and the dimension to change in your CAD model. Each suggested change is tried on the part before it
is offered, and it says what it does to the price of a part. Below the findings are the rules that passed and the things that this app did not check.

**Material and radius.** What the grade allows at this thickness: smallest inside radius along and across the grain, springback, shortest flange. A table
compares all grades sold in this thickness, with what your part costs in each, and one click uses another one. "The physics behind it" draws springback,
the flow curve, the forming limit and the yield locus.

**Process and price.** The cheapest way of making the part at your volume, and all others with their price, their tools and the time until the first
good parts. A drawing shows how the chosen way works, the price is shown line by line, and the chart shows where one way becomes cheaper than another.
Choose another way and every page follows: its rules, its price, its tools. **What would make it cheaper** lists other grades, thinner sheet, small
changes of the shape and wider tolerances of the angles with what each saves a part, and **Try it** shows the part, the strip and the price with that change.

**Strip.** The best of all layouts tried, with every station, why it was chosen, what your design costs in steps, and the other ways of carrying the part.
Choose one of them to see its strip and its die. The points of the proof say whether the cuts really free the whole part.

**Die.** The die set as a 3D model. Click a piece to see its size, its material and the rule that sized it. **Open**, **Apart**, **Cut along** and
**Cut across** show the inside, and **Run two strokes** moves it and says what happens in each step. The large plates carry their names. The checks of
the finished die, the press that takes it and the reasons for its shape are listed beside it.

**For the meeting.** What has to be decided, the eight questions that tooling always asks, the tolerances, and the comparison of two versions of the part.

**Tolerances** come with a STEP AP242 file that holds PMI: the app lists every one, says whether it is held, and shows its faces on the part when you open
it. For other files, enter the tight ones. Choose the line of your title block, for example ISO 2768-m, and the app says which sizes it asks too much of.
"Process and price" says how many of them each way of making the part holds.

**Your shop data.** Replace the starting values with your own: currency, machine rates, the prices behind a die, presses, grades with their price, clearance,
hole expansion and thicknesses in stock, measured springback, limits, punches and V-dies, and the tolerances your machines hold. A grey number is the starting value. A
finding that rests on your number says "Your shop asks for", and the full report lists all of them beside the ones they replace. Everything stays in this
browser. Save it to a file to share it with colleagues, or to use it in Python and on the command line. What each number does is in
[method.md, section 15](method.md#15-your-own-numbers).

**How it works.** The method in short, the whole rule book with the rules that say something about your part, the sources, and the words of the press shop.

### Comparing two versions

Open the old version and accept the changes that were agreed for it, then choose **Open the new version** under "For the meeting". The app lists
what changed and nothing else; click a change to see it on the part. It checks every change that was agreed for the old version. Then it lays the new
version into the die of the old one and says

* which stations have to be opened, and whether a tool only comes out, steel is taken away or new inserts are needed,
* which tools are new and which can be used again,
* what the change costs before the design, before heat treatment and after the steel is cut, beside the price of a new die, with every line of it.

The old die counts as made for the old version *with the agreed changes*. Choose **As drawn** if it was made for the old file itself. An agreed step that no
model shows, such as a hole that is made after bending, counts for the new file too, as long as the same finding stands at the same place.

No second file at hand? Open the sample *Bracket with mistakes* and choose **Try it with version 2** under "For the meeting".

The report, the data file and the command line carry the same. How it is worked out is in [method.md, section 13](method.md#13-for-the-meeting).

### Files

| File | What is in it |
|---|---|
| Page to sign | One page: the part with numbers on it, the answer, each agreed change with its dimension and a drawing, what is open, what was not checked, and room for two signatures |
| Full report | Everything, with pictures, methods and sources. Opens in any browser; print it to PDF if you need one |
| Flat pattern (SVG, DXF) | The blank in millimetres, with true arcs and circles, cut and bend lines on layers of their own |
| Strip (STEP), drawing (SVG) | The strip with every station, and the finished part |
| Die set (STEP) | The whole die as an assembly with names and colours |
| Parts list (CSV) | Every piece of the die: number, size, material, standard |
| Words of the press shop | Every word that the app explains, with its drawing, on five pages to print |
| All data (JSON) | Every number, for your own tools. [design-rules.md](design-rules.md#codes-in-the-data-file) lists the codes of the findings |

When the app runs inside Claude, **Ask Claude about this part** answers questions with the numbers of the page in hand. Nothing is sent until you ask, and
the STEP file is not sent at all. Claude does not save DXF files, so there the app copies the DXF text instead.

### A review with the checker

1. **The designer** checks the part before the meeting, accepts the changes that are possible, and marks the others for discussion.
2. **The designer** sends the page to sign, and the full report for those who want to see the numbers.
3. **Tooling** compares strip, die and press with their own practice and says what differs. Every number names its rule, so a difference can be pointed
   at. With your shop data in the app, the next part starts from your values.
4. **The meeting**, if one is still needed, starts from the same facts and ends with two signatures.

### Running it from a copy

Browsers do not load the app from a `file://` address, so serve the `app` folder:

```bash
python -m http.server 8000 --directory app
# then open http://localhost:8000
```

### The Windows app

`SheetMetalChecker.exe` is the same app as one file. It needs no installation, works without internet, and nothing leaves the computer.

1. Download it from the [releases page](https://github.com/ajus00/sheet-metal-feasibility-checker/releases).
2. Start it. The file is not signed, so Windows may stop it the first time: choose **More info**, then **Run anyway**.
3. Open a part in the app, or drop a STEP file on `SheetMetalChecker.exe`.

It uses WebView2, the browser part of Windows: Windows 11 has it, and most Windows 10 computers got it through updates. Without it, the app opens in your
browser instead. Files are saved through the usual *Save as* window. If something goes wrong, `%LOCALAPPDATA%\SheetMetalChecker\last-run.log` says what
happened. To build it yourself, see [the README](../README.md#development).

## 2. The Python package

`sheetmetal_checker` runs the web app's own engine through [Node.js](https://nodejs.org) (18.3 or newer) and hands the result back as plain Python data.
It needs Python 3.10 or newer, NumPy and Shapely, and Matplotlib for the figures.

```bash
git clone https://github.com/ajus00/sheet-metal-feasibility-checker.git
cd sheet-metal-feasibility-checker
pip install -e "python[plots]"          # or "python[notebooks]" for Jupyter as well
```

### Check a part

```python
from sheetmetal_checker import check

res = check("samples/faulty.step", material="dc01", volume=20000)
print(res.title)                          # Yes, if you change 4 things
for f in res.must_change:                 # what, why, which dimension
    print(f["title"], "|", f["because"], "|", f["dimension"])
print(res.price, res.best["tooling"], res.best["weeks"])   # a part, the tools, weeks to the first parts
```

`check` also takes `process=`, `layout=`, `shop=` (the file saved by the app), `k_factor=`, `inch=True` and `body=` for one body of an assembly.

### Accept changes, change the volume

```python
one = res.accept("Flange 2 mm longer")    # one change, by the start of its text
better = res.accept_all()                 # every suggested change
print(better.title, better.price)
print(better.at_volume(500_000).best["name"])
for idea in better.cheaper:               # what would make it cheaper
    print(idea["idea"], idea["saves_per_part"], idea["because"])
```

### Your own data

```python
check("samples/faulty.step", shop="shop.json")
check("samples/faulty.step", material={"like": "dc01", "short": "Our DC01", "Rm": 310, "price": 0.88})
```

### Strip, die and files

```python
print(better.strip["layout"], better.strip["pitch_mm"], better.strip["strip_width_mm"])
for q in better.reasons:
    print(q["question"], q["answer"], q["because"])
better.save("faulty-checked")             # report, page to sign, data, DXF, strip and die as STEP
```

`better.data` holds everything as one dictionary. It is the file that the app saves as "All data (JSON)".

### Compare two versions

```python
from sheetmetal_checker import compare

v = compare("part-A.step", "part-B.step", material="dc01", volume=50000)
for c in v["changes"]:
    print(c["what"], c["was"], c["now"])
die = v["existing_die"]                   # what the new version means for a die of the old one
print(die["answer"])
for s in die["cost_of_the_change"]:       # before the design, before heat treatment, after the steel is cut
    print(s["stage"], round(s["amount"]))
```

The die is one for the old file as it was drawn. With `old_changed=True` it is one for the old version with every change that it needed.

### Check a folder

```python
from pathlib import Path
from sheetmetal_checker import check

for f in sorted(Path("samples").glob("*.step")):
    r = check(f)
    print(f"{f.stem:14} {r.title}")
```

[The page of the package](../python/README.md) lists its modules. Beside the engine, four of them show reading STEP, meshing, recognising bends and the
forming physics in readable Python.

## 3. The command line

With Node.js alone:

```bash
node tools/check.mjs part.step                          # the answer, the findings, prices, strip and die as text
node tools/check.mjs part.step -m ss304 -v 50000        # another grade and volume; --materials lists the grades
node tools/check.mjs part.step -a -o part-checked       # accept every change, save all files in a folder
node tools/check.mjs part.step --rules                  # every rule of strip and die with formula, numbers and source
node tools/check.mjs new.step --old old.step            # what changed, which stations of the die have to be opened, what it costs
node tools/check.mjs new.step --old old.step --old-changed   # the die was made for the old version with the changes it needed
node tools/check.mjs part.step --shop shop.json --json  # your own data; the result as JSON
```

`node tools/check.mjs --help` lists all options. The exit code is 0 when the part can be made (as drawn or with the changes), 2 when the answer is "ask
tooling" or "no", and 1 after an error, so a build pipeline can react to it.

The Python package has the same command with figures: `sheetmetal-check part.step --plots figures`.

`python tools/check_step.py FOLDER` opens saved STEP files in OpenCascade (needs [CadQuery](https://cadquery.readthedocs.io)) and reports invalid solids
and parts that overlap.

## 4. The notebooks

| Notebook | What it covers |
|---|---|
| [01 Quick start](../python/notebooks/01_quick_start.ipynb) | From a STEP file to the answer, the changes, the price and the page to sign |
| [02 From STEP to the flat pattern](../python/notebooks/02_step_to_flat_pattern.ipynb) | Reading STEP, meshing, recognising thickness, skins and bends, unfolding with DIN 6935, checked by hand |
| [03 Bending physics](../python/notebooks/03_bending_physics.ipynb) | Strain on the outside of a bend, smallest radius and rolling direction, springback bands, V-die and force |
| [04 Material flow and rheology](../python/notebooks/04_material_flow_and_rheology.ipynb) | Swift flow curve and its calibration, strain rate, r-values, Hill 1948 yield locus, forming limit diagram |
| [05 Deep drawing](../python/notebooks/05_deep_drawing.ipynb) | Blank size, limiting draw ratio, draws, forces, thinning, earing |
| [06 Strip layout and progressive die](../python/notebooks/06_strip_layout_and_progressive_die.ipynb) | Pitch, rotation, rolling direction; then the whole strip and die with its reasons, its proof, its checks and its STEP files |
| [07 Process selection and cost](../python/notebooks/07_process_selection_and_cost.ipynb) | Every way of making a part, its price line by line, and the volume at which another way wins |

They are saved with their output, so GitHub shows them as they are. To run them yourself:

```bash
pip install -e "python[notebooks]"
jupyter lab python/notebooks
```

`python tools/make_notebooks.py` writes and runs them all.

## 5. Preparing a STEP file

* Export a **solid body**, not surfaces. The checker needs both sides of the sheet.
* Export the **formed part**, not the flat pattern. The checker unfolds it itself.
* Model bends as **real radii**, inside and outside. A sharp corner is reported, and nothing is priced until it has a radius, because the flat pattern
  depends on it.
* Model **formed shapes** as they will be: collars, embosses, half shears, louvres, lanced tabs and countersinks are recognised as shapes of their own.
* Draw a **half shear** (a locating pin that is pushed half out of the sheet) with both of its ends: the pin on one side, and a recess of the same
  size and depth on the other. A recess alone is a milled pocket, and a pin alone is metal that no press can add.
  Both can be made after the press: accept that in the finding, and the rest of the part gets its answer and its price.
* Leave cut edges **square** and write "deburred" on the drawing. A radius or chamfer along the edges is left out of the flat pattern, and more than
  0.3 mm gets a remark.
* One part per file works best. From an assembly, choose the body on the first step.
* Units are read from the file (millimetres, metres or inches).
* Typical exports: *Save As → STEP AP214* (SOLIDWORKS, Inventor, Fusion), *Export → STEP AP214 or AP242* (Creo, NX, CATIA, Onshape).

## 6. Troubleshooting

| You see | What to do |
|---|---|
| *This is not a sheet metal part* | The body is not one sheet of constant thickness: it may be machined, cast or welded. If it is a sheet metal part, check that the export is a solid and that its bends are real radii. |
| *First: millimetres or inches?* | The sheet would be far too thin in millimetres. One click reads the numbers as inches. |
| *A drawn or pressed shape: ask tooling* | The app judges bent parts and round cups. Boxes, pans and free shapes need a forming simulation. |
| *This is a surface, not a solid*, or *There is no solid body in this file* | A surface has no thickness. Export the part from CAD as a solid body. |
| A finding you do not agree with | Open **The rule behind it**: it shows the limit, the numbers and the source. Press shops differ, so a limit can be changed ([design-rules.md](design-rules.md#changing-a-rule)). Mark the point for the meeting. |
| *Cannot be built* beside a layout | The reason is in the same line, for example a tab that finds no free edge or a strip wider than 500 mm. |
| No strip or die at all | Every way of carrying the part broke a rule. The Strip step says which. The part may still be cut on a laser and bent on a press brake. |
| No 3D view, but the rest works | The 3D view loads three.js from a CDN, and a firewall may block it. The Windows app has it built in. |
| Prices look off | They are starting values. Enter your own under **Your shop data**. |
| Windows stops `SheetMetalChecker.exe` | The file is not signed. Choose **More info**, then **Run anyway**, or use the web app. |

What the app leaves out is listed in [method.md](method.md#17-what-it-leaves-out).
