# STEP Graph Parser

Live: <https://ajumenon.com/step-graph/> · Tutorial and working principle: <https://ajumenon.com/step-graph/how-it-works/>

Reads a STEP file (ISO 10303-21; AP203, AP214, AP242) in the browser and turns its B-rep into graphs:

- **Face adjacency graph**: one node per face, one link per pair of faces sharing an edge, with convexity (convex, concave, smooth) and dihedral angle.
- **PMI layer** (AP242 semantic PMI): datums, geometric tolerances and dimensions, linked to the faces they control.
- **Topology graph**: body → shell → face → loop → edge → vertex.
- **Raw entity graph**: every STEP record and every reference.

Exports: node-link JSON (networkx), GraphML, CSV, SVG. The file is never uploaded.

## Files

| Path | What it is |
|---|---|
| `stepgraph.js` | Parser and graph builder, no dependencies. Works in the browser and in Node. |
| `worker.js` | Runs the parser in a Web Worker. |
| `index.html` | The app: upload, d3-force drawing, tables, exports. |
| `how-it-works/` | Tutorial and explanation of the working principle. |
| `cli/step2graph.js` | Command-line batch converter. |
| `samples/` | Four test parts made with OpenCASCADE. |
| `vendor/d3.min.js` | d3 7.9.0 (ISC licence, see `vendor/LICENSE-d3.txt`). |

## Run locally

```sh
python -m http.server 8000     # from the repository root, then open http://localhost:8000/step-graph/
```

## Command line

```sh
node step-graph/cli/step2graph.js part1.step part2.stp
# writes <name>_faces_pmi.json, _faces.graphml, _topology.json, _entities.json, _faces.csv, _adjacency.csv
```

## Python

```python
import json, networkx as nx
G = nx.node_link_graph(json.load(open("part_faces_pmi.json")), edges="links")  # networkx 3.4+
```

## Limitations

Convexity is unknown on B-spline and swept faces; assemblies are not placed; graphical-only PMI is counted but not linked; no tessellation or 3D view.

© Aju Sukumaran Menon
