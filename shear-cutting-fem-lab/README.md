<p align="center">
  <img src="docs/assets/og-image.png" width="760" alt="Shear Cutting FEM Lab: 3D finite-element cut-away of a punch piercing high-strength steel sheet">
</p>

# Shear Cutting FEM Lab

Finite-element simulation of punching and blanking for high-strength steel sheet: cutting-edge design, cut-edge
quality, tool stress, tool wear and production life, in 2D for round holes and straight cuts and in **true 3D for
rectangular, square, slotted and round punches**. Run it in the browser, as a desktop program or from Python. All three
use the same solver, so they give the same numbers.

**[Open the simulator](https://ajumenon.com/shear-cutting-fem-lab/app/)** · [Website](https://ajumenon.com/shear-cutting-fem-lab/) · [Downloads](https://github.com/ajus00/shear-cutting-fem-lab/releases/latest) ·
[Python notebook](python/notebooks/ShearCuttingFEM.ipynb) · [Method and validation](METHOD.md) ·
[User guide](#user-guide) · [Changelog](CHANGELOG.md)

> Sheet steel keeps getting stronger and thicker, and design rules made for mild steel no longer hold: cutting edges
> chip and wear out fast. This tool simulates the cut and predicts how long a given punch and die last.

## What it does

| | |
|---|---|
| **Simulate the cut** | Explicit FE (axisymmetric hole or plane-strain straight cut) with J2 plasticity, strain-rate and thermal softening, adiabatic heating and ductile fracture. Animated 3D cut-away and section views of strain, stress, triaxiality, damage and temperature. |
| **Shaped punches in 3D** | True 3D FE on tetrahedra for rectangle, square, slot and round punches: whole-punch force, and force per mm, rollover, burnish and fracture along the cut line from the straight side into the corner. Same material law, fracture criterion and cutting edges as the 2D model. |
| **Design the cutting edge** | Sharp, radius, chamfer, double chamfer or a profile you draw point by point, each corner with its own radius; land with relief and a punch face angle. The FE contact uses the exact outline. |
| **Read the cut edge** | Rollover, burnish, fracture and fracture angle measured on the FE edge of the hole and the slug; burr from the rounding of the edge that forms it. |
| **Check the tools** | Contact pressure and Archard wear along punch and die, elastic edge stress at peak force, chipping screening for six tool steels. |
| **Predict tool life** | Wear-evolution study: the worn outlines are simulated again at five wear states, giving burr growth, strokes per regrind and a ranking of tool steels × coatings. |
| **Plan production** | Regrinds left, strokes and days until replacement, tooling cost per 1000 parts with your press data. |
| **Find a better design** | Optimisation study over clearance and a second variable (edge radius, chamfer, thickness, material, die radius, friction). |
| **Material library** | 19 sheet grades from DC04 to 1700 MPa martensitic steel (six AHSS with measured data), or your own tensile data. |

<p align="center">
  <img src="docs/assets/shape3d.webp" width="60%" alt="3D model of a rectangular punch corner cutting DP980 sheet: section at the cut-off plane coloured by plastic strain, punch above and die below">
</p>
<p align="center">
  <img src="docs/assets/designer.webp" width="49%" alt="Tool designer with a drawn punch edge">
  <img src="docs/assets/section-damage.webp" width="38%" alt="Section view of the cut zone coloured by ductile damage">
</p>
<p align="center">
  <img src="docs/assets/life-burr.webp" width="44%" alt="Burr on the part growing with strokes up to the regrind limit">
  <img src="docs/assets/life-worn.webp" width="44%" alt="Worn punch edge at six wear states">
</p>

## Quick start

### In the browser

Open the simulator on the website. Nothing is installed and no data leaves your computer: the FE solver runs in your
browser in a background thread. Settings are remembered locally.

### Desktop program (Windows, macOS, Linux)

Download one file from the [latest release](https://github.com/ajus00/shear-cutting-fem-lab/releases/latest) and run it:

| System | File |
|---|---|
| Windows 10/11 (x64) | `ShearCuttingFEMLab-windows-x64.exe` |
| Windows on Arm | `ShearCuttingFEMLab-windows-arm64.exe` |
| macOS, Apple silicon | `ShearCuttingFEMLab-macos-arm64` |
| macOS, Intel | `ShearCuttingFEMLab-macos-x64` |
| Linux (x64) | `ShearCuttingFEMLab-linux-x64` |

The program carries the complete simulator, works offline, opens it in your default browser on a local address
(127.0.0.1) and quits by itself a few seconds after you close the tab.

The files are not code-signed. **Windows** shows "Windows protected your PC" once: choose *More info*, then
*Run anyway*. On **macOS**, right-click the file and choose *Open* (or run `xattr -d com.apple.quarantine <file>`), and
on macOS and Linux make it executable with `chmod +x <file>`. Options: `--keep` (stay running), `--port 8080`,
`--no-browser`, `--version`.

### Python and Jupyter

```bash
git clone https://github.com/ajus00/shear-cutting-fem-lab.git
cd shear-cutting-fem-lab
pip install ./python            # installs the scfem package (mini-racer, numpy, matplotlib, pandas)
jupyter lab python/notebooks/ShearCuttingFEM.ipynb
```

```python
import scfem

with scfem.Lab() as lab:
    res = lab.simulate(material="dp980", thickness=2.0, punch_diameter=10, clearance=10,
                       punch=scfem.Chamfer(0.15, angle=45), die=scfem.Radius(0.03), quality="fast")
    print(res.summary["peak_force_kN"], res.summary["hole_burnish_pct"])
    res.plot_field("vm")

    r3 = lab.simulate_3d(shape="rect", length=20, width=10, corner_radius=2,      # true 3D, about 30 s
                         material="dp980", thickness=1.5, clearance=10, quality="fast")
    print(r3.summary["peak_force_kN"], r3.summary["rollover_corner_pct"], r3.summary["rollover_straight_pct"])
    r3.plot_outline()                                                               # zones along the cut line

    study = lab.life_study(material="dp980", thickness=1.5, quality="fast")
    e = study.evaluate(tool_steel="pm4e", coating="tialn", part="hole",
                       production=dict(spm=30, oee=70, allowP=3.0, allowD=2.0))
    print(e["ev"]["Ng"], "strokes per regrind;", e["prod"]["cost1000"], "€ per 1000 parts")
```

The Python package runs the JavaScript solver in an embedded V8 engine (`mini-racer`); no Node.js is needed.
The notebook shows every feature: one simulation, tool-edge designs, a clearance study, a custom material, the
wear-evolution study and production life.

## User guide

The simulator is one page. Work from the top: set up the cut, run it, then read the results and plan the tools. Every
input keeps its value in your browser between visits.

### 1. Simulate (2D)

| Input | Meaning |
|---|---|
| Material | Sheet grade from the library (19 grades, six AHSS with measured data) or your custom tensile data |
| Thickness *t* | Sheet thickness in mm |
| Cut geometry | **Round hole** (axisymmetric, give the punch diameter) or **Straight cut** (plane strain, per mm of cut line) |
| Clearance | Gap between punch and die per side, in % of *t* (10 % on 2 mm = 0.2 mm) |
| Punch edge, die edge | Sharp, radius, chamfer, double chamfer or a drawn profile; full control in **Tool design** |
| Lubrication, punch speed | Friction coefficient μ and the real punch speed for strain rate and heating |
| Tool material, coating | Used by tool stress, chipping screening and wear |
| Solver | Fast (16 rows through *t*), Standard (22) or Fine (30) |

**Run simulation** solves the cut in a background thread (a few seconds). The viewport shows the cut in 3D (the 2D
solution revolved or extruded) or in section; pick the field (plastic strain, von Mises, maximum principal stress,
pressure, triaxiality, damage, temperature), scrub or play the stroke, switch the tools and the mesh on or off, and colour
the tools by wear. The cards beside it give peak force, the hole edge (rollover, burnish, fracture, burr), the
wear-limited tool life and the punch edge loading.

### 2. Shaped punch in 3D

| Input | Meaning |
|---|---|
| Shape | **Rectangle** (length × width, corner radius), **Square** (side, corner radius), **Slot** (length × width, fully rounded ends) or **Round** (diameter) |
| Solver | Fast (8 rows through *t*, about 30 s), Standard (10 rows, 1–2 min), Fine (14 rows, several minutes) |

Sheet, thickness, clearance, edges, lubricant and speed come from **Simulate**. The sketch shows the outline and the
modelled region: a quarter of the punch, with the straight sides cut off 2.5 *t* from the corner when they are longer.
**Run 3D simulation** returns:

- **Peak punch force** of the whole punch, with the handbook value 0.8 · Rm · L · t and the force coefficient;
- **Force per mm** on the straight side and in the corner at peak force;
- **Hole edge** rollover, burnish and fracture on the straight side and in the corner;
- **Separation** stroke and cutting work;
- charts of force against stroke and of force and edge zones **along the cut line** (corner shaded);
- the 3D view: *Section* looks at the cut-off plane (a through-thickness section of the straight cut), *Corner* at the
  corner from outside, *Overview* at the whole model; *Whole punch* mirrors the quarter when it is modelled in full.

Use 3D for corner and shape effects and 2D for zone heights of round holes and straight cuts (finer mesh). Tool life,
the advisor and the optimisation study use the 2D model.

### 3. Tool design

Edit the punch and die edges in a drawing of the cut zone. Radius, chamfer (length, angle, corner radius) and double
chamfer are parametric; **Draw** lets you place points (drag them, double-click to add one) and give each corner its own
radius. Behind the edge: a straight **land** with a **relief** angle (die opening or punch back taper) and a concave
**face angle** on the punch. The outline drawn is exactly the contact surface used by the FE model, in 2D and in 3D.

### 4. Results

Force against stroke with marks for crack onset and separation, and a shear-angle estimate (single or rooftop angle,
sectional superposition of the FE force per mm); contact pressure and wear along each tool edge; elastic stress in the
punch and die edge at peak force; the measured edge profile of the hole and the slug with rollover, burnish, fracture
and fracture angle; numerics (elements, steps, energy ratio). Copy the force curve as CSV or the summary as JSON.

### 5. Tool life

The wear study runs six FE simulations: new tools and five wear states, with Archard wear from the FE contact applied to
both edges. Set the part (hole or blank), the burr limit and the wear limit; the study returns burr growth against
strokes, strokes per regrind (burr- or wear-limited), the worn edge shapes and a ranking of every tool steel × coating.
With your press data (strokes per minute, OEE, hours per day, regrind allowances and removal, downtime, prices) it gives
regrinds left, production days until replacement and tooling cost per 1000 parts.

### 6. Advisor and optimisation

The **advisor** turns the current run into recommendations on edge stress, coating, punch buckling, breakthrough shock
and lubrication, each with its source, and ranks the tool steels for this cut. **Optimise** runs one FE simulation per
combination of clearance and a second variable (punch edge radius, chamfer length, thickness, material, die radius or
friction) in parallel threads, and scores each design on wear-limited tool life, chipping safety, edge quality and force
with weights you set.

### 7. Materials and tooling

The material table lists Rp0.2, Rm, uniform elongation Ag, total elongation A80, true fracture strain and hardness,
marked *measured* or *typical*. Click a row to load it; enter your own coil as a custom material (Rp0.2, Rm, Ag, A80 and
the true fracture strain ln(A0/Af) from the fracture area of a tensile test). **Tooling** lists tool steels and
coatings with hardness, yield strength, toughness, wear coefficients and friction factors; set the base wear
coefficient and calibrate the absolute life with one observed regrind interval.

### Reading the results

| Term | Meaning |
|---|---|
| Rollover | Rounded zone where the sheet bent into the gap before shearing; depth in % of *t*. Grows with clearance; larger at convex corners of a blank, smaller at the corners of a hole |
| Burnish | Smooth band sheared by the tool flank before the crack runs through. More burnish = better edge for hole expansion and fatigue |
| Fracture | Rough inclined band where the crack separated the sheet: *t* − rollover − burnish |
| Burr | Lip on the die side of the hole (punch side of the blank), from the rounding of the edge that forms it |
| Force coefficient | Peak force / (Rm · L · t); handbook 0.8, simulated values fall with strength |
| Triaxiality | Mean stress / von Mises stress: about 0 in shear, 0.33 in uniaxial tension, negative in compression |
| Damage | Cockcroft–Latham damage, 0 to 1; elements are removed at 1 and form the crack |
| Kinetic energy ratio | Kinetic / internal energy of the explicit run; below about 5 % the result is quasi-static |

## How it works

1. **Material:** Swift–Voce hardening fitted to Rp0.2, Rm and Ag (Considère), Johnson–Cook rate and temperature terms.
2. **Cut:** explicit updated-Lagrangian FE on crossed triangles with average nodal pressure, variable mass scaling and
   heat conduction at the real punch speed.
3. **Fracture:** normalised Cockcroft–Latham criterion with the true fracture strain of the sheet; element deletion and
   node splitting at crack tips.
4. **Tools:** rigid profiles with Coulomb friction; elastic FE of the edge at peak force; Kitagawa–Takahashi chipping
   screening.
5. **Wear:** Archard's law on the FE wear work (force × slip per area); worn outlines simulated again; strokes mapped
   to any tool steel and coating; face regrinding sets the production life.
6. **3D model:** a quarter of the punch on linear tetrahedra with average nodal pressure (the 3D form of the 2D
   element), a mesh band that follows the punch outline and is graded across the clearance gap exactly as the 2D
   section, the 2D edge profiles swept along the outline, the same material law and fracture criterion. Long straight
   sides end on plane-strain planes 2.5 *t* from the corner and are added back to the force.

Full equations, validation runs and limits: [METHOD.md](METHOD.md).

### Validation (excerpt)

| Check | Result |
|---|---|
| Ideal-plastic cut, plane strain | F/(σy·t) = 0.62–0.65 (pure shear limit 0.58) |
| Mesh convergence, DP980 | F 0.84 / 0.82 / 0.83 · Rm·L·t, burnish 22 / 21 / 20 % for 3008 / 4664 / 7080 elements |
| Force coefficient vs strength | DC04 1.15, DP780 0.94, DP980 0.82, MS1500 0.73 (falls with strength, as reported) |
| Clearance, DP980 6 → 18 % | force −7 %, rollover 2 → 7 % of *t* |
| Wear evolution, DP980 | punch edge rounding 20 → 88 µm at 44 µm wear depth |
| 3D against 2D, DP980 1.5 mm | round Ø10: F 0.80 vs 0.86 · Rm·L·t; straight side of a rectangle: 0.81 vs 0.85 · Rm·t (plane strain); rollover within one element |
| 3D corner effect, 20 × 12 mm | hole-corner rollover 0.15× / 0.24× / 0.46× and burnish 1.29× / 1.30× / 1.23× the straight side for R 0.75 / 1.5 / 3 mm |

### Limits

The 2D model covers round holes and straight cuts; the 3D model covers rectangle, square, slot and round punches with a
coarser mesh (use it for corner and shape effects, 2D for zone heights). Zone heights resolve to one element; burrs below one element come from the edge-rounding model, which
you calibrate with one measured burr; wear coefficients are assumed, so calibrate absolute tool life with one observed
regrind interval. Compare designs on the same basis. See [METHOD.md](METHOD.md#10-limits).

## Repository layout

```
├── src/                    simulator source: solver.js (2D FE), solver3d.js (3D FE of shaped punches), data.js
│   │                       (materials, tools), models.js (life, chipping, production), viewer.js (3D view of the 2D
│   │                       result), shape3d.js (3D punch section and viewer), designer.js, charts.js, app.js,
│   │                       index.src.html
│   ├── site/index.html     website landing page
│   └── vendor/three.min.js three.js r128 (MIT)
├── docs/                   the website (GitHub Pages): index.html, app/ (simulator), assets/
├── desktop/                Go launcher that embeds the simulator (main.go, web/app.html, winres/icon.png)
├── python/                 scfem package, notebook and tests
├── tests/js/               Node.js regression and validation scripts
├── tools/                  screenshot and notebook generators
├── build.py                builds docs/, desktop/web/ and python/scfem/js/ from src/
├── project.json            name, version, GitHub and download links used by the build
└── METHOD.md               model, validation and limits
```

## Building from source

Requirements: Python 3.9+ (build script), Go 1.21+ (desktop program), Node.js 18+ (JS tests, optional).

```bash
python3 build.py                     # web app, landing page, desktop page, Python copies of the solver

# desktop program (from desktop/; cross-compiles from any system)
cd desktop
GOOS=windows GOARCH=amd64 go build -trimpath -ldflags "-s -w -H windowsgui -X main.version=2.1.0" -o ShearCuttingFEMLab-windows-x64.exe .
CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags "-s -w -X main.version=2.1.0" -o ShearCuttingFEMLab-linux-x64 .
# or: ./build.sh  (all five systems into dist/release)

# tests
node tests/js/smoke.js               # fast assertions (about 15 s)
node tests/js/validate.js            # validation runs (a few minutes), writes /tmp/validation.json
node tests/js/smoke3d.js             # 3D solver assertions (about 1 min)
node tests/js/validate3d.js std      # 3D against 2D and corner-radius study (about 10 min), writes /tmp/validation3d.json
pytest python/tests

# regenerate the notebook (and run it so outputs are stored)
python3 tools/make_notebook.py --execute
```

## Publishing

1. **Set your links.** Edit `project.json` (`repo`, `website`, `download_base`, `author`, `affiliation`), then run
   `python3 build.py`. It rewrites this README, `CITATION.cff`, `LICENSE`, the website and the notebook link.
   (Edit the templates in `src/templates/`, not the generated files.)
2. **Website.** The site is served at https://ajumenon.com/shear-cutting-fem-lab/ from the `shear-cutting-fem-lab/` folder of
   [ajus00/ajumenon.github.io](https://github.com/ajus00/ajumenon.github.io). After a change, run `python3 build.py`
   and copy `docs/` into that folder.
3. **Desktop downloads.** Push a tag such as `v2.1.0`; the `release.yml` workflow builds the five desktop files (with
   the Windows icon) and attaches them to a GitHub release. The website's download buttons point to
   `releases/latest/download/…`, so they always serve the newest release.
4. **Your own website.** Copy the `docs/` folder to any static web host. To serve the downloads from there too, put the
   desktop files in a folder and set `download_base` in `project.json` to its address.

## Citing

If the software helps your research, please cite it (see [CITATION.cff](CITATION.cff)):

```bibtex
@software{scfem,
  title   = {Shear Cutting FEM Lab},
  author  = {Aju Sukumaran Menon},
  version = {2.1.0},
  year    = {2026},
  url     = {https://github.com/ajus00/shear-cutting-fem-lab}
}
```

## License

[MIT](LICENSE). three.js © 2010–2021 three.js authors, MIT licence. Material data come from the cited data sheets and
publications; check them against your own coil before quantitative use.
