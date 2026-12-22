# sheetmetal-checker

The Python package of the [Sheet Metal Feasibility Checker](https://github.com/ajus00/sheet-metal-feasibility-checker):
STEP in; verdict, findings with one-click fixes, process and cost against volume, strip layout,
die set and forming physics out. The analysis is a line-by-line port of the web app's engine and
gives the same numbers (checked by the tests in `tests/`). The strip and die planner runs the app's
own code.

## Install

```bash
pip install -e ".[plots]"        # from this folder; ".[notebooks]" adds Jupyter, ".[test]" pytest
```

Python 3.10 or newer, NumPy and Shapely 2.1 or newer; Matplotlib for the figures. Designing the
strip and the die also needs [Node.js](https://nodejs.org) 18.3 or newer.

## Use

```python
from sheetmetal_checker import load_part

part = load_part("../samples/u-channel.step")
res = part.evaluate(material="dc01", volume=20000)
print(res.score, res.label)                  # 80 Manufacturable with changes
for issue in res.issues:
    print(issue.sev, issue.title, [f.label for f in issue.get("fixes") or []])
print(res.best.o.name, round(res.best.unit, 3))
print(res.report())

passes = part.fix_all(material="dc01", volume=20000)   # the app's "Apply all fixes"

plan = res.plan_tooling()                    # optimised strip and die set
print(plan.report(rules=True))               # with every reason, formula, check and source
plan.save("u-channel-tooling")               # strip and die as STEP, parts list, drawing, report
```

```bash
python -m sheetmetal_checker ../samples/tray.step -m dc04 -v 50000 --fix-all --json tray.json --plots figures/
python -m sheetmetal_checker ../samples/tray.step --tooling tray-tooling
sheetmetal-check --materials
```

## Modules

| Module | Contents |
|---|---|
| `api` | `load_part`, `Part`, `Result`, `report`, `summary`, `materials_table` |
| `step` | STEP (ISO 10303-21) reader: entities, units, B-rep, surfaces, curves |
| `mesh` | Meshing every face from its surface equation (Shapely/GEOS triangulation) |
| `recognition` | Thickness, skins and sides, bends, drawn walls, unfolding |
| `rules` | Design model, design changes (mods), measurements, design rules, verdict |
| `drawn` | Round drawn cups: blank, radii, draw plan, drawn-part rules |
| `strip` | Quick strip estimate for the process comparison |
| `process` | Station plan, forces and press size, process routes and cost |
| `tooling` | `ToolingPlan`: the optimised strip, the die set, their reasons, checks and STEP files |
| `pipeline` | `prepare` and `evaluate`: everything after recognition in one call |
| `materials` | Material data and forming physics |
| `plots` | Matplotlib figures: part, flat pattern, strip, cost, forces, FLD, flow curves, yield locus, springback, draw plan |

The guides are in the repository's [docs](https://github.com/ajus00/sheet-metal-feasibility-checker/tree/main/docs)
folder, the notebooks in [notebooks](notebooks).

## Tests

```bash
pytest
```

The reference results in `tests/reference` are written by the web app's own engine
(`tests/js/export_reference.mjs` in the repository root). The tests of the strip and die planner
need Node.js; with CadQuery installed they also check the solids in OpenCascade.

MIT licence.
