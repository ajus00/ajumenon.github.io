# Changelog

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
