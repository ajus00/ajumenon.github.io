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
import numpy as np
import matplotlib.pyplot as plt
import sheetmetal_checker as smc
from sheetmetal_checker import materials as Mt, plots as P
from sheetmetal_checker._util import fmt
%matplotlib inline
plt.rcParams.update({"figure.dpi": 100, "font.size": 9})'''


def md(s):
    return nbf.v4.new_markdown_cell(s.strip("\n"))


def code(s):
    return nbf.v4.new_code_cell(s.strip("\n"))


def notebook(cells):
    nb = nbf.v4.new_notebook()
    nb.metadata["kernelspec"] = {"name": "python3", "display_name": "Python 3", "language": "python"}
    nb.metadata["language_info"] = {"name": "python"}
    nb.cells = cells
    return nb


NOTEBOOKS = {}

# --------------------------------------------------------------------------- 01
NOTEBOOKS["01_quick_start"] = [
    md("""
# 1. Quick start: from a STEP file to a manufacturing verdict

The checker reads a STEP model of a sheet metal part and answers the questions a tooling
department asks in a design review:

* **Can it be made as drawn?** Design rules for holes, flanges, bends, reliefs, webs, deep drawing.
* **What should change?** Every finding carries a one-click fix that edits the design model.
* **How should it be made, and at what cost?** Ten routes, from laser cutting to progressive
  and transfer dies, costed against the annual volume.
* **What does the die look like?** Strip layout, die stations, forces and press size, and on request
  a complete die set with STEP files (notebook 6).
* **Is the material up to it?** Flow curve, anisotropy, forming limits, springback, draw ratio.

This notebook runs the whole chain on the sample parts in `samples/`. The later notebooks open
up each step: STEP and the flat pattern (2), bending (3), material flow (4), deep drawing (5),
strip layout and the progressive die (6) and process cost (7).

The Python package is a line-by-line port of the browser app in `app/` and gives the same
results to 1 part in a million (`python/tests/test_parity.py`).
"""),
    code(SETUP),
    md("""
## Load a part

`load_part` reads the STEP file, picks the largest solid, meshes it and recognises it as sheet
metal: thickness, the two skins, bends, and the unfolded flat pattern.
"""),
    code('''part = smc.load_part(SAMPLES / "tray.step")
part'''),
    code('''P.plot_part(part);'''),
    md("""
## Check it

`evaluate` runs every design rule for a material and an annual volume, nests the blank,
plans the die and costs every route. The verdict score is
`100 − 25 × critical − 10 × major − 3 × minor` findings.
"""),
    code('''res = part.evaluate(material="dc01", volume=20000)
print(res.report())'''),
    md("""
The flat pattern shows where each finding sits. Numbers match the list under the drawing.
"""),
    code('''P.plot_flat_pattern(res);'''),
    md("""
## Fix it

Each finding offers fixes; the first one is the recommended change. `fix_all` applies the first
fix of every finding, re-checks and repeats, the same as the app's **Apply all fixes** button.
"""),
    code('''for issue, fix in res.fixes:
    print(f"[{issue.sev:8s}] {issue.title:45s} -> {fix.label}")'''),
    code('''passes = part.fix_all(material="dc01", volume=20000)
for k, r in enumerate(passes):
    print(f"pass {k}: score {r.score:3d}  {r.label:40s} best route: {r.best.o.name}, {r.best.unit:.3f} USD a part")
fixed = passes[-1]
P.plot_flat_pattern(fixed);'''),
    md("""
The reliefs are now cut at both ends of bend 2 and the cut-out sits clear of bend 3.

## Cost by volume

Unit cost = material + cycle + set-up / batch + tooling / (volume × years). Hard tooling only
pays off above a volume; the chart shows where the cheapest route changes.
"""),
    code('''P.plot_cost(fixed);
for V in (500, 5000, 50000, 500000):
    rec = fixed.at_volume(V)
    print(f"{V:>7,d} a year: {rec.best.o.name:40s} {rec.best.unit:8.3f} USD a part")'''),
    md("""
## All six samples

| Sample | What it tests |
|---|---|
| `flat-plate` | flat blank: holes, slot near the edge, punch sizes |
| `l-bracket` | one bend, a small hole |
| `u-channel` | two bends in 6061-T6 aluminium: tight radius, short flanges |
| `z-bracket` | opposite bends (up and down) |
| `tray` | four bends, missing reliefs, a cut-out in a bend |
| `drawn-cup` | axisymmetric deep-drawn flanged cup with pierced holes |
"""),
    code('''MATS = {"tray": "dc01", "l-bracket": "dc01", "u-channel": "al6061t6", "z-bracket": "dc01",
        "flat-plate": "dc01", "drawn-cup": "dc04"}
print(f"{'sample':12s} {'t mm':>5s} {'bends':>5s} {'score':>11s}  {'best route after fixes':40s} {'USD/part':>8s}")
for name, mat in MATS.items():
    p = smc.load_part(SAMPLES / f"{name}.step")
    ps = p.fix_all(material=mat, volume=20000)
    kind = "drawn" if p.is_drawn else str(len(p.bends))
    print(f"{name:12s} {p.thickness:5.2f} {kind:>5s} {ps[0].score:4d} -> {ps[-1].score:3d}  "
          f"{ps[-1].best.o.name:40s} {ps[-1].best.unit:8.3f}")'''),
    md("""
## Save the result

`summary()` gives a JSON-friendly record (the same fields the parity tests compare);
`to_json()` writes it as text. From a terminal the same run is

```bash
python -m sheetmetal_checker samples/tray.step --material dc01 --volume 20000 --fix-all --json tray.json --plots figures/
```
"""),
    code('''s = fixed.summary()
print(list(s))
print(fixed.to_json()[:400], "...")'''),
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
part = smc.load_part(SAMPLES / "u-channel.step")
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
  colours (side A and side B), the way a 2-colouring of a graph works.
* **Bends.** Cylindrical skin faces between two flat faces. The inner skin gives the inside
  radius `Ri`, the sweep gives the bend angle, the axis gives the bend line; up or down comes
  from which side is inside.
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
towards the inside; from Ri/t ≈ 5 the neutral fibre sits in the middle.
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
    code('''res = part.evaluate(material="al6061t6", volume=20000)
fl = an.flat
print(f"flat area {fl.area:.1f} mm2 (net of holes), cut length {fl.cutLength:.1f} mm, "
      f"smallest enclosing rectangle {fl.minRect['w']:.2f} x {fl.minRect['h']:.2f} mm")
P.plot_flat_pattern(res);'''),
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
it when the bend line runs parallel to the rolling direction (×1.25 for mild steels, ×1.5 for
the rest), because inclusions and grains elongated along the rolling direction open up across
the bend.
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
at mid-thickness is constant, so the final angle is `α_f = α (Ri + t/2)/(Rf + t/2)`. Strong or
light alloys and large radii spring back most.
"""),
    code('''P.plot_springback(("dc01", "s355mc", "dp600", "ss304", "al5754", "al6061t6"), t=1.5);
print(f"{'R/t':>4s} " + " ".join(f"{m:>10s}" for m in ("DC01", "DP600", "6061-T6")) + "   (overbend needed for 90°)")
for x in (0.5, 1, 2, 4, 8, 16):
    print(f"{x:4.1f} " + " ".join(f"{Mt.springback(Mt.by_id(i), 1.5, x * 1.5, 90).over:9.2f}°" for i in ("dc01", "dp600", "al6061t6")))'''),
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
    code('''part = smc.load_part(SAMPLES / "u-channel.step")
res = part.evaluate(material="al6061t6", volume=20000)
for i in res.issues:
    print(f"[{i.sev}] {i.title}\\n    {i.detail}\\n    fix: {i.fixes[0].label if i.fixes else '-'}")'''),
    code('''passes = part.fix_all(material="al6061t6", volume=20000)
fixed = passes[-1]
for b in fixed.raw.design.bends:
    eo = Mt.outer_strain(b.R, fixed.thickness, b.K)
    sb = Mt.springback(fixed.material, fixed.thickness, b.R, b.angle)
    print(f"bend {b.id + 1}: R = {b.R} mm, outer strain {eo * 100:.0f} %, springback {sb.dAng:.1f}°, overbend to {b.angle + sb.over:.1f}°")
print("scores by pass:", [p.score for p in passes])
P.plot_flat_pattern(fixed);'''),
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

A flat blank is pulled by a punch through a die into a cup. The flange is compressed
circumferentially as it flows in (and wrinkles if it is not held down), the wall carries the
punch force (and tears if the draw is too deep). This notebook follows the checker through the
drawn-cup sample: blank size, draw ratio and stages, forces, thinning, earing and the findings.
"""),
    code(SETUP),
    code('''part = smc.load_part(SAMPLES / "drawn-cup.step")
res = part.evaluate(material="dc04", volume=20000)
d = res.raw.ctx.draw
P.plot_part(part)
print(f"punch diameter d = {d.d:.1f} mm, flange Ø {d.flangeD:.1f} mm, depth {d.H:.1f} mm, t = {d.t} mm")
print(f"punch radius {d.punchR} mm, die radius {d.dieR} mm, {len(d.holes)} holes")'''),
    md(r"""
## Blank size

Volume is constant and the thickness changes little on average, so the blank has the area of the
part's mid-surface (holes that are pierced after drawing count as solid):

$$D_0 = \sqrt{4A/\pi}$$

A trim allowance of `max(2t, 0.025 D0)` per side covers the uneven rim; with planar anisotropy
the allowance is raised to cover the ear height, estimated as `0.25 |Δr|` times the radial
draw-in of the blank edge. The blank is rounded up to 0.5 mm.
"""),
    code('''print(f"mid-surface blank D0 = {d.D0:.2f} mm, trim allowance {d.trimAllow:.2f} mm a side -> blank Ø {d.Dblank} mm")
if d.earing:
    print(f"earing: Δr = {d.dr:.2f} -> ears at {d.earing.pos}, about {d.earing.h:.2f} mm high")'''),
    md(r"""
## Draw ratio and stages

The draw ratio is `β = D_blank / d`. The largest ratio a material can draw in one step, the
limiting draw ratio, grows with normal anisotropy (Hosford and Caddell):

$$\ln LDR = \eta\,\sqrt{\frac{1 + \bar r}{2}}, \qquad \eta \approx 0.74$$

The checker allows `0.93 LDR` for the first draw and `1 + 0.27 (LDR − 1)` for each redraw, and
adds stages until the punch diameter is reached.
"""),
    code('''print(f"total β = {d.beta:.3f}, LDR = {d.ldr:.3f} (r̄ = {d.rbar:.2f}), first-draw limit {d.b1:.3f}, redraw limit {d.bn:.3f}")
for k, s in enumerate(d.stages):
    print(f"  stage {k + 1}: Ø{s['from']:.1f} -> Ø{s.to:.1f} mm, β {s.beta:.3f}")
P.plot_draw_plan(res);'''),
    md(r"""
How many draws would other materials need, and how does the verdict change?
"""),
    code('''for mid in ("dc01", "dc04", "dc06", "dx51", "s355mc", "ss304", "al5754"):
    r = part.evaluate(material=mid, volume=20000)
    dd = r.raw.ctx.draw
    print(f"{Mt.by_id(mid).short:16s} LDR {dd.ldr:4.2f}  blank Ø{dd.Dblank:6.1f}  {len(dd.stages)} draw(s)  score {r.score}")'''),
    md(r"""
## Forces

* Punch force (Schuler / Kalpakjian form): `F = π d t Rm (β − 0.7)`.
* Blank holder pressure after Siebel: `p = 0.0025 [(β − 1)³ + 0.005 d/t] Rm` (the empirical factor
  is 2 to 3 × 10⁻³), acting on the flange outside the die radius, roughly `π/4 (D0² − (d + 10 t)²)`.
* `100 t / D0 < 1.5` means the blank is thin enough to wrinkle without a blank holder.
"""),
    code('''print(f"punch force {d.F / 1000:.1f} kN, blank holder pressure {d.pBH:.2f} MPa, blank holder force {d.BHF / 1000:.1f} kN")
print(f"100 t / D0 = {d.relT:.2f} -> {'needs a blank holder' if d.relT < 1.5 else 'stiff enough'}")
P.plot_forces(res);'''),
    md("""
## Thinning and the forming limit

The wall thins most just above the punch radius. The checker estimates the thinning from how
close the first draw is to its limit and how tight the punch radius is, and plots the two
characteristic strain states in the FLD: the flange element drawn in (ε1 = −ε2, no thickness
change) and the wall at the punch radius (plane strain).
"""),
    code('''ep = -math.log(1 - d.thin)
print(f"estimated thinning at the punch radius {d.thin * 100:.0f} % -> major strain {ep:.3f}")
P.plot_flc(res.material, d.t, [("Wall at punch radius", ep, 0.0), ("Flange drawn in", -d.wallStrain, d.wallStrain)]);'''),
    md("""
## Findings and fixes
"""),
    code('''print(res.report().split("Recommended")[0])
passes = part.fix_all(material="dc04", volume=20000)
print("scores by pass:", [p.score for p in passes])
print("die radius after the fix:", passes[-1].raw.ctx.draw.dieR, "mm")'''),
    md("""
The strip layout of the blanks, two rows interlocked, and the cost of the drawing routes are in
notebooks 6 and 7.
"""),
    code('''P.plot_strip(res, "blank");'''),
]

# --------------------------------------------------------------------------- 06
NOTEBOOKS["06_strip_layout_and_progressive_die"] = [
    md("""
# 6. Strip layout and the progressive die

Material is often more than half the cost of a stamped part, so how the parts sit on the coil
matters. The checker answers that twice:

1. **A quick estimate** with every evaluation. It nests the flat blank, counts the stations and adds
   up the forces, so that all process routes can be ranked at once.
2. **The designed strip and die** on request. It prices hundreds of layouts, lays the best one out
   station by station and builds a die set of 3D solids around it. Every choice comes with its
   reason, and the strip and the die can be saved as STEP files.

The second part runs the web app's engine, so it needs [Node.js](https://nodejs.org) 18.3 or newer.
"""),
    code(SETUP),
    code('''part = smc.load_part(SAMPLES / "tray.step")
res = part.fix_all(material="dc01", volume=20000)[-1]
st = res.raw.strips
print(f"blank area {st.blank.area:.0f} mm2, t = {res.thickness} mm")'''),
    md(r"""
## Quick estimate: nesting on a strip

For each rotation of the blank (every 2°), the checker finds the smallest pitch `p` at which a
copy shifted along the strip keeps the bridge `b` to the first one. It slices both copies into thin
horizontal rows; in every row the blank covers a set of x-intervals, and the forbidden shifts are
the interval differences widened by `b`. The smallest allowed shift over all rows is the pitch,
the 1D form of a no-fit polygon. Then

$$W = H + 2e (+\ \text{carrier}), \qquad \text{utilisation} = \frac{A}{p\,W}$$

with `b = e = max(1.2 t, 1 mm)` for blanking and `max(1.5 t, 1.5 mm)` plus a carrier web of
`max(6, 4t + 4)` mm for a progressive die. For blanking, a second row turned 180° is slid along
(24 phases) and towards the first row until it touches; it is used when it saves more than 2 %.
"""),
    code('''best = sorted(st.blank.all, key=lambda c: -c.util)[:6]
print(f"{'angle':>5s} {'pitch':>7s} {'width':>7s} {'utilisation':>11s}")
for c in best:
    print(f"{c.deg:5.0f} {c.p:7.2f} {c.W:7.2f} {c.util * 100:10.1f} %")
fig, ax = plt.subplots(figsize=(6.5, 3.4))
ax.plot([c.deg for c in st.blank.all], [c.util * 100 for c in st.blank.all], color=P.SERIES[0], lw=2)
ax.set_xlabel("Rotation of the blank on the strip, degrees"); ax.set_ylabel("Material use, %")
ax.set_title("Material use against rotation (single row)", loc="left"); P.style(ax);'''),
    code('''P.plot_strip(res, "blank"); P.plot_strip(res, "prog");'''),
    md("""
### Grain direction

The strip runs along the rolling direction of the coil. A tight bend whose line runs along the
rolling direction is more likely to crack (notebook 3), so rotations that put tight bends
parallel to the rolling direction lose 4 percentage points of utilisation per bend in the
ranking, so the layout turns the part when that costs little material.

## Two rows for round blanks
"""),
    code('''cup = smc.load_part(SAMPLES / "drawn-cup.step").evaluate(material="dc04", volume=20000)
s1, s2 = cup.raw.strips.blank.single, cup.raw.strips.blank.double
print(f"one row: pitch {s1.p:.1f}, width {s1.W:.1f}, use {s1.util * 100:.1f} %")
print(f"two rows: pitch {s2.p:.1f}, width {s2.W:.1f}, use {s2.util * 100:.1f} %")
P.plot_strip(cup, "blank");'''),
    md("""
## Quick estimate: the stations

The quick plan of the progressive die uses the usual rules of thumb:

1. Pierce the holes and the pilot holes first (split over two stations when punches would sit
   closer than `3t + 2` mm).
2. Notch and trim the outline (a second station for outlines with many concave corners).
3. An idle station before forming, so the strip stiffens and the forming punches get room.
4. Form the bend groups (same direction, parallel lines) starting with the flanges deepest in the
   part; pre-form bends over 95°; flatten hems.
5. Cam-pierce holes that must be pierced after forming.
6. Restrike when springback is over 3° or the radius is under 0.5 t.
7. Cut off and eject.

Drawn parts get pilots, a lanced carrier, the draw and redraw stations, restrike, piercing and
trimming instead.
"""),
    code('''for k, s in enumerate(res.raw.frc.stations, 1):
    print(f"{k:2d}. {s.name:40s} {s.F:7.1f} kN  {s.note}")
print(f"total {res.raw.frc.totalKN:.0f} kN with 15 % for strippers -> {res.raw.frc.tonnes:.1f} t -> {res.raw.frc.press} t press (25 % reserve)")
P.plot_forces(res);'''),
    md("""
Cutting force per station is `shear strength × cut length × t` (shear strength ≈ 0.62–0.8 Rm),
plus 10 %. Forming stations use the wipe-die bending force with a pad.

## Press brake

For the laser-and-brake route each bend gets its own V-die and tonnage.
"""),
    code('''for b in res.raw.frc.brake:
    print(f"bend {b.bend + 1}: V{b.V} die, {b.tonnes:.2f} t, {b.perMeter:.1f} t per metre")'''),
    md("""
## The designed strip

`plan_tooling` designs the strip and the die for the design, material and volume of a result. It
prices every way of carrying the part at every 2° of part angle, drops the layouts that break a
rule, lays the best angle of every way out station by station and takes the cheapest. The method is
written out in [docs/strip-and-die.md](../../docs/strip-and-die.md).
"""),
    code('''import textwrap
from IPython.display import SVG

def indent(text):
    return textwrap.fill(text, 100, initial_indent="    ", subsequent_indent="    ")

def figure(value, unit):
    if not isinstance(value, str):
        value = f"{value:,.0f}" if value >= 100 else f"{value:.3g}"
    return f"{value} {unit or ''}".strip()

plan = res.plan_tooling()
s = plan.strip
print(f"{s['layout']}: pitch {s['pitch_mm']} mm, strip {s['strip_width_mm']} mm wide, {len(s['stations'])} stations, "
      f"{s['material_utilisation'] * 100:.0f} % of the strip used\\n")
for m in s["method"]:
    print(m["step"])
    print(indent(m["text"]))'''),
    code('''SVG(data=plan.files["tray-strip.svg"])'''),
    md("""
### Why this layout

Every decision is kept with its reason, so tooling can question it instead of guessing.
"""),
    code('''for q in s["reasons"]:
    print(q["question"], q["answer"])
    print(indent(q["because"]))'''),
    md("""
### What it was compared with

The price per part of the best layout of every way of carrying the part, split into what it pays
for. A layout that is harder to run gets a share added before the ranking (`ranked_at`).
"""),
    code('''kinds = [("metal", "Metal"), ("press_time", "Press time"), ("set_up", "Set-up"), ("die", "Die"), ("after_the_die", "After the die")]
fig, ax = plt.subplots(figsize=(7.5, 0.55 * len(plan.layouts) + 1.4))
for y, q in enumerate(reversed(plan.layouts)):
    x = 0
    for k, (key, label) in enumerate(kinds):
        if q[key]:
            ax.barh(y, q[key], left=x, height=0.55, color=P.SERIES[k], edgecolor="white", linewidth=1.5)
        x += q[key]
    ax.text(x, y, f"  {q['cost_per_part']:.2f}, ranked at {q['ranked_at']:.2f}", va="center", fontsize=8.5, color=P.INK)
ax.set_yticks(range(len(plan.layouts)), [q["layout"] for q in reversed(plan.layouts)])
ax.legend([plt.Rectangle((0, 0), 1, 1, color=P.SERIES[k]) for k in range(len(kinds))], [label for _, label in kinds],
          ncols=5, loc="lower left", bbox_to_anchor=(0, 1.08), frameon=False, fontsize=8.5, handlelength=1)
ax.set_xlim(0, 1.35 * max(q["cost_per_part"] for q in plan.layouts))
ax.set_xlabel("Cost per part, USD"); P.style(ax);
for q in plan.layouts:
    for c in q["cautions"]:
        print(f"{q['layout']}: {c}")
for q in s["rejected"]:
    print(f"{q['layout']} cannot be built: {q['reason']}")'''),
    md("""
### The stations

Each station has its force and the reason why it sits where it does.
"""),
    code('''for q in s["stations"]:
    print(f"{q['n']}. {q['name']}, {q['force_kN']:.0f} kN")
    print(indent(q["why"]))
f = s["forces_kN"]
print(f"cutting {f['cutting']:.0f} + forming {f['forming']:.0f} + stripping {f['stripping']:.0f} = {f['total']:.0f} kN "
      f"-> {s['press_tonnes']} t press, loaded to 80 % at most")'''),
    md("""
### The answer depends on the volume

A die that makes two parts per stroke costs more, but every part then takes half the press time. So
the best way of carrying the part changes with the number of parts a year.
"""),
    code('''for V in (2000, 20000, 500000):
    q = part.plan_tooling(volume=V, mods=res.settings.mods).strip
    print(f"{V:7,d} a year: {q['layout']}, {q['material_utilisation'] * 100:.0f} % material use, "
          f"{len(q['stations'])} stations, ${q['layouts'][0]['cost_per_part']:.2f} a part")'''),
    md("""
## The die set

The die is designed from the strip outwards: punches and openings from the cut outlines, bending
tools, plates, springs, guide posts, lifters, pilots, screws and dowels. The app shows it in 3D:

![The tray's die, taken apart in the app](../../assets/app-die.jpg)
"""),
    code('''die = plan.die
press = die["press"]
print(f"{die['pieces']} pieces, {die['mass_kg']:.0f} kg, cutting clearance {die['cutting_clearance_mm']} mm a side")
print(f"{press['size_t']} t press, load {press['load_t']:.0f} t, shut height {press['shut_height_mm']:.0f} mm, stroke {press['stroke_mm']:.0f} mm\\n")
print(f"{'Part':42s} {'pcs':>3s}  {'material':12s} {'hardness':11s} size")
for q in plan.parts:
    print(f"{q['name'][:42]:42s} {q['pieces']:3d}  {q['material']:12s} {q['hardness'] or '':11s} {q['size']}")'''),
    md("""
### The rule behind a part

Every part carries the rules that sized it: formula, numbers, reason and source.
"""),
    code('''for r in plan.parts[0]["rules"]:
    print(f"{r['name']}: {figure(r['value'], r['unit'])}")
    for line in (r["formula"], r["numbers"], r["why"], "Source: " + "; ".join(r["source"])):
        print(indent(line))'''),
    md("""
### The checks on the finished die

The finished die is measured again, independently of the rules that shaped it.
"""),
    code('''for c in plan.checks:
    print(f"{c['result']:7s} {c['name']:36s} {figure(c['value'], c['unit']):18s} {c['limit']}")'''),
    md("""
## STEP files

`save` writes the strip and the die as STEP files, with the parts list, the strip drawing, the
analysis as JSON and a report with every reason. The solids are exact, so holes stay cylinders in
CAD. `python tools/check_step.py FOLDER` opens them in OpenCascade and looks for invalid solids and
parts that overlap (it needs `pip install cadquery`).
"""),
    code('''import tempfile

out = Path(tempfile.mkdtemp())
for f in plan.save(out):
    print(f"{f.name:22s} {f.stat().st_size / 1024:6.0f} KB")'''),
    md("""
## A drawn cup

The same call plans a drawn cup: slots let the blank shrink, every draw has its own ring, punch,
ejector and blank holder.
"""),
    code('''cp = cup.plan_tooling()
print(cp)
for q in cp.strip["stations"]:
    print(f"{q['n']}. {q['name']}, {q['force_kN']:.0f} kN")
    print(indent(q["why"]))
SVG(data=cp.files["drawn-cup-strip.svg"])'''),
]

# --------------------------------------------------------------------------- 07
NOTEBOOKS["07_process_selection_and_cost"] = [
    md(r"""
# 7. Process selection and cost

The cheapest way to make a part depends on how many are needed. Laser cutting needs no tooling
but is slow; a progressive die costs tens of thousands up front and then makes a part a second.
The checker costs every feasible route with the same simple model:

$$\text{unit}(V) = \text{material} + \text{cycle} + \frac{\text{set-up}}{\text{batch}} + \frac{\text{tooling}}{V \cdot \text{years}}, \qquad \text{batch} = \text{clamp}(V/12,\ 25,\ 20\,000)$$

* **Material**: blank mass / nesting utilisation × price, less the scrap credit.
* **Cycle**: machine time × hourly rate (laser time from cut length and pierces, brake time from
  the number of bends, stroke rate for dies).
* **Set-up**: hours per batch × rate.
* **Tooling**: die cost grows with the blank size (`√(L W)`), the number of stations or
  operations, thickness and a factor for harder materials (DFMA-style estimates).

The figures are planning estimates to rank routes and find crossovers, not quotes.
"""),
    code(SETUP),
    code('''part = smc.load_part(SAMPLES / "tray.step")
res = part.fix_all(material="dc01", volume=20000)[-1]
print(f"{'route':42s} {'ok':>3s} {'tooling':>9s} {'material':>9s} {'cycle':>7s} {'set-up':>7s} {'unit':>7s}")
for o in sorted(res.options, key=lambda o: (not o.ok, o.unit(20000))):
    print(f"{o.name[:42]:42s} {'yes' if o.ok else 'no':>3s} {o.tool:9.0f} {o.mat:9.3f} {o.cycle:7.3f} {o.setup:7.1f} {o.unit(20000):7.3f}")'''),
    code('''P.plot_cost(res)
for c in res.raw.rec.cross:
    print(f"from {c.V:>7,d} a year: {c['from']} -> {c.to}")'''),
    md("""
## Rates

The rates are settings. With higher machine rates (for example a Swedish shop) the crossovers
move, because the cycle-heavy routes get dearer faster than the tooling-heavy ones.
"""),
    code('''for label, rates in [("default", smc.app_rates()), ("higher rates", smc.app_rates(laser=150, brake=105, press=160)),
                     ("3-year write-off", smc.app_rates(years=3))]:
    r = part.fix_all(material="dc01", volume=20000, rates=rates)[-1]
    cross = ", ".join(f"{c.to} from {c.V:,d}" for c in r.raw.rec.cross)
    print(f"{label:17s} best {r.best.o.id:9s} {r.best.unit:6.3f} USD | {cross}")'''),
    md("""
## Cheaper alternatives

The app also tries a few design-level changes and keeps those that save money without adding
findings: another grade in the same material group and the next thinner standard sheet (to be
checked for stiffness by R&D).
"""),
    code('''from sheetmetal_checker.rules import STD_T
fixmods = []
for p in part.fix_all(material="dc01", volume=20000)[:-1]:
    fixmods += [i.fixes[0].mod for i in p.issues if i.get("fixes") and i.fixes[0].get("mod")]
base = part.evaluate(material="dc01", volume=20000, mods=fixmods)
sev = lambda r: r.raw.verdict.c * 100 + r.raw.verdict.M
cands = [(f"Switch to {m.short}", dict(material=m.id, mods=fixmods)) for m in Mt.MATERIALS
         if m.id != "dc01" and m.group == "steel"]
thinner = [x for x in STD_T if x < base.thickness - 0.01][-1]
cands.append((f"Thinner sheet, {thinner} mm", dict(material="dc01", mods=fixmods + [{"type": "thickness", "t": thinner}])))
print(f"now: {base.best.o.name}, {base.best.unit:.3f} USD a part")
for label, kw in cands:
    r = part.evaluate(volume=20000, **kw)
    saving = base.best.unit - r.best.unit
    flag = "adds findings" if sev(r) > sev(base) else ""
    print(f"{label:28s} {r.best.unit:7.3f} USD  saving {saving:+.3f} a part ({saving * 20000:+,.0f} a year) {flag}")'''),
    md("""
## Every sample at three volumes
"""),
    code('''MATS = {"flat-plate": "dc01", "l-bracket": "dc01", "u-channel": "al6061t6", "z-bracket": "dc01", "tray": "dc01", "drawn-cup": "dc04"}
print(f"{'sample':11s} " + " ".join(f"{V:>30,d}" for V in (1000, 10000, 100000)))
for name, mat in MATS.items():
    r = smc.load_part(SAMPLES / f"{name}.step").fix_all(material=mat, volume=10000)[-1]
    cells = []
    for V in (1000, 10000, 100000):
        b = r.at_volume(V).best
        cells.append(f"{b.o.id} {b.unit:6.2f} USD")
    print(f"{name:11s} " + " ".join(f"{c:>30s}" for c in cells))'''),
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
            ep = ExecutePreprocessor(timeout=900, kernel_name="python3")
            ep.preprocess(nb, {"metadata": {"path": str(OUT)}})
        nbf.write(nb, str(path))
        print("wrote", path.relative_to(ROOT))
    return 0


if __name__ == "__main__":
    sys.exit(main())
