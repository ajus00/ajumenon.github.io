# sheetmetal-checker

The Python package of the [Sheet Metal Feasibility Checker](https://github.com/ajus00/sheet-metal-feasibility-checker):
a STEP file in; the answer, what has to change, the price at every volume, the strip and the die out.

There is one engine, the web app's own (`app/js`). `check` runs it with Node.js and hands the result back as plain
Python data, so Python and the app always give the same answer. Beside it, four modules show the main steps in readable
Python: reading STEP, meshing, recognising bends, and the forming physics. The tests compare them with the engine.

## Install

```bash
pip install -e ".[plots]"        # from this folder; ".[notebooks]" adds Jupyter, ".[test]" pytest
```

Python 3.10 or newer, NumPy and Shapely 2.1 or newer, [Node.js](https://nodejs.org) 18.3 or newer, and Matplotlib for
the figures. The package needs the rest of the repository: install it from a clone, or set `SHEETMETAL_ENGINE` to the
folder of one. `SHEETMETAL_NODE` names the Node.js program when it is not on the path.

## Use

```python
from sheetmetal_checker import check, compare, load_part

res = check("../samples/faulty.step", material="dc01", volume=20000)
print(res.title)                             # Yes, if you change 4 things
for f in res.must_change:                    # what, why, which dimension, what it has to be
    print(f["title"], "|", f["because"], "|", f["dimension"], "|", f["solutions"])

better = res.accept_all()                    # or res.accept("Flange 2 mm longer") for one of them
print(better.price, better.best["name"])     # a part, and the cheapest way of making it at this volume
for q in better.reasons:                     # why this strip layout
    print(q["question"], q["answer"], q["because"])
better.save("faulty-checked")                # report, page to sign, data, DXF, strip and die as STEP

better.at_volume(500_000).strip["layout"]    # the same part at another volume
better.cheaper                               # what would make it cheaper, and by how much
check("part.step", material={"like": "dc01", "short": "Our DC01", "Rm": 310}, shop="shop.json")   # your own data
compare("part-A.step", "part-B.step")        # what changed, and what that costs in a die for the old version

part = load_part("../samples/u-channel.step")  # the Python reader: part.bends, part.flat, part.mesh, part.model
```

`res.data` holds everything as one dictionary; it is the file the app saves as "All data (JSON)".

```bash
python -m sheetmetal_checker ../samples/tray.step -m dc04 -v 50000 --accept-all --out tray-checked --plots figures
python -m sheetmetal_checker new.step --old old.step      # what changed between two versions, and what it means for the die
                                                          # --old-changed: a die for the old version with the changes it needed
sheetmetal-check ../samples/tray.step --rules        # every rule with formula, numbers and source
sheetmetal-check --materials
```

## Modules

| Module | Contents |
|---|---|
| `engine` | `check`, `compare` and the class `Check`: the whole check through the app's engine |
| `part` | `load_part` and the class `Part`: one body of a STEP file, read in Python |
| `step` | STEP (ISO 10303-21) reader: entities, units, solids, surfaces, curves |
| `mesh` | Every face meshed from its surface equation (triangulated by Shapely) |
| `recognition` | Thickness, skins and sides, bends, drawn walls, flat pattern |
| `materials` | 21 grades and the forming physics: flow curves, forming limits, springback, bending and drawing limits |
| `plots` | Matplotlib figures: part, flat pattern, price, forces, forming limit, flow curves, yield locus, springback, draws |

The guides are in the repository's [docs](https://github.com/ajus00/sheet-metal-feasibility-checker/tree/main/docs)
folder, seven worked examples in [notebooks](notebooks).

## Tests

```bash
pytest
```

`tests/reference` holds what the engine says about 60 parts and 21 grades (`npm run reference` in `tests/js` writes it);
the Python modules have to agree. With CadQuery installed, the solids of strip and die are also opened in OpenCascade.
`test_docs.py` runs the Python examples of the guides.

MIT licence.
