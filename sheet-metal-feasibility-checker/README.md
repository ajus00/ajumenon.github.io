<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/app-dark.jpg">
    <img src="assets/app.jpg" width="860" alt="The app with a bracket: one finding is open beside the part and shows the dimension to change; the answer, the price and the tooling are in the bar below">
  </picture>
</p>

# Sheet Metal Feasibility Checker

Can this part be made? Open its STEP file and see, before the first meeting with tooling, what has to change, what a
part costs at your volume, and which strip and die it needs. Every answer shows its rule, its numbers and its source.

**[Open the app](https://ajumenon.com/sheet-metal-feasibility-checker/app/)** ·
**[Download for Windows](https://github.com/ajus00/sheet-metal-feasibility-checker/releases/latest)** ·
[Project page](https://ajumenon.com/sheet-metal-feasibility-checker/) ·
[How to use](docs/how-to-use.md) · [Rule book](docs/design-rules.md) · [Method](docs/method.md) ·
[Strip and die](docs/strip-and-die.md) · [Sources](docs/references.md)

> Product development and tooling often go back and forth over the same questions. Is this radius too tight? Will this
> hole distort? What will it cost at 20,000 a year? The checker puts the answers, and the reasons, in front of both sides
> at once.

## What it answers

| Question | Answer |
|---|---|
| **Can it be made?** | Yes; yes, if you change something; ask tooling first; or no. There is no score: one broken rule stops a part, however many others are kept. |
| **What do I change?** | The dimension in your model, its value now and the value it needs, drawn with your numbers. Every suggested change was tried on the part before you see it. |
| **What does this grade allow?** | The smallest radius along and across the rolling direction, the springback band and the shortest flange, for 21 grades or your own. The flow curve, the forming limit and the yield locus are one click away. |
| **What is the cheapest way?** | Ten ways of making it, from laser cutting and press brake to a progressive die: price of a part, tooling and weeks as ranges, and the volume at which another way wins. Below it stands what would make the part cheaper: another grade, thinner sheet, a wider tolerance, a small change of the shape. |
| **Which tolerances are held?** | Those of the drawing: read from an AP242 file, or the line of your title block, such as ISO 2768-m. Each is measured on the part and judged by the machine that cuts and the one that bends, with the ways to hold more and their price. |
| **Which strip?** | Every way of carrying the part at every 2° of angle, priced. The best is laid out station by station and then proved: the cuts have to free the whole part, or the app refuses the layout. |
| **Which die?** | A complete die set in 3D, sized piece by piece, checked for buckling, stress, sag, springs and press load, and saved as a STEP file. |
| **What do we agree on?** | One page to sign with the agreed changes, numbered on a picture of the part, and the open questions; and a full report. |
| **What does this change cost?** | Open the next version of the part: every change is listed and shown, the new version is laid into the old die, and you see which stations have to be opened and what that costs before the design, before heat treatment and after the steel is cut. |
| **Whose numbers are these?** | The app's own to start with, each with its source. Enter yours: rates, prices behind a die, limits, tools in stock, presses, grades, springback and the tolerances you hold. Every answer then follows them and says so. |
| **What does that word mean?** | The words of the press shop are explained where they stand, most with a drawing: carrier, pilot, restrike, blank holder. |
| **What did nobody check?** | A list that is always there, also when the answer is yes. |

<table>
  <tr>
    <td width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/change-dark.jpg"><img src="assets/change.jpg" alt="A finding: bend 2, the 6 mm flange is too short. A picture of the problem and the solution, and the dimension in CAD: now 6 mm, needs at least 8 mm"></picture></td>
    <td width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/price-dark.jpg"><img src="assets/price.jpg" alt="Six ways of making the bracket with their prices, the price against the yearly volume, and what one part costs, line by line"></picture></td>
  </tr>
  <tr>
    <td><picture><source media="(prefers-color-scheme: dark)" srcset="assets/strip-dark.jpg"><img src="assets/strip.jpg" alt="Strip layout of the bracket with six stations"></picture></td>
    <td><picture><source media="(prefers-color-scheme: dark)" srcset="assets/die-dark.jpg"><img src="assets/die.jpg" alt="The die set of the bracket in 3D, taken apart"></picture></td>
  </tr>
</table>

Three pages that the app wrote: [the page to sign](examples/faulty-page-to-sign.html) and
[the full report](examples/faulty-feasibility-report.html) of this bracket, and
[the words of the press shop](examples/press-shop-words.html) with their drawings. Download them to see them in a browser, or look at them on the
[project page](https://ajumenon.com/sheet-metal-feasibility-checker/#sign).

## Quick start

### In the browser

Open **[the app](https://ajumenon.com/sheet-metal-feasibility-checker/app/)** and drop a STEP file on it, or pick one of
seven sample parts. The first one has a version 2, to see what a change costs. The file is read on your computer and never
uploaded. The [user guide](docs/how-to-use.md#1-the-web-app) goes from the STEP file to the meeting in ten minutes.

### On Windows, without internet

Download `SheetMetalChecker.exe` from the
[latest release](https://github.com/ajus00/sheet-metal-feasibility-checker/releases/latest) and start it. It is one file and
needs no installation. It is not signed, so Windows may stop it the first time: choose **More info**, then **Run anyway**.

### In Python

```bash
git clone https://github.com/ajus00/sheet-metal-feasibility-checker.git
cd sheet-metal-feasibility-checker
pip install -e "python[plots]"          # needs Node.js 18.3 or newer as well
```

```python
from sheetmetal_checker import check

res = check("samples/tray.step", material="dc01", volume=20000)
print(res.title)                         # Yes, if you change 2 things
for f in res.must_change:                # what, why, which dimension, what to do
    print(f["title"], "|", f["because"], "|", f["dimension"], "|", f["solutions"])

better = res.accept_all()                # the same part with every suggested change
print(better.price, better.best["name"])
for q in better.reasons:                 # why this strip layout
    print(q["question"], q["answer"], q["because"])
better.save("tray-checked")              # report, page to sign, DXF, strip and die as STEP
```

### From the command line

```bash
node tools/check.mjs samples/tray.step                         # the answer, the findings, prices, strip and die
node tools/check.mjs samples/tray.step -a -o tray-checked      # accept every change and save all files
```

### Notebooks

Seven Jupyter notebooks explain the method step by step, with the code and its output:

1. [Quick start](python/notebooks/01_quick_start.ipynb): from a STEP file to the answer, the changes and the page to sign
2. [From STEP to the flat pattern](python/notebooks/02_step_to_flat_pattern.ipynb): reading, meshing, recognising, unfolding
3. [Bending physics](python/notebooks/03_bending_physics.ipynb): strain, smallest radius, springback, V-die and force
4. [Material flow and rheology](python/notebooks/04_material_flow_and_rheology.ipynb): flow curve, strain rate, anisotropy, forming limits
5. [Deep drawing](python/notebooks/05_deep_drawing.ipynb): blank, draw ratio, draws, forces, thinning, earing
6. [Strip layout and progressive die](python/notebooks/06_strip_layout_and_progressive_die.ipynb): the search, the stations, the proof, the die and its checks
7. [Process selection and cost](python/notebooks/07_process_selection_and_cost.ipynb): every way of making a part, line by line

## How it works

```
STEP file ─► solid ─► mesh ─► thickness, skins, bends, formed shapes ─► flat pattern
          ─► proof: folded back, the flat pattern has to give the part again
          ─► measurements ─► 73 rules ─► findings, and changes tried on the part ─► answer
          ─► every way of carrying the part, priced ─► stations ─► proof of the strip
          ─► die set ─► press ─► checks ─► price and weeks ─► report, page to sign, STEP files
```

* **Geometry.** Faces that lie opposite each other at a constant distance give the thickness and the two skins of the sheet.
  The flat pattern unrolls every bend with the K-factor of DIN 6935, or with your own.
* **Rules.** Distances are measured in the flat pattern and in the part, and compared with limits from design guides, bend
  tables and material models. The [rule book](docs/design-rules.md) lists all 73 rules with limit, consequence and source.
* **Material.** Swift flow curve with strain rate, Hill 1948 yield locus, Keeler–Brazier forming limit, smallest radius after
  Datsko and Yang, springback as a band, limiting draw ratio for round cups.
* **Price.** `metal + press or machine time + set-up / batch + tooling / (volume × years)`. The die is priced from what it
  consists of. All rates are starting values that you can replace with your own.
* **Strip.** A complete search instead of a random one, so the same part always gets the same strip, with the reason for every choice
  and for every layout that was dropped.
* **Die.** Designed from the strip outwards. A small modeller builds exact solids, not triangles, and writes them as an AP214
  assembly.

[docs/method.md](docs/method.md) has every formula, and [docs/strip-and-die.md](docs/strip-and-die.md) explains the strip and
the die.

## How it was tested

* **Rules.** Each of the 73 rules is tried on a part that was drawn with a known fault, and the first suggested change has to
  solve it.
* **Whole engine.** About 13,000 checks on 7 sample parts and 81 test parts, and on 38 changed files of them: answers, prices, strips,
  dies, comparisons and every saved file.
* **Second CAD kernel.** 76 strips and 76 die sets of 47 parts were opened in OpenCascade: 11,159 placed parts, none invalid, none
  in the way of another.
* **Python.** The readable Python modules for reading, unfolding and forming physics are compared with the engine on 60 parts.
* **Documentation.** Its tables are written from the code, and its examples run as tests.

No strip or die from this app has been built and run yet, and no price was compared with a quote. If you have done either, please
[open an issue](https://github.com/ajus00/sheet-metal-feasibility-checker/issues).

<!-- samples -->
| Sample part | Answer | A part at 20,000 a year | Tools | Until the first parts |
|---|---|--:|--:|--:|
| Bracket with mistakes, 2 mm DC01 | Yes, if you change 4 things | $0.64 to 0.90 | $33,000 to 51,000 | 11 to 14 weeks |
| Good bracket, 2 mm DC01 | Yes, it can be made | $0.41 to 0.58 | $26,000 to 40,000 | 11 to 14 weeks |
| Drawn cup, 1 mm DC04 | Yes, it can be made | $0.79 to 1.11 | $48,000 to 73,000 | 14 to 19 weeks |
| Tray, 1.2 mm DC01 | Yes, if you change 2 things | $0.89 to 1.25 | $43,000 to 66,000 | 10 to 13 weeks |
| Aluminium channel, 2 mm 6061-T6 | Yes, if you change one thing | $0.58 to 0.82 | $34,000 to 52,000 | 11 to 14 weeks |
| Flat plate, 1.5 mm DC01 | Yes, if you change one thing | $0.26 to 0.37 | $12,500 to 21,000 | 6 to 8 weeks |
| Z-bracket, 1.5 mm DC01 | Yes, it can be made | $0.38 to 0.54 | $27,000 to 41,000 | 11 to 14 weeks |
<!-- end samples -->

## Repository

| Folder | What is in it |
|---|---|
| [`app/`](app) | The web app: `index.html`, the engine in `js/`, two geometry libraries in `lib/` (earcut, polygon-clipping), the sample parts |
| [`src/`](src) | The styles and the frame of the page, which `tools/build.py` turns into `app/index.html` |
| [`python/`](python) | The Python package, its tests and the seven notebooks |
| [`desktop/`](desktop) | The Windows app: a small Go program that shows the same page in a window of its own |
| [`tools/`](tools) | Command line check (`check.mjs`), OpenCascade test of STEP files (`check_step.py`), and the scripts that write the page, the tables, the pictures, the notebooks and the Windows app |
| [`samples/`](samples) | Seven sample parts as STEP files, one of them in two versions, drawn by `tools/make_samples.py` with CadQuery |
| [`tests/`](tests) | Tests of the engine and 81 test parts |
| [`docs/`](docs) | User guide, method, strip and die, rule book, sources |
| [`examples/`](examples) | A page to sign, a full report and the words of the press shop, as the app writes them |

### Development

There is one engine, in `app/js`: plain JavaScript modules without a framework. The page, the Windows app, the command line and
the Python package all run it.

```bash
python tools/build.py                       # app/index.html and app/samples/*.json, after a change in src/ or samples/
node tools/make_docs.mjs                    # tables, rule book and numbers of the documentation and the project page
node tools/make_pictures.mjs                # pictures and examples (needs Playwright)
node tests/js/run.mjs                       # tests of the engine, about four minutes; tests/README.md lists them
(cd tests/js && npm run reference)          # reference results for the Python tests, after a change of the engine
(cd python && pip install -e ".[test]" && pytest)
python tools/make_notebooks.py              # write and run the notebooks
python tools/build_desktop.py               # desktop/dist/SheetMetalChecker.exe, needs Go 1.22 or newer
```

GitHub runs the tests at every push ([`tests.yml`](.github/workflows/tests.yml)), builds the Windows app, tries it on Windows,
and attaches it to a release ([`windows-app.yml`](.github/workflows/windows-app.yml)). The build is reproducible: the same source
gives the same file.

## Limits

This is an early estimate from public design guides, textbook models and starting values, for the talk between design and
tooling. Prices are not quotes, the die is a first design and not a released drawing, and formulas do not replace a forming
simulation. Strength in use and wrinkles in box-shaped draws are not judged. Tolerances are read from STEP AP242 files with PMI;
for other files you enter the tight ones.
[All limits](docs/method.md#17-what-it-leaves-out).

Versions 2.0 and 2.1 were built on two reviews by AI agents, one in the role of a toolmaker with 20 to 30 years in the trade and one in the
role of a designer in their first two years. That does not replace a real toolmaker: confirm with yours.

## Research

This tool grew out of research on knowledge reuse in sheet metal forming tooling design at Jönköping University:
A. S. Menon, R. Stolt, F. Elgh, K.-J. Jonsson (2026), *A Framework for Knowledge Reuse in Sheet Metal Forming Tooling Design:
From Tacit Expertise to Data-Driven Decision*, Metals 16(9), 1043,
[doi:10.3390/met16091043](https://doi.org/10.3390/met16091043). [All sources](docs/references.md).

## Citation and licence

If you use the checker in your work, please cite it ([CITATION.cff](CITATION.cff)):

> Menon, A. S. (2026). *Sheet Metal Feasibility Checker* (version 2.1.0).
> https://github.com/ajus00/sheet-metal-feasibility-checker

MIT licence, see [LICENSE](LICENSE). Bundled libraries keep their own licences: earcut (ISC) and polygon-clipping (MIT);
three.js (MIT) is loaded from a CDN. The Windows app also contains three.js and the Inter typeface; the licences of everything in
it are linked at the bottom of its page.
