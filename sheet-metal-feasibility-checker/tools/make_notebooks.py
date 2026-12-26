"""Builds the Jupyter notebooks in python/notebooks and runs them so they ship with outputs.

    python tools/make_notebooks.py            # write and execute all notebooks
    python tools/make_notebooks.py --no-run   # write them without running

Needs nbformat and nbconvert (pip install jupyter).
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

import nbformat as nbf

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "python" / "notebooks"

SETUP = '''import sys
from pathlib import Path

# find the repository root (the folder with samples/) and use the package without installing it
ROOT = next(p for p in [Path.cwd(), *Path.cwd().parents] if (p / "samples").is_dir())
sys.path.insert(0, str(ROOT / "python"))
SAMPLES = ROOT / "samples"

import math
import textwrap
import numpy as np
import matplotlib.pyplot as plt
from IPython.display import SVG
from sheetmetal_checker import check, compare, load_part, materials as Mt, plots as P
%matplotlib inline
plt.rcParams.update({"figure.dpi": 100, "font.size": 9})'''


# short helpers the later cells use
SAY = '''def say(text, pad="    "):
    print(textwrap.fill(text, 100, initial_indent=pad, subsequent_indent=pad))

def figure(value, unit):
    if not isinstance(value, str):
        value = f"{math.floor(value + 0.5):,d}" if value >= 100 else f"{value:.3g}"
    return f"{value} {unit or \'\'}".strip()'''


def md(s):
    return nbf.v4.new_markdown_cell(s.strip("\n"))


def code(s):
    return nbf.v4.new_code_cell(s.strip("\n"))


def notebook(cells):
    nb = nbf.v4.new_notebook()
    nb.metadata["kernelspec"] = {"name": "python3", "display_name": "Python 3", "language": "python"}
    nb.metadata["language_info"] = {"name": "python"}
    nb.cells = cells
    for i, c in enumerate(cells, 1):  # the same names at every run, so that git shows only what really changed
        c["id"] = f"cell-{i:02d}"
    return nb


def tidy(nb):
    """What a cell printed may arrive in pieces: put them together, so that every run writes the same file."""
    for c in nb.cells:
        whole = []
        for o in c.get("outputs", []):
            if whole and o.output_type == "stream" and whole[-1].output_type == "stream" and whole[-1].name == o.name:
                whole[-1].text += o.text
            else:
                whole.append(o)
        if c.cell_type == "code":
            c.outputs = whole
    return nb


NOTEBOOKS = {}

# --------------------------------------------------------------------------- 01
NOTEBOOKS["01_quick_start"] = [
    md("""
# 1. Quick start: from a STEP file to an answer

The checker reads a STEP model of a sheet metal part and answers what a tooling department is asked in a design
review:

* **Can it be made?** One of four answers: yes, yes if something changes, ask tooling, or no.
* **What has to change?** Every finding says why, which dimension in CAD, and what it has to be.
* **How, and at what price?** Every way of making it at your yearly volume, with the price as a range.
* **What does the die look like?** The strip station by station and a complete die set with STEP files (notebook 6).
* **How was that found?** Every number carries its formula, its reason and its source.

`check` runs the web app's own engine with [Node.js](https://nodejs.org) 18.3 or newer, so Python and the app always
give the same answer. The later notebooks open up the steps in plain Python: STEP and the flat pattern (2), bending
(3), material flow (4), deep drawing (5), strip and die (6), price (7).
"""),
    code(SETUP),
    code(SAY),
    md("""
## Check a part

The sample `faulty.step` is a bracket with four typical mistakes in it.
"""),
    code('''part = load_part(SAMPLES / "faulty.step")
P.plot_part(part);'''),
    code('''res = check(SAMPLES / "faulty.step", material="dc01", volume=20000)
print(res.summary)'''),
    md("""
## What has to change

Each finding names the dimension in CAD, what it is now and what it has to be, and offers solutions.
"""),
    code('''for f in res.must_change:
    print(f["title"])
    say(f["because"])
    d = f["dimension"]
    print(f"    {d['what']}: now {d['now_mm']}, needs {d['kind']} {d['needed_mm']} mm")
    print("    solutions: " + " | ".join(f["solutions"]) + "\\n")'''),
    md("""
## Accept the changes

`accept` takes one change by its text, `accept_all` every necessary one. The part is checked again with them, because
solving one thing can move another.
"""),
    code('''one = res.accept("Flange 2 mm longer")
print(one.title)
better = res.accept_all()
print(better.title)
for c in better.changes:
    print(f"  {c['change']}" + ("" if c["in_cad"] else "  (nothing to change in CAD)"))'''),
    code('''SVG(data=better.file("flat.svg"))'''),
    md("""
What was checked and passed counts as much as what failed, and so does what nobody checked:
"""),
    code('''for r in better.data["rules_passed"]:
    print(f"passed   {r['rule']}: {r['result']}" + ("  (close to the limit)" if r["close_to_the_limit"] else ""))
for u in better.data["not_checked"]:
    print(f"not checked   {u['what']}: {u['why']}")'''),
    md("""
## Save the result

`save` writes everything the app saves: the report, one page to sign, the data as JSON, the list of changes, the flat
pattern as DXF and SVG, and the strip and the die as STEP files. From a terminal the same run is

```bash
python -m sheetmetal_checker samples/faulty.step --material dc01 --volume 20000 --accept-all --out faulty-checked
```
"""),
    code('''import tempfile
for f in better.save(tempfile.mkdtemp()):
    print(f"{f.name:34s} {f.stat().st_size / 1024:6.0f} KB")'''),
    md("""
## Compare two versions

After CAD has changed the part, the new file can be compared with the old one: what is different, which of the changes
the old file needed are done, which stations of an existing die have to be opened, and what that costs. The later the
change, the dearer it is.
"""),
    code('''V = ROOT / "tests" / "parts"
q = compare(V / "02-bracket-slots.step", V / "20-bracket-holes-moved-4.5.step")
for c in q["changes"]:
    print(f"{c['what']}: {c['was']} to {c['now']} {c['unit']}")
for c in q["agreed_changes"]:
    print(f"{c['state']}: {c['change']}")
die = q["existing_die"]
print(die["answer"])
for s in die["cost_of_the_change"]:
    print(f"{s['stage']}: about ${s['amount']:,.0f}")'''),
    md("""
## All seven sample parts
"""),
    code('''MATS = {"faulty": "dc01", "tray": "dc01", "l-bracket": "dc01", "z-bracket": "dc01", "u-channel": "al6061t6",
        "flat-plate": "dc01", "drawn-cup": "dc04"}
print(f"{'sample':11s} {'t mm':>5s}  {'answer as drawn':34s} {'made with':32s} {'a part':>12s}")
for name, mat in MATS.items():
    a = check(SAMPLES / f"{name}.step", mat, 20000)
    b = a.accept_all()
    print(f"{name:11s} {a.data['thickness_mm']:5.2f}  {a.title:34s} {b.best['name']:32s} {b.price:8.2f} USD")'''),
]

# --------------------------------------------------------------------------- 02
NOTEBOOKS["02_step_to_flat_pattern"] = [
    md("""
# 2. From STEP to the flat pattern

A sheet metal part arrives as a boundary representation (B-rep) in a STEP file. This notebook
follows the model through the four steps that turn it into a flat pattern the rules can measure:

1. **Read STEP** (ISO 10303-21 text, AP203, AP214 or AP242): entities, units, the B-rep tree.
2. **Mesh** each face from its own surface equation.
3. **Recognise sheet metal**: thickness, the two skins, bends and their radii.
4. **Unfold**: bend allowance with the DIN 6935 K-factor, faces laid flat into one outline.

The code here is the plain Python twin of the app's reader. The tests compare both on 60 parts. Threaded collars,
embosses, louvres, lanced tabs and drawn pans are read by the app's engine alone.
"""),
    code(SETUP),
    md("""
## 1. Reading STEP

A STEP file is a list of numbered entities. The solid is a tree:
`MANIFOLD_SOLID_BREP → CLOSED_SHELL → ADVANCED_FACE → FACE_BOUND → EDGE_LOOP → ORIENTED_EDGE →
EDGE_CURVE → (LINE | CIRCLE | B_SPLINE_CURVE …)`, and every face points to its surface
(`PLANE`, `CYLINDRICAL_SURFACE`, `CONICAL_SURFACE`, `SPHERICAL_SURFACE`, `TOROIDAL_SURFACE`,
`B_SPLINE_SURFACE`). The reader resolves the tree, converts units to millimetres and samples
every edge into a polyline.
"""),
    code('''from collections import Counter
part = load_part(SAMPLES / "u-channel.step")
m = part.model
print("schema:", m.schema, "| unit:", m.unit_name, "| written by:", m.originating_system)
print("entities:", len(m.ents))
ents = m.ents.values() if isinstance(m.ents, dict) else m.ents
for name, n in Counter(e.type for e in ents).most_common(10):
    print(f"  {name:28s} {n:4d}")'''),
    code('''an = part.analysis
kinds = Counter(f.kind for f in an.faces)
print(f"{len(an.faces)} faces:", dict(kinds))
print(f"{'face':>4s} {'surface':8s} {'area mm2':>9s} {'skin':>5s} {'side':>4s}")
for f in an.faces[:12]:
    print(f"{f.idx:4d} {f.kind:8s} {f.area:9.1f} {str(f.skin):>5s} {f.side:4d}")'''),
    md("""
## 2. Meshing

Each face's trimming loops are mapped into the parameter plane of its surface (for a cylinder,
angle × height), triangulated there with a constrained Delaunay triangulation and mapped back
with the exact surface equation. The mesh gives each face an area and a set of normal samples,
which the recognition uses for curved and free-form faces.
"""),
    code('''mesh = part.mesh
print(f"{len(mesh.positions)} vertices, {len(mesh.triangles)} triangles, {len(mesh.face_ranges)} faces")
P.plot_part(part);'''),
    md("""
## 3. Recognising sheet metal

* **Thickness.** Pairs of faces that face each other at a constant distance: parallel planes
  with opposite normals, or coaxial cylinders whose radii differ by the same amount. The
  most common distance, weighted by the paired area, is the thickness `t`.
* **Skins.** Faces that belong to a pair are the two skins of the sheet; the narrow faces
  between them are cut edges. A body is sheet metal when the skins cover more than 60 % of
  its area and `t` is small against the part size.
* **Two sides.** Skin faces are grouped into connected smooth patches and coloured with two
  colours (side A and side B), the way a 2-colouring of a graph works. The largest patch goes first, and
  patches that meet in a sharp corner get the same colour.
* **Bends.** Cylindrical skin faces between two flat faces. Faces with the same axis and radius are one
  bend when they touch or lie between the same flats (a hole in the bend splits its face); two tabs on one
  line stay two bends. The inner skin gives the inside radius `Ri`, the sweep gives the bend angle, the axis
  gives the bend line; up or down comes from which side is inside.
"""),
    code('''print(f"t = {an.t} mm, skins cover {an.skinFraction * 100:.1f} % of the area -> sheet metal: {an.isSheet}")
print("face pairs (first five):")
for p in an.pairs[:5]:
    print(f"  faces {p['a']:2d} and {p['b']:2d}: {p['kind']:5s} gap {p['d']:.3f} mm, paired area {p['w']:.0f} mm2")'''),
    code('''print(f"{'bend':>4s} {'Ri mm':>6s} {'angle':>6s} {'length':>7s} {'dir':>5s} {'K':>6s} {'BA mm':>7s}")
for b in an.bends:
    print(f"{b.id + 1:4d} {b.Ri:6.2f} {b.angle:6.1f} {b.length:7.1f} {b.direction:>5s} {b.Kf:6.3f} {b.BA:7.3f}")'''),
    md(r"""
## 4. Bend allowance and the K-factor

When a sheet bends, the inside is compressed and the outside stretched; the fibre that keeps
its length (the neutral fibre) moves towards the inside. Its position is the K-factor
`K = (distance of the neutral fibre from the inside) / t`. The flat length of the bend zone,
the bend allowance, is

$$BA = \theta \, (R_i + K\,t)$$

with θ in radians. DIN 6935 gives the correction factor `k = 0.65 + 0.5·lg(Ri/t)`, and the
K-factor is `K = k/2`, limited to 0.1 … 0.5. Tight bends (small Ri/t) pull the neutral fibre
towards the inside; from Ri/t ≈ 5 the neutral fibre sits in the middle. A hem is pressed together, so its
blank follows the 43 % rule instead: `BA = 2 (Ri + t) − 0.43 t`.
"""),
    code('''from sheetmetal_checker.recognition import k_factor_din
rt = np.linspace(0.2, 10, 200)
fig, ax = plt.subplots(figsize=(6, 3.6))
ax.plot(rt, [k_factor_din(x, 1.0) for x in rt], color=P.SERIES[0], lw=2)
ax.set_xlabel("Ri / t"); ax.set_ylabel("K-factor"); ax.set_title("DIN 6935 K-factor", loc="left")
P.style(ax)

b = an.bends[0]
BA = math.radians(b.angle) * (b.Ri + k_factor_din(b.Ri, an.t) * an.t)
print(f"Bend 1: Ri = {b.Ri}, t = {an.t}, angle = {b.angle}° -> K = {k_factor_din(b.Ri, an.t):.4f}, "
      f"BA = {BA:.4f} mm (analysis: {b.BA:.4f} mm)")'''),
    md("""
## 5. Unfolding

The unfolding starts from the largest flat face and walks the face graph breadth-first. Every
time it crosses a bend it rotates the next flange flat about the bend line and shifts it by the
bend allowance. The result is one outline with its holes, the bend lines and the zone of every
bend in the flat.
"""),
    code('''fl = part.flat
print(f"flat area {fl.area:.1f} mm2 (net of holes), cut length {fl.cutLength:.1f} mm, "
      f"smallest enclosing rectangle {fl.minRect['w']:.2f} x {fl.minRect['h']:.2f} mm")
P.plot_flat_pattern(part);'''),
    md("""
A check by hand. The channel is 40 mm wide and its legs 7 mm high, both measured outside, so
each bend takes `Ri + t` off the straight length on either side and adds its bend allowance:

`flat width = (W − 2(Ri + t)) + 2 (H − (Ri + t)) + 2 BA`
"""),
    code('''bb = an.bbox
H_out, W_out, length = sorted(np.array(bb["max"]) - np.array(bb["min"]))
t, Ri, BA = an.t, an.bends[0].Ri, an.bends[0].BA
by_hand = (W_out - 2 * (Ri + t)) + 2 * (H_out - (Ri + t)) + 2 * BA
print(f"outside: W = {W_out:.2f} mm, H = {H_out:.2f} mm, length {length:.1f} mm")
print(f"flat width by hand {by_hand:.3f} mm, from the unfolded pattern {fl.minRect['h']:.3f} mm")'''),
    md("""
## 6. The proof

The app goes one step further: it folds its flat pattern back around the bends and compares the solid with the model.
When the corners do not meet or the volumes differ, it says that it has not understood the part and gives no price.
Both readers agree on this part:
"""),
    code('''res = part.check(material="al6061t6")
print("net area, mm2:   ", round(fl.area), "here,", res.data["net_area_mm2"], "in the app")
print("cut length, mm:  ", round(fl.cutLength), "here,", res.data["cut_length_mm"], "in the app")
print("bend allowances: ", [round(b.BA, 3) for b in part.bends], "here,", [b["bend_allowance_mm"] for b in res.data["bends"]], "in the app")'''),
]

# --------------------------------------------------------------------------- 03
NOTEBOOKS["03_bending_physics"] = [
    md("""
# 3. Bending: strain, minimum radius, springback, dies and force

A bend fails in three ways: the outside cracks (radius too small for the material), the angle
springs open (elastic recovery), or the press brake cannot make it (flange too short for the
V-die, not enough tonnage). This notebook shows the models the checker uses for each.
"""),
    code(SETUP),
    md(r"""
## Outer-fibre strain

With the neutral fibre at `Ri + K t`, the true strain of the outer fibre is

$$\varepsilon_o = \ln\frac{R_i + t}{R_i + K\,t}$$

It grows quickly below Ri/t ≈ 1. Bending tolerates more strain than stretching because it
falls to zero at the neutral fibre, which is why bends are judged by a minimum-radius rule rather
than the forming limit curve.
"""),
    code('''rt = np.linspace(0.1, 8, 300)
fig, ax = plt.subplots(figsize=(6, 3.6))
ax.plot(rt, [Mt.outer_strain(x, 1, 0.5) * 100 for x in rt], color=P.SERIES[0], lw=2, label="K = 0.5 (neutral fibre in the middle)")
from sheetmetal_checker.recognition import k_factor_din
ax.plot(rt, [Mt.outer_strain(x, 1, k_factor_din(x, 1)) * 100 for x in rt], color=P.SERIES[1], lw=2, label="K from DIN 6935")
ax.set_xlabel("Ri / t"); ax.set_ylabel("Outer-fibre true strain, %"); ax.legend(frameon=False)
ax.set_title("Outer-fibre strain of a bend", loc="left"); P.style(ax);'''),
    md(r"""
## Minimum bend radius

Datsko and Yang (1960) correlated bendability with the reduction of area `RA` (in %) in a
tensile test:

$$\frac{R_{min}}{t} = \frac{50}{RA} - 1$$

The checker takes the larger of this and the supplier bend table for the thickness, and raises
it when the bend line runs parallel to the rolling direction (×1.25 for steel, ×1.5 for the rest,
×2 for spring strip and bronze), because inclusions and grains elongated along the rolling direction
open up across the bend.
"""),
    code('''print(f"{'material':16s} {'RA %':>5s} {'Datsko-Yang':>11s} " + " ".join(f"{'t=' + str(t):>9s}" for t in (1, 2, 4)) + "  (Rmin/t; across / along the rolling direction)")
for m in Mt.MATERIALS:
    row = []
    for t in (1, 2, 4):
        a, b = Mt.bend_limits(m, t, False), Mt.bend_limits(m, t, True)
        row.append(f"{a.ratio:4.2f}/{b.ratio:4.2f}")
    print(f"{m.short:16s} {m.RA:5.0f} {Mt.bend_limits(m, 1).datsko:11.2f} " + " ".join(f"{x:>9s}" for x in row))'''),
    md(r"""
## Springback

After the punch lifts, the elastic part of the bending moment unloads and the bend opens.
Gardiner (1957), as given by Kalpakjian, relates the radius before (`Ri`) and after (`Rf`)
unloading:

$$\frac{R_i}{R_f} = 4x^3 - 3x + 1, \qquad x = \frac{R_i\,Y}{E'\,t}$$

`Y` is the flow stress over the bend (the Swift curve at the outer-fibre strain, averaged with
the yield stress and raised by 2/√3 for plane strain) and `E' = E/(1 − ν²)`. The bend length
at mid-thickness is constant, so the final angle is `α_f = α (Ri + t/2)/(Rf + t/2)`.

**The formula is right and still not what a press shop measures.** It describes a free bend that stays
round. In a die the bend is not a clean arc: beside the punch nose the sheet lifts off, the die wears and
the coil varies. The checker therefore works with a band per grade from shop measurements and mill data
(starting values, to be replaced by your own measurements) and uses the formula only to show the trend:

$$\Delta\alpha = s \cdot \left(0.4 + 0.6\,\frac{R_i}{t}\right) \cdot \frac{\alpha}{90°}$$

with `s` the springback of a 90° bend with `Ri = t`, low and high.
"""),
    code('''P.plot_springback(("dc01", "dp600", "ss304"), t=1.5);'''),
    code('''print(f"{'90 degree bend, R = t = 1.5 mm':32s} {'free bend':>10s} {'in practice':>14s}   second hit?   tolerance without / with it")
for i in ("dc01", "dc04", "s355mc", "s700mc", "dp600", "dp1000", "ss304", "al5754", "al6061t6"):
    m = Mt.by_id(i); b = Mt.spring_band(m, 1.5, 1.5, 90); f = Mt.springback(m, 1.5, 1.5, 90).dAng
    print(f"{m.short:32s} {f:9.1f}° {b.lo:6.1f} to {b.hi:4.1f}°   {'yes' if b.strike else 'no':11s}   ±{b.free:.1f}° / ±{b.held:.1f}°")'''),
    md("""
Measured values replace the band. Three samples from the last job are enough to narrow it:
"""),
    code('''mine = [{"t": 1.5, "R": 1.5, "angle": 90, "vals": [1.7, 2.1, 1.9]}]
for own in (None, mine):
    b = Mt.spring_band(Mt.by_id("dc01"), 2, 3, 90, own)
    print(f"{'measured' if own else 'starting':9s} values, 2 mm sheet, R = 3 mm: {b.lo:.1f} to {b.hi:.1f}°")'''),
    md("""
## Air bending: V-die, natural radius and force

In air bending the radius is not set by the punch but by the die opening `V`: the sheet takes a
natural radius of about 15 % to 22 % of `V`, depending on the material. The checker picks the
standard V-die that gives the radius the design asks for, within 6 t to 12 t. The flange must be
at least about 0.7 V (and 4 t) long, or it falls into the die.

Force per bend (V-die, U-die, wipe die): `F = k · Rm · L · t² / W` with k = 1.33, 0.7 and 0.33.
"""),
    code('''m = Mt.by_id("dc01")
print(f"{'t':>4s} {'V for R=t':>9s} {'natural R':>9s} {'min flange':>10s} {'force per m':>11s}")
for t in (1, 1.5, 2, 3, 4, 6):
    v = Mt.pick_v_die(m, t, t)
    F = Mt.bend_force(m, t, 1000, v.V, "v") / 9810
    print(f"{t:4.1f} {v.V:9.0f} {v.Rair:9.2f} {max(4 * t, 0.7 * v.V):10.1f} {F:9.1f} t")'''),
    md("""
## On a real part: the 6061-T6 U-channel

6061-T6 is strong and has little ductility (RA 35 %), so its minimum radius is large. The
U-channel has 1 mm radii in 2 mm sheet.
"""),
    code(SAY),
    code('''res = check(SAMPLES / "u-channel.step", material="al6061t6", volume=20000)
print(res.title)
for f in res.findings:
    print(f"[{f['group']}] {f['title']}")
    say(f"{f['because']} {f['detail'] or ''}")
    for x in f["solutions"]:
        say("solution: " + x)'''),
    md("""
A larger radius solves it, and so does a softer grade. Both can be tried:
"""),
    code('''m, t = Mt.by_id("al6061t6"), res.data["thickness_mm"]
for label, r in (("as drawn", res), ("with a larger radius", res.accept_all()), ("in 5754-O", check(SAMPLES / "u-channel.step", "al5754"))):
    b = r.data["bends"][0]
    print(f"{label:21s} {r.title:32s} R = {b['inside_radius_mm']} mm, springback {b['springback_deg'][0]} to {b['springback_deg'][1]}°, "
          f"outer fibre strain {Mt.outer_strain(b['inside_radius_mm'], t, b['k_factor']) * 100:.0f} %")'''),
    code('''SVG(data=res.accept_all().file("flat.svg"))'''),
]

# --------------------------------------------------------------------------- 04
NOTEBOOKS["04_material_flow_and_rheology"] = [
    md("""
# 4. Material flow and rheology

How a sheet flows decides what it can be formed into. This notebook covers the material
model behind the checker: the flow curve and its strain-rate sensitivity, plastic anisotropy
(r-values) and the Hill 1948 yield locus, and the forming limit diagram.

The material data are typical values for each grade. For a real job, replace them with the
mill certificate and your own tensile tests.
"""),
    code(SETUP),
    code('''print(f"{'id':9s} {'grade':16s} {'E GPa':>6s} {'Rp':>5s} {'Rm':>5s} {'A':>5s} {'n':>5s} {'m':>6s} {'r0/r45/r90':>14s} {'RA %':>5s}")
for m in Mt.MATERIALS:
    print(f"{m.id:9s} {m.short:16s} {m.E:6.0f} {m.Rp:5.0f} {m.Rm:5.0f} {m.A:5.2f} {m.n:5.2f} {m.m:6.3f} {'/'.join(str(x) for x in m.r):>14s} {m.RA:5.0f}")'''),
    md(r"""
## Flow curve

The true stress needed to keep the metal flowing rises with strain (work hardening). The
checker uses Swift's law with a strain-rate term:

$$\sigma = K\,(\varepsilon_0 + \varepsilon)^n \left(\frac{\dot\varepsilon}{0.001\,\mathrm{s^{-1}}}\right)^m$$

It is calibrated from the three numbers every certificate has. Considère's condition puts the
onset of necking in a tensile test at a true strain equal to `n`, where the engineering stress
peaks at `Rm`, which gives `K = Rm (e/n)^n`. The pre-strain `ε0 = (Rp/K)^{1/n}` makes the curve
start at the yield stress.
"""),
    code('''P.plot_flow_curves(("dc04", "s355mc", "dp600", "ss304", "al5754", "al6061t6"));'''),
    md("""
Check of the calibration: convert the Swift curve back to an engineering stress-strain curve
(`s = σ / e^ε`, `e = e^ε − 1`). Its maximum should be `Rm`, reached at `ε = n`.
"""),
    code('''for mid in ("dc04", "dp600", "ss304", "al5754"):
    m = Mt.by_id(mid); f = Mt.flow_model(m)
    eps = np.linspace(0, 1, 20001)
    s = np.array([f.sigma(x) for x in eps]) / np.exp(eps)
    k = s.argmax()
    print(f"{m.short:14s} max engineering stress {s[k]:6.1f} MPa (Rm {m.Rm}) at true strain {eps[k]:.3f} (n {m.n});"
          f" sigma(0) = {f.sigma(0):.1f} (Rp {m.Rp})")'''),
    md("""
### Strain rate

A press brake bends at about 1/s, a stamping press forms at about 10–100/s. Steels are slightly
rate sensitive (m ≈ 0.01), aluminium–magnesium alloys hardly at all, which matters for the force
estimate and for how far a neck spreads before it localises.
"""),
    code('''print(f"{'grade':16s} {'0.001/s':>8s} {'1/s':>8s} {'30/s':>8s}   flow stress at 10 % strain, MPa")
for mid in ("dc04", "dp600", "ss304", "al5754", "ti2"):
    m = Mt.by_id(mid); f = Mt.flow_model(m)
    print(f"{m.short:16s} " + " ".join(f"{f.sigma(0.1, r):8.1f}" for r in (0.001, 1, 30)))'''),
    md(r"""
## Plastic anisotropy

Rolling gives sheet a texture, so it flows differently in different directions. Lankford's
r-value is the ratio of width to thickness strain in a tensile test, `r = ε_w / ε_t`, measured at
0°, 45° and 90° to the rolling direction.

* **Normal anisotropy** `r̄ = (r0 + 2 r45 + r90) / 4`: high r̄ resists thinning, so the flange of a
  deep-drawn cup flows in before the wall tears. It sets the limiting draw ratio.
* **Planar anisotropy** `Δr = (r0 + r90 − 2 r45) / 2`: when Δr ≠ 0 a drawn cup grows four ears,
  at 0° and 90° for Δr > 0, at 45° for Δr < 0.
"""),
    code('''print(f"{'grade':16s} {'r-bar':>6s} {'delta r':>8s} {'LDR':>6s}  ears")
for m in Mt.MATERIALS:
    a = Mt.anisotropy(m)
    ears = "none" if abs(a.dr) < 0.1 else ("0° and 90°" if a.dr > 0 else "45°")
    print(f"{m.short:16s} {a.rbar:6.2f} {a.dr:8.2f} {Mt.ldr(m):6.2f}  {ears}")'''),
    md(r"""
### Hill 1948 yield locus

With normal anisotropy `r` and plane stress, Hill's (1948) quadratic criterion is

$$\sigma_1^2 - \frac{2r}{1+r}\,\sigma_1\sigma_2 + \sigma_2^2 = \sigma_0^2$$

For r̄ > 1 the locus stretches along the equibiaxial direction: the sheet is stronger in biaxial
stretching (where the punch nose is) than in drawing (where the flange is), which is exactly
what lets a deep-drawing steel draw deeper.
"""),
    code('''fig, axs = plt.subplots(1, 2, figsize=(10, 5))
P.plot_yield_locus("dc06", ax=axs[0]); P.plot_yield_locus("al5754", ax=axs[1]); plt.tight_layout()'''),
    md(r"""
## Forming limit diagram

A sheet stretched in its plane thins until a local neck forms (Marciniak and Kuczyński explain
this with a small initial groove that strains faster). The forming limit curve (FLC) is the
pair of major and minor strains at the onset of necking. For steels the checker uses the
Keeler–Brazier (NADDRG) curve:

$$FLC_0\,[\%] = (23.3 + 14.13\,t)\,\frac{n}{0.21}, \quad t \le 3\ \text{mm}$$

with a constant-thinning left side (ε1 + ε2 = const) and a rising right side. Other alloys use a
measured plane-strain limit FLC0. Points above the curve split; within 10 % engineering strain
below it they are marginal.
"""),
    code('''P.plot_flc("dc04", 1.0, [("Plane strain stretch", 0.30, 0.0), ("Biaxial stretch", 0.25, 0.25), ("Drawn flange", 0.6, -0.6)]);'''),
    code('''fig, ax = plt.subplots(figsize=(6, 3.6))
ts = np.linspace(0.4, 4, 100)
for k, mid in enumerate(("dc01", "dc04", "dc06", "s355mc", "dp600")):
    m = Mt.by_id(mid)
    ax.plot(ts, [Mt.flc0(m, t) * 100 for t in ts], color=P.SERIES[k], lw=2, label=m.short)
ax.set_xlabel("Thickness, mm"); ax.set_ylabel("FLC0, % engineering major strain")
ax.set_title("Plane-strain forming limit grows with thickness and n", loc="left"); ax.legend(frameon=False); P.style(ax);'''),
]

# --------------------------------------------------------------------------- 05
NOTEBOOKS["05_deep_drawing"] = [
    md("""
# 5. Deep drawing

A flat blank is pulled by a punch through a ring into a cup. The rim is squeezed as it flows in, and wrinkles if
nothing holds it down. The wall carries the force of the punch, and tears if the draw is too deep. This notebook
follows the checker through the sample `drawn-cup.step`: the blank, the number of draws, the forces, the thinning, the
findings and the strip.
"""),
    code(SETUP),
    code(SAY),
    code('''part = load_part(SAMPLES / "drawn-cup.step")
res = check(part, material="dc04", volume=20000)
d, t = res.data["drawn"], res.data["thickness_mm"]
P.plot_part(part)
print(f"punch Ø{d['punch_diameter_mm']} mm, flange Ø{d['flange_diameter_mm']} mm, {d['depth_mm']} mm deep, {t} mm thick")
print(f"radius at the bottom {d['bottom_radius_mm']} mm, under the flange {d['upper_radius_mm']} mm")
print(res.title)'''),
    md(r"""
## The blank

The volume stays the same and the thickness changes little on average, so the blank has the area of the middle of the
sheet. Holes that are pierced after drawing count as solid:

$$D_0 = \sqrt{4A/\pi}$$

The rim comes out uneven, so there is something left to cut off: `max(2t, 0.025 D0)` a side, or 0.5 mm more than the
ears where that is larger. Ears come from the grain: rolled sheet stretches differently along, across and at 45° to the
rolling direction (Δr). Their height is estimated as `0.25 |Δr|` times the way the edge moves in. The blank is rounded
up to 0.5 mm.
"""),
    code('''print(f"blank by area Ø{d['blank_by_area_mm']:.2f} mm, {d['trim_allowance_mm']:.2f} mm a side to cut off -> blank Ø{d['blank_diameter_mm']} mm")
print(f"ears about {d['ears']['height_mm']:.1f} mm high at {d['ears']['where']} (Δr = {Mt.anisotropy(Mt.by_id('dc04')).dr:.2f})")'''),
    md(r"""
## How many draws

The draw ratio is blank over punch, `β = D / d`. The largest ratio a material manages in one draw, the limiting draw
ratio, grows with its resistance to thinning, the normal anisotropy (Hosford and Caddell):

$$\ln LDR = 0.74\,\sqrt{\frac{1 + \bar r}{2}}$$

That is a laboratory value for a thick blank and good lubrication. In the shop a thin blank manages less, because
friction under the blank holder takes a larger share of the force. The checker uses

$$\beta_1 = 0.85\,LDR - 0.0011\left(\frac{d}{t} - 100\right), \qquad 20 \le \frac{d}{t} \le 300$$

for one draw. When one is not enough, the first draw stays 6 % below that limit and every further one manages
`1 + 0.27 (LDR − 1)`, at most 1.3 for steel and 1.25 for other metals, and 0.05 less each time, because the wall has
hardened.
"""),
    code('''m = Mt.by_id("dc04")
plan = Mt.draw_plan(m, t, d["blank_diameter_mm"], d["punch_diameter_mm"])
print(f"LDR = {plan.ldr:.2f}; one draw manages {plan.one:.2f}, this cup needs {plan.beta:.2f}")
print("draw   from Ø    to Ø   ratio  limit     the app")
for k, (mine, app) in enumerate(zip(plan.stages, d["every_draw"]), 1):
    print(f"{k:4d}  {mine['from']:7.1f} {mine.to:7.1f}  {mine.beta:6.3f} {mine.lim:6.3f}     {app['ratio']:.3f} of {app['limit']:.3f}")
P.plot_draw_plan(res);'''),
    md("""
The same cup in other grades. The answer follows from the limits above, from the thinning below and from what a die
for that grade costs.
"""),
    code('''print(f"{'grade':14s} {'LDR':>5s} {'blank':>7s} {'draws':>6s} {'thinner':>8s}  {'answer':34s} price of a part")
for mid in ("dc01", "dc04", "dc06", "dx51", "s355mc", "ss304", "al5754"):
    r = check(part, mid, 20000)
    q = r.data["drawn"]
    price = f"{r.price:.2f} USD" if r.best else "none, it cannot be made"
    print(f"{Mt.by_id(mid)['short']:14s} {Mt.ldr(Mt.by_id(mid)):5.2f} {q['blank_diameter_mm']:7.1f} {q['draws']:6d} {q['thinning'] * 100:6.0f} %  {r.title:34s} {price}")'''),
    md(r"""
## Forces

* **Punch**, first draw: `F = π d₁ t Rm (β₁ − 0.7)`, with at least 0.3 for the bracket.
* **Blank holder** after Siebel: `p = 0.0025 [(β₁ − 1)³ + 0.005 d₁/t] Rm`. The factor lies between 0.002 and 0.003. It
  presses on the ring outside the die radius, from `d₁ + 10 t` to the edge of the blank.
* A blank thinner than 1.5 % of its diameter wrinkles without a blank holder.
"""),
    code('''print(f"punch {plan.F / 1000:.1f} kN here, {d['punch_force_kN']:.1f} kN in the app")
print(f"blank holder {plan.pBH:.2f} MPa and {plan.BHF / 1000:.1f} kN here, {d['blank_holder_pressure_MPa']:.2f} MPa and {d['blank_holder_force_kN']:.1f} kN in the app")
print(f"the sheet is {plan.relT:.2f} % of the blank's diameter: {'it needs a blank holder' if plan.relT < 1.5 else 'stiff enough'}")
P.plot_forces(res);'''),
    md("""
## Thinning and the forming limit

The wall gets thinnest just above the bottom radius, because it carries the whole force there. The checker estimates
how much from two things: how close the first draw is to its limit, and how tight the radius is. The point is then
compared with the forming limit curve (notebook 4). The rim lies far on the other side: it is squeezed as much as it is
stretched, so it keeps its thickness.
"""),
    code('''wall = -math.log(1 - d["thinning"])
rim = math.log(d["blank_diameter_mm"] / d["every_draw"][0]["to_mm"])
print(f"about {d['thinning'] * 100:.0f} % thinner at the bottom radius: major strain {wall:.2f}")
P.plot_flc(m, t, [("Wall above the bottom radius", wall, 0.0), ("Rim, first draw", rim, -rim)]);'''),
    md("""
## Findings

Drawn cups get their own rules: draw ratio, radii, wrinkles, ears, thinning, and holes near a radius or an edge.
"""),
    code('''for f in res.findings:
    print(f["title"])
    say(f["because"] + " " + f["detail"])
for r in res.data["rules_passed"]:
    print(f"passed: {r['rule']}, {r['result']}")'''),
    md("""
## The strip

The cup stays in the strip until the last station. The blank has to shrink while it is drawn, so slots leave it hanging
on thin straps that can give. Notebook 6 explains the strip and the die.
"""),
    code('''SVG(data=res.file("strip.svg"))'''),
    code('''for s in res.strip["stations"]:
    print(f"{s['n']}. {s['name']}, {s['force_kN'] or 0:.0f} kN")
    say(s["why"])'''),
]

# --------------------------------------------------------------------------- 06
NOTEBOOKS["06_strip_layout_and_progressive_die"] = [
    md("""
# 6. Strip layout and the progressive die

Every check designs the strip as well: it prices hundreds of layouts, lays the best ones out station by station, proves
that the cuts really free the part, and builds a die set of 3D solids around the winner. Every choice comes with its
reason, so tooling can question it instead of guessing. The method is written out in
[docs/strip-and-die.md](../../docs/strip-and-die.md).
"""),
    code(SETUP),
    code(SAY),
    code('''res = check(SAMPLES / "tray.step", material="dc01", volume=20000, accept_all=True)
s = res.strip
print(f"{s['layout']}: pitch {s['pitch_mm']} mm, strip {s['strip_width_mm']} mm wide, {len(s['stations'])} stations, "
      f"{s['material_utilisation'] * 100:.0f} % of the strip becomes part\\n")
for q in s["method"]:
    print(q["step"])
    say(q["text"])'''),
    code('''SVG(data=res.file("strip.svg"))'''),
    md("""
## Why this layout
"""),
    code('''for q in s["reasons"]:
    print(q["question"], q["answer"])
    say(q["because"])'''),
    md("""
## What it was compared with

The price of a part for the best layout of every way of carrying it, split into what it pays for. Every die is
estimated here, so that the layouts can be compared; the chosen one is priced again once its die is drawn. A layout that
is harder to run gets a share added before the ranking. That is `ranked_at`, and `cautions` says why.
"""),
    code('''kinds = [("metal", "Metal"), ("press_time", "Press time"), ("set_up", "Set-up"), ("die", "Die"), ("after_the_die", "After the die")]
L = res.layouts
fig, ax = plt.subplots(figsize=(7.5, 0.55 * len(L) + 1.4))
for y, q in enumerate(reversed(L)):
    x = 0
    for k, (key, label) in enumerate(kinds):
        if q[key]:
            ax.barh(y, q[key], left=x, height=0.55, color=P.SERIES[k], edgecolor="white", linewidth=1.5)
        x += q[key]
    ax.text(x, y, f"  {q['cost_per_part']:.2f}, ranked at {q['ranked_at']:.2f}", va="center", fontsize=8.5, color=P.INK)
ax.set_yticks(range(len(L)), [q["layout"] for q in reversed(L)])
ax.legend([plt.Rectangle((0, 0), 1, 1, color=P.SERIES[k]) for k in range(len(kinds))], [label for _, label in kinds],
          ncols=5, loc="lower left", bbox_to_anchor=(0, 1.02), frameon=False, fontsize=8.5, handlelength=1)
ax.set_xlim(0, 1.35 * max(q["cost_per_part"] for q in L))
ax.set_xlabel("Price of a part, USD"); P.style(ax);
for q in L:
    for c in q["cautions"]:
        print(f"{q['layout']}: {c}")
for q in s["rejected"]:
    print(f"{q['layout']} cannot be built: {q['reason']}")'''),
    md("""
## Proof

A layout is only shown when it passes a check that looks at the result, not at how it was planned: as if somebody else
had drawn it.
"""),
    code('''for q in s["proof"]:
    print(f"{'yes' if q['passes'] else 'NO':4s} {q['name']}: {q['result']}")
    say(q["how"])'''),
    md("""
## The stations

What each station does, why it sits where it does, how hard it presses, where its scrap goes and which sensor watches
it.
"""),
    code('''for q in s["stations"]:
    print(f"{q['n']}. {q['name']}")
    say(q["why"])
    say(f"{q['force_kN'] or 0:.0f} kN | pilots: {q['pilots']} | lifters: {q['lifters']} | cut out: {q['cut_out']} | sensor: {q['sensor']}")
f, press = s["forces_kN"], res.die["press"]
print(f"cutting {f['cutting']:.0f} + forming {f['forming']:.0f} + stripping {f['stripping']:.0f} = {f['total']:.0f} kN, on a {press['name']} press")
P.plot_forces(res);'''),
    md("""
## What one more costs

These are the questions of a design review: what does one more millimetre, one more station or one more hole cost?
"""),
    code('''for q in s["one_more"]:
    print(f"{q['what']:22s} {q['per_part']:6.3f} USD a part   {q['how']}")'''),
    md("""
## The answer depends on the volume

A die that makes two parts a stroke costs more, but every part then takes half the press time. So the best way of
carrying the part changes with the number of parts a year. `with_layout` looks at another one on purpose.
"""),
    code('''for V in (2000, 20000, 500000):
    r = res.at_volume(V)
    q = r.strip
    print(f"{V:7,d} a year: {r.best['name'].lower()}, {r.price:.2f} USD a part. "
          f"The strip would be: {q['layout'].lower()}, {len(q['stations'])} stations, {q['material_utilisation'] * 100:.0f} % of it used")
one = res.with_layout("one")
print(f"\\n{one.strip['layout']}, chosen by the {one.strip['chosen_by']}: {len(one.strip['stations'])} stations, {one.price:.2f} USD a part")'''),
    md("""
## The die set

The die is designed from the strip outwards: punches and openings from the cut outlines, bending tools, plates,
springs, guide posts, lifters, pilots, screws and dowels. The app shows it in 3D:

![A die taken apart in the app](../../assets/die.jpg)
"""),
    code('''die = res.die
print(f"{die['pieces']} pieces, {die['mass_kg']:.0f} kg, cutting clearance {die['cutting_clearance_mm']} mm a side")
print(f"{press['name']}: load {press['load_t']:.0f} t, closed height {press['shut_height_mm']:.0f} mm, stroke {press['stroke_mm']:.0f} mm "
      f"({press['stroke_needed_mm']:.0f} needed), {press['strokes_per_minute']} strokes a minute\\n")
print(f"{'part':42s} {'pcs':>3s}  {'material':12s} {'hardness':11s} size")
for q in res.parts:
    print(f"{q['name'][:42]:42s} {q['pieces']:3d}  {q['material']:12s} {q['hardness'] or '':11s} {q['size']}")'''),
    md("""
### The press

A press has to pass every one of these, not only the force.
"""),
    code('''for q in press["tests"]:
    print(f"{'passes' if q['passes'] else 'fails':7s} {q['name']:26s} needs {figure(q['needs'], q['unit']):>10s}, has {figure(q['has'], q['unit']):>10s}   {q['how']}")'''),
    md("""
### The rule behind a part

Every part carries the rules that sized it: formula, numbers, reason and source.
"""),
    code('''for r in res.parts[0]["rules"]:
    print(f"{r['name']}: {figure(r['value'], r['unit'])}")
    for line in (r["formula"], r["numbers"], r["why"], "Source: " + "; ".join(r["source"])):
        say(line)'''),
    md("""
### The checks on the finished die

The finished die is measured again, independently of the rules that shaped it.
"""),
    code('''for c in res.checks:
    print(f"{c['result']:7s} {c['name']:40s} {figure(c['value'], c['unit']):20s} {c['limit']}")'''),
    md("""
### What the die costs

The price is built from what the die consists of. The unit prices are starting values of the app; a shop puts in its
own.
"""),
    code('''for q in s["die_cost_lines"]:
    print(f"{q['name']:36s} {q['value']:8,.0f} USD   {q['how']}")
print(f"{'Die':36s} {s['die_cost']:8,.0f} USD")'''),
    md("""
## STEP files

`save` writes the strip and the die as STEP files beside the report, the parts list and the drawings. The solids are
exact, so holes stay cylinders in CAD. `python tools/check_step.py FOLDER` opens them in OpenCascade and looks for
invalid solids and for parts that overlap (it needs `pip install cadquery`).
"""),
    code('''import tempfile
for f in res.save(tempfile.mkdtemp()):
    print(f"{f.name:34s} {f.stat().st_size / 1024:6.0f} KB")'''),
]

# --------------------------------------------------------------------------- 07
NOTEBOOKS["07_process_selection_and_cost"] = [
    md(r"""
# 7. Process and price

The cheapest way to make a part depends on how many are needed. Laser cutting needs no tool but is slow. A progressive
die costs tens of thousands up front and then makes a part in a second or two. The checker prices every way that can
make the part with the same model:

$$\text{price}(V) = \text{metal} + \text{machine time} + \frac{\text{set-up}}{\text{batch}} + \frac{\text{tooling}}{5\,V}, \qquad \text{batch} = V/12, \text{ between } 25 \text{ and } 20\,000$$

* **Metal**: the weight of the blank over the share of the sheet that becomes part, times the price, less what the
  scrap dealer pays back.
* **Machine time**: laser time from the length of cut and the number of starts, brake time from the number of strokes,
  press time from the strokes a minute, each at an hourly rate.
* **Tooling**: built from what a die consists of: weight, cutting punches, bending tools, cams, stations, try-out. It
  is spread over five years of parts, which a shop can change.

The prices are planning figures to rank the ways and to find where one takes over from another. They are not quotes,
and the unit prices are starting values that a shop replaces with its own.
"""),
    code(SETUP),
    code(SAY),
    md("""
## Every way of making the tray
"""),
    code('''res = check(SAMPLES / "tray.step", material="dc01", volume=20000, accept_all=True)
print(f"{'way':34s} {'a part':>7s} {'from':>6s} {'to':>6s} {'tooling':>9s}  weeks")
for q in res.processes:
    if q["possible"]:
        lo, hi = q["price_range"]
        print(f"{q['name']:34s} {q['price_per_part']:7.2f} {lo:6.2f} {hi:6.2f} {q['tooling']:9,.0f}  {q['weeks'][0]} to {q['weeks'][1]}")
for q in res.processes:
    if q["possible"]:
        print(f"\\n{q['name']}")
        say(q["note"])
print("\\nThe range is wide because " + ", and because ".join(res.best["range_depends_on"]) + ".")'''),
    code('''P.plot_cost(res)
names = {q["id"]: q["name"] for q in res.processes}
for q in res.data["cheapest_by_volume"]:
    print(f"from {q['from']:>9,d} a year: {names[q['process']]}")'''),
    md("""
A way that cannot make the part is listed too, with the reason. The drawn cup shows it:
"""),
    code('''cup = check(SAMPLES / "drawn-cup.step", material="dc04", volume=20000)
for q in cup.processes:
    print(f"{q['name']:34s} " + (f"{q['price_per_part']:.2f} USD" if q["possible"] else "no: " + "; ".join(q["why_not"])))'''),
    md("""
## Your own rates

`shop` takes the same data as the page "Your shop data" in the app: hourly rates, presses, grades, measured springback,
the years a tool is paid off in and the currency. Rates are in US dollars an hour. With dearer machine hours the ways
that need no tool get dearer first, so the die pays off earlier.
"""),
    code('''cases = {"starting values": None,
         "dearer hours": {"rates": {"laser": 150, "brake": 105}},
         "tool paid off in 3 years": {"years": 3}}
for label, shop in cases.items():
    r = check(SAMPLES / "tray.step", "dc01", 20000, accept_all=True, shop=shop)
    swap = "; ".join(f"{names[q['process']].lower()} from {q['from']:,d}" for q in r.data["cheapest_by_volume"][1:])
    print(f"{label:26s} {r.best['name']}, {r.price:.2f} USD a part. {swap} a year")'''),
    md("""
## Would another grade be cheaper?

A question from R&D in almost every review. R&D has to say whether the part is still strong and stiff enough. The
checker says what it does to the price and whether it brings new findings. Here the answer is no: each of these grades
costs more a kilogram, and none of them saves a station.
"""),
    code('''base = res.price
print(f"DC01     {base:6.2f} USD{'':20s}   {res.title}, after {len(res.changes)} changes, {len(res.strip['stations'])} stations")
for mid in ("dc04", "dx51", "s355mc", "al5754"):
    r = check(SAMPLES / "tray.step", mid, 20000, accept_all=True)
    print(f"{Mt.by_id(mid)['short']:8s} {r.price:6.2f} USD, {(r.price - base) * 20000:+7,.0f} USD a year   {r.title}, after {len(r.changes)} changes, {len(r.strip['stations'])} stations")'''),
    md("""
## Every sample at three volumes
"""),
    code('''MATS = {"flat-plate": "dc01", "l-bracket": "dc01", "u-channel": "al6061t6", "z-bracket": "dc01", "tray": "dc01", "faulty": "dc01", "drawn-cup": "dc04"}
SHORT = {"laser": "laser", "turret": "punching machine", "compound": "blanking die", "line": "separate dies", "prog": "progressive die",
         "transfer": "transfer die", "draw-single": "separate dies", "hydro": "spinning", "roll": "roll forming", "fine": "fine blanking"}
print(f"{'sample':11s} " + " ".join(f"{V:>28,d}" for V in (1000, 10000, 100000)))
for name, mat in MATS.items():
    r = check(SAMPLES / f"{name}.step", mat, 1000, accept_all=True)
    cells = []
    for V in (1000, 10000, 100000):
        q = r.at_volume(V) if V != 1000 else r
        cells.append(f"{SHORT[q.best['id']]} {q.price:.2f} USD")
    print(f"{name:11s} " + " ".join(f"{c:>28s}" for c in cells))'''),
]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--no-run", action="store_true")
    ap.add_argument("only", nargs="*")
    a = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    for name, cells in NOTEBOOKS.items():
        if a.only and not any(o in name for o in a.only):
            continue
        nb = notebook(cells)
        path = OUT / f"{name}.ipynb"
        if not a.no_run:
            from nbconvert.preprocessors import ExecutePreprocessor
            ep = ExecutePreprocessor(timeout=900, kernel_name="python3", record_timing=False)
            ep.preprocess(nb, {"metadata": {"path": str(OUT)}})
            nb.metadata["language_info"] = {"name": "python"}
        nbf.write(tidy(nb), str(path))
        print("wrote", path.relative_to(ROOT))
    return 0


if __name__ == "__main__":
    sys.exit(main())
