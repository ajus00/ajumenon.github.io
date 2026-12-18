# Changelog

## 2.1.0 (2026-12-18)

- **Shaped punches in 3D:** true 3D finite-element model (linear tetrahedra with average nodal pressure) for
  rectangle, square, slot and round punches, with the same material law, fracture criterion and edge profiles as the
  2D model. Whole-punch force, and force per mm, rollover, burnish and fracture along the cut line from the straight
  side into the corner. New section *Shaped punch in 3D* with its own 3D viewer, and `Lab.simulate_3d` in Python.
- **Validation:** the 3D model against the 2D model (round punch against axisymmetric, straight side against plane
  strain) and a corner-radius study (`tests/js/validate3d.js`, `tests/js/smoke3d.js`); METHOD.md section 11.
- **Documentation:** user guide for every section of the simulator, a glossary of the results, FAQ on the website.

## 2.0.0 (2026-12-14)

- **Tool designer:** sharp, radius, chamfer, double chamfer and drawn edge profiles with per-corner radii, land with
  relief and punch face angle, for punch and die; the FE contact uses the exact outline.
- **Tool-life study:** Archard wear from the FE contact applied to both tools, cut simulated again at five wear
  states; burr growth, strokes per regrind, tool steel × coating ranking.
- **Production life:** regrinds, strokes and days until replacement, tooling cost per 1000 parts.
- **Cut edge:** rollover, burnish, fracture and fracture angle measured on the ordered FE boundary against local
  surface lines (rollover now grows with clearance as in experiments); burr from the edge-rounding model.
- **Wear accounting:** net slip over short intervals spread over each node's tributary length; fine wear bins.
- **Tool stress:** uniform fine mesh over the whole edge zone (fixes spurious peaks at chamfer corners).
- **Distribution:** website with landing page, single-file desktop program for Windows, macOS and Linux, Python
  package (`scfem`) with a Jupyter notebook, GitHub workflows for Pages and releases.

## 1.0.0

- Axisymmetric and plane-strain explicit FE of punching with ductile fracture, 3D viewer, material library,
  tool stress and chipping screening, wear-limited tool life, advisor and optimisation study.
