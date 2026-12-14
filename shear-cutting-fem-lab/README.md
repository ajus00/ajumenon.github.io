<p align="center">
  <img src="assets/og-image.png" width="760" alt="Shear Cutting FEM Lab: 3D finite-element cut-away of a punch piercing high-strength steel sheet">
</p>

# Shear Cutting FEM Lab

Finite-element simulation of punching and blanking for high-strength steel sheet: cutting-edge design, cut-edge
quality, tool stress, tool wear and production life. Run it in the browser, as a desktop program or from Python. All
three use the same solver, so they give the same numbers.

**[Open the simulator](https://ajumenon.com/shear-cutting-fem-lab/app/)** · [Website](https://ajumenon.com/shear-cutting-fem-lab/) · [Downloads](https://github.com/ajus00/ajumenon.github.io/releases/tag/shear-cutting-fem-lab-v2.0.0) ·
[Python notebook](python/notebooks/ShearCuttingFEM.ipynb) · [Method and validation](METHOD.md)

> Sheet steel keeps getting stronger and thicker, and design rules made for mild steel no longer hold: cutting edges
> chip and wear out fast. This tool simulates the cut and predicts how long a given punch and die last.

## What it does

| | |
|---|---|
| **Simulate the cut** | Explicit FE (axisymmetric hole or plane-strain straight cut) with J2 plasticity, strain-rate and thermal softening, adiabatic heating and ductile fracture. Animated 3D cut-away and section views of strain, stress, triaxiality, damage and temperature. |
| **Design the cutting edge** | Sharp, radius, chamfer, double chamfer or a profile you draw point by point, each corner with its own radius; land with relief and a punch face angle. The FE contact uses the exact outline. |
| **Read the cut edge** | Rollover, burnish, fracture and fracture angle measured on the FE edge of the hole and the slug; burr from the rounding of the edge that forms it. |
| **Check the tools** | Contact pressure and Archard wear along punch and die, elastic edge stress at peak force, chipping screening for six tool steels. |
| **Predict tool life** | Wear-evolution study: the worn outlines are simulated again at five wear states, giving burr growth, strokes per regrind and a ranking of tool steels × coatings. |
| **Plan production** | Regrinds left, strokes and days until replacement, tooling cost per 1000 parts with your press data. |
| **Find a better design** | Optimisation study over clearance and a second variable (edge radius, chamfer, thickness, material, die radius, friction). |
| **Material library** | 19 sheet grades from DC04 to 1700 MPa martensitic steel (six AHSS with measured data), or your own tensile data. |

<p align="center">
  <img src="assets/designer.webp" width="49%" alt="Tool designer with a drawn punch edge">
  <img src="assets/section-damage.webp" width="38%" alt="Section view of the cut zone coloured by ductile damage">
</p>
<p align="center">
  <img src="assets/life-burr.webp" width="44%" alt="Burr on the part growing with strokes up to the regrind limit">
  <img src="assets/life-worn.webp" width="44%" alt="Worn punch edge at six wear states">
</p>

## Quick start

### In the browser

Open the simulator on the website. Nothing is installed and no data leaves your computer: the FE solver runs in your
browser in a background thread. Settings are remembered locally.

### Desktop program (Windows, macOS, Linux)

Download one file from the [release page](https://github.com/ajus00/ajumenon.github.io/releases/tag/shear-cutting-fem-lab-v2.0.0) and run it:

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
git clone --depth 1 https://github.com/ajus00/ajumenon.github.io.git
cd ajumenon.github.io/shear-cutting-fem-lab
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

    study = lab.life_study(material="dp980", thickness=1.5, quality="fast")
    e = study.evaluate(tool_steel="pm4e", coating="tialn", part="hole",
                       production=dict(spm=30, oee=70, allowP=3.0, allowD=2.0))
    print(e["ev"]["Ng"], "strokes per regrind;", e["prod"]["cost1000"], "€ per 1000 parts")
```

The Python package runs the JavaScript solver in an embedded V8 engine (`mini-racer`); no Node.js is needed.
The notebook shows every feature: one simulation, tool-edge designs, a clearance study, a custom material, the
wear-evolution study and production life.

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

Full equations, validation runs and limits: [METHOD.md](METHOD.md).

### Validation (excerpt)

| Check | Result |
|---|---|
| Ideal-plastic cut, plane strain | F/(σy·t) = 0.62–0.65 (pure shear limit 0.58) |
| Mesh convergence, DP980 | F 0.84 / 0.82 / 0.83 · Rm·L·t, burnish 22 / 21 / 20 % for 3008 / 4664 / 7080 elements |
| Force coefficient vs strength | DC04 1.15, DP780 0.94, DP980 0.82, MS1500 0.73 (falls with strength, as reported) |
| Clearance, DP980 6 → 18 % | force −7 %, rollover 2 → 7 % of *t* |
| Wear evolution, DP980 | punch edge rounding 20 → 88 µm at 44 µm wear depth |

### Limits

2D geometry; zone heights resolve to one element; burrs below one element come from the edge-rounding model, which
you calibrate with one measured burr; wear coefficients are assumed, so calibrate absolute tool life with one observed
regrind interval. Compare designs on the same basis. See [METHOD.md](METHOD.md#10-limits).

## Repository layout

```
├── src/                    simulator source: solver.js (FE), data.js (materials, tools), models.js (life,
│   │                       chipping, production), viewer.js (3D), designer.js, charts.js, app.js, index.src.html
│   ├── site/index.html     website landing page
│   └── vendor/three.min.js three.js r128 (MIT)
├── index.html, app/, assets/   the website: landing page, simulator and pictures (served at https://ajumenon.com/shear-cutting-fem-lab/)
├── desktop/                Go launcher that embeds the simulator (main.go, web/app.html, winres/icon.png)
├── python/                 scfem package, notebook and tests
├── tests/js/               Node.js regression and validation scripts
├── tools/                  screenshot and notebook generators
├── build.py                builds index.html, app/, desktop/web/ and python/scfem/js/ from src/
├── project.json            name, version, GitHub and download links used by the build
└── METHOD.md               model, validation and limits
```

## Building from source

Requirements: Python 3.9+ (build script), Go 1.21+ (desktop program), Node.js 18+ (JS tests, optional).

```bash
python3 build.py                     # web app, landing page, desktop page, Python copies of the solver

# desktop program (from desktop/; cross-compiles from any system)
cd desktop
GOOS=windows GOARCH=amd64 go build -trimpath -ldflags "-s -w -H windowsgui -X main.version=2.0.0" -o ShearCuttingFEMLab-windows-x64.exe .
CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags "-s -w -X main.version=2.0.0" -o ShearCuttingFEMLab-linux-x64 .
# or: ./build.sh  (all five systems into dist/release)

# tests
node tests/js/smoke.js               # fast assertions (about 15 s)
node tests/js/validate.js            # validation runs (a few minutes), writes /tmp/validation.json
pytest python/tests

# regenerate the notebook (and run it so outputs are stored)
python3 tools/make_notebook.py --execute
```

## Publishing

This project lives in the `shear-cutting-fem-lab/` folder of the repository behind [ajumenon.com](https://ajumenon.com/),
which GitHub Pages serves from the `main` branch.

1. **Links.** `project.json` holds the links (`repo`, `files`, `releases`, `website`, `download_base`) and the
   author. After a change run `python3 build.py`; it rewrites this README, `CITATION.cff`, `LICENSE`, the website and
   the notebook link. (Edit the templates in `src/templates/`, not the generated files.)
2. **Website.** `python3 build.py` writes `index.html` and `app/` in this folder; pushing to `main` publishes them.
3. **Desktop downloads.** Build the five files with `desktop/build.sh` and attach them to a GitHub release tagged
   `shear-cutting-fem-lab-vX.Y.Z`, then set `releases` and `download_base` in `project.json` to that tag.

## Citing

If the software helps your research, please cite it (see [CITATION.cff](CITATION.cff)):

```bibtex
@software{scfem,
  title   = {Shear Cutting FEM Lab},
  author  = {Aju Sukumaran Menon},
  version = {2.0.0},
  year    = {2026},
  url     = {https://github.com/ajus00/ajumenon.github.io/tree/main/shear-cutting-fem-lab}
}
```

## License

[MIT](LICENSE). three.js © 2010–2021 three.js authors, MIT licence. Material data come from the cited data sheets and
publications; check them against your own coil before quantitative use.
