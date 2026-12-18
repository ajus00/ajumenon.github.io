#!/usr/bin/env python3
"""Generate python/notebooks/ShearCuttingFEM.ipynb (run, then execute with --execute to store outputs)."""
import os, sys
import nbformat as nbf

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "python", "notebooks", "ShearCuttingFEM.ipynb")

nb = nbf.v4.new_notebook()
C = []
md = lambda s: C.append(nbf.v4.new_markdown_cell(s.strip()))
code = lambda s: C.append(nbf.v4.new_code_cell(s.strip()))

md("""
# Shear Cutting FEM Lab in Python

Finite-element simulation of punching and blanking of high-strength steel sheet, from a notebook.
The solver is the same code as the [web app]({{WEBSITE}}app/) and the desktop program, run here through an
embedded V8 JavaScript engine, so the numbers match the browser exactly.

What this notebook shows:

1. one simulation: force, strain field, cut edge, tool loading and tool stress
2. tool edge design: radius, chamfer, double chamfer and a drawn profile
3. a clearance study
4. your own sheet material from tensile data
5. tool wear evolution, strokes per regrind and production life

Every run takes a few seconds with `quality="fast"`; use `"std"` or `"fine"` for final numbers.
""")
code("""
# Install once (from the repository root):  pip install ./python
# or in this notebook:                       %pip install mini-racer numpy matplotlib pandas
import os, sys
sys.path.insert(0, os.path.abspath(".."))      # use the package next to this notebook when not installed
import scfem
import pandas as pd
import matplotlib.pyplot as plt
plt.rcParams.update({"figure.dpi": 110, "font.size": 10})
pd.set_option("display.precision", 3)

lab = scfem.Lab()
print("scfem", scfem.__version__)
""")
md("## Material library\nMeasured AHSS grades and typical values for VDA 239-100 / EN grades. `true_fracture_strain` drives the ductile fracture model.")
code("""
lab.materials()[["id", "name", "family", "Rp02_MPa", "Rm_MPa", "A80_pct", "true_fracture_strain", "source"]]
""")
md("""
## 1. One simulation

A round Ø10 mm hole in 2 mm DP980 with 10 % clearance per side, punch edge radius 20 µm and die edge radius 30 µm.
`frames=4` stores four states of the stroke for plotting.
""")
code("""
res = lab.simulate(material="dp980", thickness=2.0, punch_diameter=10, clearance=10,
                   punch=scfem.Radius(0.02), die=scfem.Radius(0.03),
                   lubricant="oil", speed=100, tool_steel="d2", coating="none",
                   quality="fast", frames=4)
pd.Series(res.summary)
""")
code("""
fig, ax = plt.subplots(1, 2, figsize=(12, 4.4), layout="constrained")
res.plot_force(ax[0])
res.plot_field("eps", frame=2, ax=ax[1], zoom=1.0)
plt.show()
""")
md("The cut edge as the FE model leaves it (x measured from the punch flank, the dotted lines are the punch and die flanks):")
code("""
res.plot_edge()
plt.show()
""")
md("Contact load along the punch profile (negative s: face, positive s: flank) and the elastic stress in the punch edge at peak force:")
code("""
fig, ax = plt.subplots(1, 2, figsize=(12, 4.4), layout="constrained")
res.plot_tool_loading("punch", ax=ax[0])
res.plot_tool_stress("punch", "vm", ax=ax[1])
plt.show()
""")
md("""
## 2. Tool edge design

Profiles use the same definitions as the tool designer of the web app. A drawn edge takes points `(a, b, r)`:
`a` is the distance from the flank line, `b` from the face line, `r` the corner radius at that point.
Every profile can also take `land=` (mm), `relief=` (degrees) and, for the punch, `face=` (degrees).
""")
code("""
from scfem import plots
designs = {
    "radius 0.05":       scfem.Radius(0.05),
    "chamfer 0.15×45°":  scfem.Chamfer(0.15, angle=45, corner=0.02),
    "double chamfer":    scfem.DoubleChamfer(0.08, 20, 0.08, 60, corner=0.02),
    "drawn":             scfem.Drawn([(0.12, 0, 0.02), (0.04, 0.03, 0.03), (0, 0.10, 0.02)]),
}
plots.profiles(lab, designs, thickness=2.0)
plt.show()
""")
code("""
rows = []
for name, punch in designs.items():
    r = lab.simulate(material="dp980", thickness=2.0, clearance=10, punch=punch, quality="fast")
    s = r.summary
    rows.append({"punch edge": name, "force (kN)": s["peak_force_kN"], "burnish (%)": s["hole_burnish_pct"],
                 "blank burr, model (µm)": s["burr_blank_model_um"], "punch σvM (MPa)": s["punch_vonMises_MPa"],
                 "chipping index": s["chipping_index"], "life (strokes)": s["tool_life_strokes"]})
designs_table = pd.DataFrame(rows).set_index("punch edge")
designs_table
""")
md("""
## 3. Clearance study

Force falls slightly and rollover grows with clearance; the wear-limited tool life follows the contact loads.
""")
code("""
rows = []
for c in [6, 10, 14, 18]:
    s = lab.simulate(material="dp980", thickness=2.0, clearance=c, quality="fast").summary
    rows.append({"clearance (%)": c, "force coefficient": s["force_coefficient"], "rollover (%)": s["hole_rollover_pct"],
                 "burnish (%)": s["hole_burnish_pct"], "fracture (%)": s["hole_fracture_pct"], "life (strokes)": s["tool_life_strokes"]})
clr = pd.DataFrame(rows).set_index("clearance (%)")
fig, ax = plt.subplots(figsize=(7, 4), layout="constrained")
clr[["rollover (%)", "burnish (%)"]].plot(ax=ax, marker="o", color=["#5b8def", "#9aa5b1"])
ax.set_ylabel("% of thickness"); ax.grid(alpha=.25); ax.spines[["top", "right"]].set_visible(False)
plt.show()
clr
""")
md("""
## 4. Your own sheet material

Give the tensile data of your coil: `YS` and `UTS` in MPa, uniform elongation `Ag` as a fraction, `A` (A80) in %
and the true fracture strain `TFS` (from the fracture area of a tensile test, ln(A0/Af)).
""")
code("""
my_steel = dict(name="My CP1000 coil", YS=850, UTS=1020, Ag=0.07, A=10, TFS=0.62, HV=320)
r = lab.simulate(custom_material=my_steel, thickness=1.8, clearance=12, quality="fast")
pd.Series(r.summary)[["peak_force_kN", "force_coefficient", "hole_rollover_pct", "hole_burnish_pct", "tool_life_strokes"]]
""")
md("""
## 5. Tool wear and production life

The life study applies the Archard wear computed from the FE contact to both tools and simulates the cut again at five
increasing wear depths. Strokes then follow for any tool steel and coating. The burr on the part is
`burr_factor × equivalent radius` of the worn edge that forms it (the die edge for a hole, the punch edge for a blank);
calibrate `burr_factor` with one measured burr.
""")
code("""
study = lab.life_study(material="dp980", thickness=1.5, clearance=10, quality="fast")
study.table(tool_steel="d2", coating="none", part="hole")
""")
code("""
fig, ax = plt.subplots(1, 2, figsize=(12, 4.6), layout="constrained")
study.plot_burr(ax=ax[0], part="hole")
study.plot_profiles("punch", ax=ax[1])
plt.show()
""")
md("Production life with your press and tool data (prices are examples):")
code("""
press = dict(spm=30, oee=70, pps=1, hday=16, allowP=3.0, allowD=2.0, extra=0.05, down=0.5,
             cP=250, cD=400, cR=80, cH=200)
e = study.evaluate(tool_steel="d2", coating="none", part="hole", burr_limit=0.15, wear_limit=0.03, production=press)
p = e["prod"]
pd.Series({
    "strokes per regrind": e["ev"]["Ng"], "limited by": e["ev"]["gov"],
    "regrinds punch / die": f"{p['nP']} / {p['nD']}",
    "strokes until replacement, punch": p["lifeP"], "strokes until replacement, die": p["lifeD"],
    "production hours per regrind": p["hReg"], "tooling cost per 1000 parts (€)": p["cost1000"],
})
""")
md("Strokes per regrind for every tool steel and coating (same worn shapes, rate scaled with wear coefficient and hardness):")
code("""
cmp = study.compare_tooling(part="hole")
cmp.set_index("tool_steel").round(-3)
""")
md("""
## 6. Shaped punch in 3D

`simulate_3d` runs the true 3D model (tetrahedral elements) for a rectangle, square, slot or round punch. A quarter of
the punch is modelled; the summary gives the whole-punch force and the cut edge on the straight side and in the corner.
""")
code("""
r3 = lab.simulate_3d(shape="rect", length=20, width=10, corner_radius=1.5,
                     material="dp980", thickness=1.5, clearance=10, quality="fast")
fig, axs = plt.subplots(1, 2, figsize=(12, 4), layout="constrained")
r3.plot_force(axs[0]); r3.plot_outline(axs[1])
plt.show()
pd.Series(r3.summary)[["peak_force_kN", "handbook_force_kN", "force_per_mm_straight_N", "force_per_mm_corner_N",
                       "rollover_straight_pct", "rollover_corner_pct", "burnish_straight_pct", "burnish_corner_pct"]]
""")
md("""
## Export

All results are plain Python data: `res.raw` holds everything the solver returned.
""")
code("""
res.force_curve().to_csv("force_curve.csv", index=False)
study.table().to_csv("wear_states.csv", index=False)
designs_table.to_csv("tool_designs.csv")
lab.close()
print("saved force_curve.csv, wear_states.csv, tool_designs.csv")
""")
md("""
## Method and limits

Explicit dynamic, updated-Lagrangian FE in 2D (axisymmetric or plane strain) and in 3D (shaped punches) with J2 plasticity, Swift–Voce hardening
fitted to Rp0.2, Rm and Ag, Johnson–Cook rate and thermal terms, adiabatic heating, and Cockcroft–Latham ductile
fracture with element deletion. Tools are rigid profiles; tool stress comes from a separate elastic FE at peak force.
Wear uses Archard's law with assumed coefficients: compare designs on the same basis, and calibrate absolute life with
one observed regrind interval. See `METHOD.md` in the repository for equations, validation runs and limits.
""")

nb["cells"] = C
nb["metadata"] = {"kernelspec": {"name": "python3", "display_name": "Python 3", "language": "python"},
                  "language_info": {"name": "python"}}

import json
proj = json.load(open(os.path.join(ROOT, "project.json")))
for c in nb["cells"]:
    c["source"] = c["source"].replace("{{WEBSITE}}", proj["website"])
os.makedirs(os.path.dirname(OUT), exist_ok=True)
nbf.write(nb, OUT)
print("wrote", OUT)

if "--execute" in sys.argv:
    from nbconvert.preprocessors import ExecutePreprocessor
    nb = nbf.read(OUT, as_version=4)
    ExecutePreprocessor(timeout=900, kernel_name="python3").preprocess(nb, {"metadata": {"path": os.path.dirname(OUT)}})
    nbf.write(nb, OUT)
    print("executed and saved with outputs")
