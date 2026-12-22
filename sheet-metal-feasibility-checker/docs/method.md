# Working principles and method

This document explains how the checker gets from a STEP file to a verdict, design fixes, a
manufacturing route, a strip layout and the forming physics, with every formula and threshold
it uses. The web app (`app/js`) and the Python package (`python/sheetmetal_checker`) implement
the same method line by line; file names below are given for both.

The strip layout and the die set that the app designs in full have a page of their own:
[How the strip and the die are designed](strip-and-die.md).

* [1. Data flow](#1-data-flow)
* [2. Reading STEP](#2-reading-step)
* [3. Meshing](#3-meshing)
* [4. Recognising sheet metal](#4-recognising-sheet-metal)
* [5. Unfolding and the K-factor](#5-unfolding-and-the-k-factor)
* [6. Design model and one-click fixes](#6-design-model-and-one-click-fixes)
* [7. Measurements and design rules](#7-measurements-and-design-rules)
* [8. Deep-drawn parts](#8-deep-drawn-parts)
* [9. Strip layout](#9-strip-layout)
* [10. Die stations, forces and press size](#10-die-stations-forces-and-press-size)
* [11. Process routes and cost](#11-process-routes-and-cost)
* [12. Forming physics](#12-forming-physics)
* [13. Material data](#13-material-data)
* [14. Validation](#14-validation)
* [15. Limits](#15-limits)

## 1. Data flow

```
STEP text ──► parse entities ──► B-rep (faces, loops, edges, surfaces)          step.js / step.py
          ──► mesh every face from its surface equation                         tess.js / mesh.py
          ──► thickness, skins, sides, bends, drawn walls, unfolded flat        sheet.js / recognition.py
          ──► editable design (bends, outline, holes) + one-click changes       rules.js / rules.py
          ──► measurements ──► design rules ──► findings with fixes, verdict    rules.js, drawn.js
          ──► strip layouts (blanking, progressive)                             strip.js / strip.py
          ──► die stations, forces, press size                                  process.js / process.py
          ──► process routes, cost against volume, recommendation               process.js / process.py
          ──► every way of carrying the part, priced; the best strip            layout.js, stations.js
          ──► die set: tools, plates, springs, checks, exact solids             dieset.js, brep.js
          ──► STEP files, parts list, report                                    stepout.js, export.js
```

`pipeline.evaluate(analysis, design, settings)` runs everything after recognition in one call
for one material, annual volume, list of design changes, K-factor override and set of rates.
Recognition runs once per file; `evaluate` runs again for every change, which takes well under
a second in the browser. The last three steps are described in
[strip-and-die.md](strip-and-die.md). They exist once, in `app/js`; Python runs that same code
through Node.js (`Result.plan_tooling`).

## 2. Reading STEP

A STEP file (ISO 10303-21) is a list of numbered entities such as
`#12 = CARTESIAN_POINT('', (0., 0., 1.2));`. The reader tokenises the data section, keeps
every entity by number (including complex entities written as `( A(...) B(...) )`) and resolves
references when they are used. Supported application protocols are AP203, AP214 and AP242
(they share the geometry and topology schema).

* **Units.** The length unit comes from `SI_UNIT` with its prefix or from a
  `CONVERSION_BASED_UNIT` (inch, foot); everything is converted to millimetres.
* **Topology.** `MANIFOLD_SOLID_BREP` (and `BREP_WITH_VOIDS`) → `CLOSED_SHELL` →
  `ADVANCED_FACE` (with its `same_sense` flag) → `FACE_BOUND` / `FACE_OUTER_BOUND` →
  `EDGE_LOOP` → `ORIENTED_EDGE` → `EDGE_CURVE` → `VERTEX_POINT`.
* **Surfaces.** `PLANE`, `CYLINDRICAL_SURFACE`, `CONICAL_SURFACE`, `SPHERICAL_SURFACE`,
  `TOROIDAL_SURFACE`, `B_SPLINE_SURFACE_WITH_KNOTS` (rational or not), placed by
  `AXIS2_PLACEMENT_3D`.
* **Curves.** `LINE`, `CIRCLE`, `ELLIPSE`, `B_SPLINE_CURVE_WITH_KNOTS` (rational or not),
  `SURFACE_CURVE` / `SEAM_CURVE`, `TRIMMED_CURVE`. Each edge is sampled into a polyline:
  circles by angle (about 6° a segment), B-splines by evaluating the de Boor algorithm.
* **Bodies.** Every solid in the file becomes a body; the app and `load_part` analyse the body
  with the most faces and let the user pick another.

## 3. Meshing

Every face is meshed from its own surface equation (no external CAD kernel):

1. The face's loops (outer boundary and holes) are mapped into the parameter plane of the
   surface: (u, v) on a plane frame, (angle, height) on a cylinder or cone, (longitude,
   latitude) on a sphere, (two angles) on a torus, and a closest-point inversion for B-spline
   surfaces. Angles are unwrapped so that loops which cross the seam stay continuous, and the
   parameters are scaled by typical lengths so the triangles are close to isotropic.
2. Large or curved faces are split into a grid of cells; each loop polygon is clipped to each
   cell (polygon-clipping in the browser, shapely in Python).
3. Each cell is triangulated (earcut in the browser, a constrained Delaunay triangulation in
   Python) and the vertices are mapped back to 3D with the exact surface equation and its
   analytic normal.

From the mesh every face gets an area and up to 60 normal samples. Against OpenCascade's
mesher the face areas agree within 0.18 % on every sample face (0.022 % over the whole part),
and the analysis results are identical (see [Validation](#14-validation)).

## 4. Recognising sheet metal

`recognition.analyze_body` (`sheet.js: analyzeBody`) decides whether the body is sheet metal
and extracts what the rules need.

**Thickness.** The candidate wall thicknesses come from face pairs that face each other at a
constant distance:

* two parallel planes with opposite normals whose outlines overlap (the share of sample points
  of the smaller face that fall inside the larger one weights the pair);
* two coaxial cylinders, one convex and one concave, that overlap in angle (the difference of
  the radii is the distance);
* concentric spheres and tori (formed corners).

The distances are clustered (tolerance `max(0.003 mm, 0.6 %)`), and the cluster with the largest
paired area gives the thickness `t`. Pairs at other distances that cover more than 1 % of the
area raise a warning (coining, machining, countersinks).

**Skins and sides.** Faces that belong to a pair at distance `t` are skin faces; neighbouring
faces that meet at less than 15° belong to the same smooth patch (union-find over the edges).
The skin patches are 2-coloured through the pair relation (breadth-first search), which gives
side A and side B of the sheet; the remaining faces are cut edges. The part is sheet metal when

```
skin area / total area > 0.6   and   t ≤ 25 mm   and   t < 0.35 × second-largest bounding-box size
```

Otherwise the verdict is *Not a sheet metal part* with the reason.

**Bends.** Side-A cylindrical skin faces with the same axis line and radius form one bend
(split bends are merged). The inside radius is `Ri = r` for a concave face and `r − t` for a
convex one, the bend angle comes from the angular coverage of the faces (1° bins), the length
from their axial extent, and up or down from whether side A is on the inside.

**Formed and drawn surfaces.** Skin area on cones, spheres, tori and B-splines counts as
formed (embossed, beaded or drawn) area. Full cylindrical walls around an axis with planar
skin faces at their ends are recognised as a drawn shell (`drawnWalls`), which switches the part
to the deep-drawing module (section 8).

## 5. Unfolding and the K-factor

The bend allowance, the length of the bend zone in the flat, is

```
BA = θ · (Ri + K · t)          θ in radians
```

The K-factor (position of the neutral fibre) follows DIN 6935:

```
k = 0.65 + 0.5 · lg(Ri / t),     K = k / 2,     0.1 ≤ K ≤ 0.5
```

so K ≈ 0.25 at Ri/t = 0.5 and K = 0.5 from Ri/t ≈ 5. A K-factor can be set by hand in the
settings (`k_factor` in Python) when the shop has its own value.

The unfolding starts from the largest planar side-A face and walks the face graph breadth
first. Each planar face gets a rigid transform into the flat; crossing a bend applies a rotation
by the bend angle about the bend line plus a shift of `BA` perpendicular to it. The side-A loops
of all faces are mapped into the flat, the cut-edge boundary is traced into one outer outline
and its holes, and every bend gets its entry and exit lines and centre line in the flat.

## 6. Design model and one-click fixes

`build_design` turns the unfolded part into an editable model: bends (radius, angle, K, BA,
lines in the flat, parent and child face), the outline, the holes and the flat polygon of every
face. Every fix is a small record (a *mod*) applied to this model by `apply_mods`, so changes
can be stacked, undone and evaluated again:

| Mod | Effect |
|---|---|
| `thickness` | new sheet thickness (bend allowances and every rule follow) |
| `material` | another grade |
| `bendRadius`, `allRadius` | new inside radius for one or all bends; flanges shift by the change of BA |
| `extendFlange` | lengthens a flange: the outline beyond the bend moves out |
| `moveHole` | moves a hole or cut-out in the flat |
| `resizeHole` | changes a round hole to a standard punch diameter |
| `relief` | cuts a rectangular bend relief (width ≥ t, reaching 0.5 t + 0.25 mm past the bend zone) |
| `pierceAfterForm` | marks a hole to be cam-pierced after forming (accepted near or across a bend) |
| `drawR` | new punch or die radius of a drawn shell |

**Apply all fixes** takes the first fix of every finding, applies them, checks again and
repeats (three passes in the app, four in `fix_all`), because a fix can uncover another rule.

## 7. Measurements and design rules

`measure` (`rules.js` / `rules.py`) measures the flat pattern after the design changes. Every
distance is taken in the flat, in millimetres:

| Measurement | How it is taken |
|---|---|
| Flange length of every bend | 15 rays from the bend's exit line (and from its entry line) across the flat polygon of the flange; shortest, median and longest hit |
| Hole to edge | shortest distance between the hole outline and the outer outline |
| Hole to bend | shortest distance from the hole outline to the bend-zone lines; zero, marked *crosses*, when the hole reaches into the bend zone |
| Hole to hole | outline-to-outline distance for every pair whose bounding boxes are closer than 3 t + 2 mm |
| Webs | rays inwards from every loop, one every max(0.4 mm, t/2), that hit an opposite edge |
| Gaps (slots and notches) | rays outwards from the outer outline that hit the outline again |
| Bend relief | at both ends of every bend line: the sheet goes on past the end (no relief), a cut-out of width *w* and depth starts there (relief), or the bend runs out at the edge |
| Overlap in the flat | a 5 × 5 grid of points of every smaller face polygon, tested against every larger one |
| Area and cut length | outline area minus the holes; outline plus hole perimeters |

The checks (`run_checks`) turn these numbers into findings. A finding has a code, a severity
(critical, major, minor or info), a title, a plain-words detail, the source of the rule, the
place to highlight on the part and in the flat, and zero or more fixes. A fix is a mod from
section 6, so the app can apply it, check again and show the cost effect. The full list of
rules with their limits and sources is in [design-rules.md](design-rules.md).

The material checks use the rolling direction of the best blank layout (section 9): the strip
runs along the rolling direction, so the bend lines' angle to the strip says which bends are
parallel to the grain.

The verdict counts the findings:

```
score = max(0, 100 − 25 · critical − 10 · major − 3 · minor)
```

| Findings | Verdict |
|---|---|
| any critical | Not manufacturable as designed |
| major, no critical | Manufacturable with changes |
| only minor | Manufacturable, minor improvements |
| none, or info only | Manufacturable |

## 8. Deep-drawn parts

Parts with a full cylindrical wall (`drawnWalls`) go through `drawn.py` (`drawn.js`), which
handles round cups and flanged cups.

**Blank.** The mid-surface area is the mean of the side-A and side-B skin areas, plus the
area of every hole (holes are pierced after drawing, so the blank is solid there). Constant
surface area gives

```
D0 = √(4 · A_mid / π)
```

Each side gets a trim allowance of `max(2 t, 0.025 · D0)`, raised to the expected ear height
plus 0.5 mm when that is larger, and the blank diameter is rounded up to 0.5 mm. The ear height
from planar anisotropy is estimated as `0.25 · |Δr| · (D_blank − D_out) / 2` when `|Δr| ≥ 0.1`,
with four ears at 0° and 90° to the rolling direction for Δr > 0 and at 45° for Δr < 0.

**Radii and holes.** Toroidal skin faces give the punch radius (inside the wall diameter) and
the die radius (outside it). Cut loops in the bottom, the flange or the wall are holes; their
distances to the drawn radii and to the flange edge are measured.

**Draw plan.** The limiting draw ratio comes from the normal anisotropy (Hosford and Caddell):

```
LDR = exp(0.74 · √((1 + r̄) / 2))
first draw   β1 ≤ 0.93 · LDR
each redraw  βn ≤ 1 + 0.27 · (LDR − 1)
```

The plan adds draws from the blank diameter until the punch diameter `d` is reached (at most
eight). The forces are

```
punch force          F   = π · d · t · Rm · (β − 0.7)                          (Kalpakjian)
blank-holder press.  pBH = 0.0025 · ((β − 1)³ + 0.005 · d / t) · Rm            (Siebel)
blank-holder force   BHF = pBH · π/4 · (D_blank² − (d + 10 t)²)
```

Siebel's formula is printed with the power 3 in some books and 2 in others; the app uses 3. The
power 2 gives up to a third more pressure, so set the blank holder in the try-out.

**Thinning.** The thinning at the punch radius is an empirical estimate: about 6 % at a light
first draw rising to about 20 % at the limit,

```
thin = (0.06 + 0.14 · min(1.2, β1 / β1,max)³) · (1 + 0.3 · max(0, (4 t − r_punch) / (4 t)))
```

and the plane-strain point `(ε1 = −ln(1 − thin), ε2 = 0)` is checked against the forming limit
curve (section 12). The relative blank thickness `100 · t / D0` is the wrinkling indicator.

The drawn checks are: hole too small to punch, hole too close to a drawn radius or to the
flange edge, side holes that need a cam, the number of draws, wrinkling, punch radius below
4 t, die radius below 5 t, earing and thinning against the FLC. The punch and die radius
findings carry one-click fixes (`drawR`).

## 9. Strip layout

> This section and the next describe the quick estimate that the process comparison starts from, in
> the app and in Python. The app then designs the progressive strip and its die in full and replaces
> these figures; Python does the same on request with `plan_tooling()`. How that works is on its
> [own page](strip-and-die.md).

`strip.py` (`strip.js`) nests the flat blank for a blanking die and for a progressive die.

For every rotation from 0° to 178° in 2° steps, the blank is cut into thin horizontal bands
(band height `max(0.05 mm, size / 260)`); in each band the material occupies a set of
x-intervals. The smallest pitch `p` at which a copy shifted by `p` keeps at least the bridge
width `b` from the original, in every band and in the neighbouring bands within `b`, is the
no-fit pitch. Then

```
strip width  W = blank height + 2 · edge allowance (+ carrier)
utilisation  u = blank area / (p · W)
```

| | Blanking die | Progressive die |
|---|---|---|
| Bridge between blanks | max(1.2 t, 1 mm) | max(1.5 t, 1.5 mm) |
| Edge allowance | max(1.2 t, 1 mm) | max(1.5 t, 1.5 mm) |
| Carrier | none | max(6 mm, 4 t + 4 mm) |
| Two rows | yes: second row turned 180°, 24 phases along the pitch, best offset across | no |

The two-row layout is used when it beats the best single row by more than 2 %. Layouts that
put tight bends (R < 2 Rmin + t) within 45° of the rolling direction lose 0.04 of utilisation
score per bend, so the optimiser prefers rotations that keep the bend lines across the grain.

## 10. Die stations, forces and press size

`station_plan` lays out a progressive die:

1. pilots and piercing (split over two stations when two holes are closer than 3 t + 2 mm);
2. notching and trimming the outline (a second trim station when the outline has more than
   eight sharp concave corners);
3. an idle station before forming;
4. one forming station per bend group (same direction, parallel bend lines), deepest flange
   first, with a pre-form station for bends over 95° and a flattening station for
   hems over 135°;
5. cam piercing for holes marked to be pierced after forming;
6. a restrike when a bend springs back more than 3° or R < 0.5 t;
7. cut-off and eject.

Drawn parts get pilots, a lanced carrier, the draw stages, a restrike, piercing (cam piercing
for wall holes) and the trim.

**Forces.**

```
shearing      F = (τ/Rm) · Rm · L_cut · t · 1.1          τ/Rm = 0.62 … 0.80 by material
wipe forming  F = 0.33 · Rm · L_bend · t² / W_die · 1.3   W_die = R + 4 t
air bending   F = 1.33 · Rm · L_bend · t² / V             (press brake, per bend)
```

Trim stations cut 60 % of the outline (40 % for the second step), cut-off cuts the carrier
tabs, the draw stations use the punch force plus the blank-holder force, and the restrike of a
drawn cup is `0.6 · π · d · t · Rm`. The total press force adds 15 % for strippers and
springs; the press is the next standard size (10 to 2000 t) with 25 % reserve. For the press
brake the V-die opening comes from the bend radius (section 12) and the tonnage is given per
bend and per metre.

The stroke rate of the progressive die is estimated as

```
spm = min(120, max(15, 9000 / (pitch + 50)))   × 0.8 when the die forms or draws
```

The planned strip replaces the pitch, the strip width, the stations, the forces and the price of the
die. There the press is the next size of which the load is at most 80 %, and the stripping force is
calculated from the cuts instead of adding 15 %.

## 11. Process routes and cost

`process_options` costs every route that could make the part. Every route has a feasibility
flag with reasons, tooling cost, material cost, cycle cost, set-up cost and lead time.

**Material.** With the net mass `m = area · t · ρ` and the utilisation `u` of the route,

```
gross mass   g = m / u
material     = g · price − (g − m) · price · scrap credit
```

The scrap credit is 12 % of the sheet price for steels, 35 % for stainless and aluminium,
60 % for copper alloys and 20 % for titanium. Laser and turret parts nest on sheets at
`min(0.88, blank utilisation + 0.06)`.

**Tooling scale.** Tooling grows with the part size `S = max(0.3, √(L · W) / 100)`, with
thickness `f_t = 1 + 0.12 · max(0, t − 2)` and with the material
(`f_m` = 1 steel and aluminium and copper, 1.3 stainless, 1.4 AHSS, 1.6 titanium).

| Route | Feasible when | Tooling | Time per part |
|---|---|---|---|
| Laser cut (+ press brake) | not drawn, t ≤ laser limit (25 mm steel, 20 stainless, 15 aluminium, 12 titanium, 8 copper), part ≤ 3000 × 1500 mm | 3000 for formed features, 2500 for short flanges | cut length / speed + piercings · (0.3 + 0.35 t) s + 4 s; brake 10 s a bend + 8 s + 0.004 s per mm of part diagonal; deburring |
| Turret punch (+ press brake) | not drawn, t ≤ 6 mm (4 stainless, 2 titanium), no hole below the punch limit, L ≤ 2500 mm | 400 a non-standard punch, 1800 formed features, 2500 short flanges | 0.6 s a hit + 6 s; brake; deburring |
| Compound blanking die (+ press brake) | not drawn, L ≤ 600 mm, t ≤ 8 mm | (4500 + 3500 S + 120 a hole) · f_t · f_m | 3.5 s on a small press; brake |
| Blanking die + form dies (line) | bent, not drawn, L ≤ 1200 mm, t ≤ 10 mm | (4000 + 3000 S + 100 a hole + groups · (3500 + 2500 S)) · f_t · f_m | 8 s a die |
| Progressive die | strip ≤ 500 mm, pitch ≤ 400 mm, t ≤ 6 mm; drawn only if d ≤ 80 mm and t ≤ 2.5 mm | (6000 + stations · (2200 + 3300 S)) · f_t · f_m | 60 / spm s |
| Transfer die | t ≤ 10 mm, L ≤ 2000 mm | (12000 + operations · (9000 + 9000 S)) · f_t · f_m | 60 / clamp(3000 / (L + 50), 8, 30) s |
| Fine blanking | flat parts, 1 ≤ t ≤ 15 mm, L ≤ 400 mm | 1.9 × the compound die | 60 / 35 s |
| Roll forming | all bends parallel, running the full length, longer than 250 mm | (2 · bends + 4) · 4500 + 8000 + 150 a hole | length at 15 m/min + 1.5 s |
| Single-stage draw dies | drawn parts | blank die + one die a draw + trim die | (draws + 2) · 10 s |
| Sheet hydroforming or spinning | drawn, d ≥ 30 mm | (3000 + 4000 S) · f_t | 90 s |

For the progressive die, the app uses the planned strip: its own pitch, width, stations and die price,
6000 + stations · (1400 + 800 · parts a stroke + 3300 S)
([strip-and-die.md, section 5](strip-and-die.md#5-the-price-of-a-layout)). The first price in the
table above assumes a typical number of stations.

Cycle cost is time × machine-hour rate; set-up cost is set-up hours × rate. Defaults (USD an
hour): laser 110, turret 85, press brake 75, stamping press 120, small press 75, transfer press
180, deburring 45, roll forming 150, fine blanking 160, hydroforming 95. In the app three rate
fields drive them all: turret = 0.77 × laser, small press = 0.62 × press and transfer =
1.5 × press (`app_rates` in Python).

**Unit cost against volume.** For an annual volume `V` and `Y` production years,

```
batch    = clamp(V / 12, 25, 20 000)          (monthly batches)
unit(V)  = material + cycle + setup / batch + tooling / (V · Y)
```

`recommend` ranks the feasible routes at the chosen volume, draws `unit(V)` from 50 to
1 000 000 parts a year on a log scale and lists the volumes where the cheapest route changes.
The cost figures are planning estimates for ranking routes and finding crossovers, not quotes.

**Cheaper options.** The app also re-runs the whole evaluation for a few what-if changes:
applying all suggested fixes, every other grade in the same material group, and the next
thinner standard sheet. It lists those that save more than 0.5 % a part without adding
critical or major findings (thinner sheet comes with a reminder to check stiffness with R&D).

## 12. Forming physics

All of this is in `materials.py` (`materials.js`); notebooks 03 to 05 plot every relation.

**Flow curve.** The true stress–strain curve is a Swift law with a strain-rate term:

```
σ(ε, ε̇) = K · (ε0 + ε)ⁿ · (ε̇ / 0.001 s⁻¹)ᵐ
K  = Rm · (e / n)ⁿ        so that necking (uniform strain = n) happens at the tensile strength
ε0 = (Rp / K)^(1/n)       so that the curve starts at the yield strength
```

The app draws it at 0.001 s⁻¹ (tensile test), about 1 s⁻¹ (press brake) and about 30 s⁻¹
(stamping press). Even with the small strain-rate sensitivity of steels (m ≈ 0.01) a press
stroke raises the flow stress by about 10 to 15 % over the tensile test; aluminium
(m ≈ 0.002) gains only about 2 %.

**Anisotropy.** From the Lankford coefficients at 0°, 45° and 90° to the rolling direction:

```
r̄  = (r0 + 2 r45 + r90) / 4        normal anisotropy: resistance to thinning, sets the LDR
Δr = (r0 + r90 − 2 r45) / 2         planar anisotropy: sets the earing
```

The yield locus is Hill's 1948 criterion in plane stress with normal anisotropy,

```
σ1² − (2 r̄ / (1 + r̄)) · σ1 σ2 + σ2² = σY²
```

which for r̄ > 1 is longer in the equibiaxial direction (equibiaxial yield
`σb / σY = √((1 + r̄) / 2)`) than the von Mises ellipse: the sheet resists thinning, which
is why high-r̄ steels draw deeper.

**Forming limit curve.** The plane-strain limit FLC0 (engineering major strain) is the
Keeler–Brazier (NADDRG) relation

```
FLC0 (%) = (23.3 + 14.13 · t) · n / 0.21        t capped at 3 mm, n capped at 0.27, FLC0 ≤ 60 %
```

for materials without an FLC0 of their own (the mild, galvanised and HSLA steels and 430
stainless). DP600, 304, the aluminium alloys, the copper alloys and titanium carry a typical
tabulated FLC0, raised by 7.5 % per mm of thickness above 1 mm (at most 15 %). The left side
of the curve follows constant thinning (`ε1 + ε2 = ln(1 + FLC0)` in true strain); the right
side rises with slope 0.6 in engineering strain up to a minor strain of 20 %, then 0.2. A
strain point is *safe*, *marginal* (within 10 % engineering major strain of the curve) or
*fail*.

**Bending.** The outer fibre of a bend with inside radius `R` is strained by

```
ε_outer = ln((R + t) / (R + t/2))
```

The minimum inside radius is the larger of the Datsko–Yang relation and the material's bend
table, and grows when the bend line runs parallel to the rolling direction:

```
Rmin / t = max(50 / RA − 1, table value)        RA = reduction of area in %
parallel to the grain: × 1.25 for steels, × 1.5 for other metals (+ 0.5 when it was 0)
```

Springback follows the elastic–plastic bending model in Kalpakjian and Schmid (after
Gardiner):

```
Ri / Rf = 4 x³ − 3 x + 1,      x = Ri · Y / (E' · t)  (x ≤ 0.5)
Y  = 2/√3 · (Rp + σ(ε_outer)) / 2     mean plane-strain flow stress over the bend
E' = E / (1 − ν²)                     plane-strain modulus
final angle = angle · (Ri + t/2) / (Rf + t/2)
```

The angle lost and the overbend that gives the wanted angle are reported for every bend and
plotted against the radius.

**Press brake tooling.** In air bending the inside radius follows the die, not the punch:
`R_air ≈ a · V` with `a` = 0.13 to 0.22 by material (0.16 for mild steel). The app picks the
smallest standard V-die at or above `R / a`, with `R / a` kept between 6 t and 12 t. The
bending force is

```
F = k · Rm · L · t² / W        k = 1.33 V-die, 0.7 U-die, 0.33 wipe die
```

**Cutting.** The shearing force is `τ · L · t` with `τ = (0.62 … 0.80) · Rm` by material. The
smallest round hole that can be punched keeps the punch's compressive stress below about
1800 MPa: `d_min = 4 · τ · t / 1800 MPa`. Laser cutting speeds are table values for a fibre
laser of about 4 kW (mm/s by thickness, separate tables for mild steel, stainless, aluminium,
copper alloys and titanium).

## 13. Material data

Fourteen sheet materials with typical handbook values. They are good enough to rank designs
and routes; replace them with mill-certificate data for real decisions (in Python, pass your
own record instead of a material id, or append to `MATERIALS`).

**Strength and anisotropy**

| Id | Material | E (GPa) | Rp0.2 (MPa) | Rm (MPa) | A | n | m | r0 / r45 / r90 | r̄ | Δr |
|---|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| `dc01` | DC01 cold-rolled mild steel | 210 | 210 | 330 | 0.33 | 0.18 | 0.012 | 1.4 / 1 / 1.6 | 1.25 | +0.50 |
| `dc04` | DC04 deep-drawing steel | 210 | 170 | 310 | 0.4 | 0.21 | 0.013 | 1.8 / 1.4 / 2.1 | 1.67 | +0.55 |
| `dc06` | DC06 IF extra-deep-drawing steel | 210 | 140 | 290 | 0.44 | 0.23 | 0.014 | 2 / 1.7 / 2.5 | 1.98 | +0.55 |
| `dx51` | DX51D+Z galvanised steel | 210 | 250 | 340 | 0.26 | 0.17 | 0.012 | 1 / 1 / 1.3 | 1.07 | +0.15 |
| `s355mc` | S355MC high-strength low-alloy steel | 210 | 380 | 480 | 0.22 | 0.14 | 0.01 | 0.9 / 1 / 1 | 0.97 | -0.05 |
| `dp600` | DP600 dual-phase steel | 210 | 380 | 620 | 0.2 | 0.16 | 0.009 | 0.8 / 0.9 / 1 | 0.90 | +0.00 |
| `ss304` | 1.4301 / 304 stainless (annealed) | 195 | 290 | 620 | 0.5 | 0.4 | 0.01 | 1 / 1.1 / 0.9 | 1.03 | -0.15 |
| `ss430` | 1.4016 / 430 ferritic stainless | 200 | 280 | 480 | 0.25 | 0.2 | 0.01 | 1.2 / 1 / 1.5 | 1.18 | +0.35 |
| `al5052` | EN AW-5052-H32 aluminium | 70 | 195 | 230 | 0.12 | 0.11 | 0.002 | 0.6 / 0.7 / 0.8 | 0.70 | +0.00 |
| `al5754` | EN AW-5754-O aluminium | 70 | 100 | 220 | 0.22 | 0.28 | 0.001 | 0.7 / 0.75 / 0.8 | 0.75 | +0.00 |
| `al6061t6` | EN AW-6061-T6 aluminium | 69 | 276 | 310 | 0.1 | 0.06 | 0.002 | 0.6 / 0.6 / 0.7 | 0.62 | +0.05 |
| `cu` | Cu-ETP copper, half hard (R240) | 117 | 200 | 260 | 0.15 | 0.2 | 0.005 | 0.9 / 0.9 / 0.9 | 0.90 | +0.00 |
| `brass` | CuZn37 brass, half hard (R350) | 110 | 250 | 370 | 0.25 | 0.35 | 0.006 | 0.9 / 0.95 / 1 | 0.95 | +0.00 |
| `ti2` | Titanium grade 2 | 105 | 345 | 445 | 0.25 | 0.15 | 0.015 | 3 / 3.5 / 4 | 3.50 | +0.00 |

**Forming, cutting and cost**

| Id | RA (%) | Rmin/t from the bend table | Datsko–Yang Rmin/t | FLC0 at 1 mm | Shear/Rm | Air-bend R/V | ρ (kg/m³) | USD/kg |
|---|--:|---|--:|--:|--:|--:|--:|--:|
| `dc01` | 65 | ≤ 3 mm: 0, ≤ 6 mm: 0.5, thicker: 1 | 0.00 | 32 % | 0.78 | 0.16 | 7850 | 0.95 |
| `dc04` | 70 | ≤ 3 mm: 0, ≤ 6 mm: 0.5, thicker: 1 | 0.00 | 37 % | 0.78 | 0.15 | 7850 | 1 |
| `dc06` | 72 | ≤ 3 mm: 0, ≤ 6 mm: 0.5, thicker: 1 | 0.00 | 41 % | 0.78 | 0.15 | 7850 | 1.08 |
| `dx51` | 60 | ≤ 3 mm: 0.5, ≤ 6 mm: 1, thicker: 1.5 | 0.00 | 30 % | 0.78 | 0.16 | 7850 | 1.1 |
| `s355mc` | 55 | ≤ 3 mm: 0.5, ≤ 6 mm: 1, thicker: 1.5 | 0.00 | 25 % | 0.78 | 0.18 | 7850 | 0.98 |
| `dp600` | 45 | ≤ 3 mm: 1, ≤ 6 mm: 1.5, thicker: 2 | 0.11 | 25 % | 0.75 | 0.2 | 7850 | 1.25 |
| `ss304` | 65 | ≤ 3 mm: 0.5, ≤ 6 mm: 1, thicker: 1.5 | 0.00 | 40 % | 0.8 | 0.21 | 7900 | 3.2 |
| `ss430` | 60 | ≤ 3 mm: 0.5, ≤ 6 mm: 1, thicker: 1.5 | 0.00 | 36 % | 0.8 | 0.18 | 7700 | 2.2 |
| `al5052` | 40 | ≤ 1.6 mm: 0.5, ≤ 3.2 mm: 1, ≤ 6.4 mm: 1.5, thicker: 2 | 0.25 | 20 % | 0.62 | 0.14 | 2680 | 4 |
| `al5754` | 55 | ≤ 3 mm: 0.5, ≤ 6 mm: 1, thicker: 1.5 | 0.00 | 25 % | 0.62 | 0.13 | 2670 | 4.2 |
| `al6061t6` | 35 | ≤ 1 mm: 1, ≤ 1.6 mm: 1.5, ≤ 3.2 mm: 2.5, ≤ 6.4 mm: 3.5, thicker: 4.5 | 0.43 | 12 % | 0.65 | 0.16 | 2700 | 4.5 |
| `cu` | 60 | ≤ 3 mm: 0.5, ≤ 6 mm: 1, thicker: 1.5 | 0.00 | 25 % | 0.7 | 0.14 | 8940 | 10.5 |
| `brass` | 55 | ≤ 3 mm: 0.5, ≤ 6 mm: 1, thicker: 1.5 | 0.00 | 30 % | 0.7 | 0.15 | 8440 | 8 |
| `ti2` | 45 | ≤ 1.6 mm: 2, ≤ 3.2 mm: 2.5, thicker: 3 | 0.11 | 22 % | 0.7 | 0.22 | 4510 | 32 |

`A` is the elongation at fracture, `n` the strain-hardening exponent, `m` the strain-rate
sensitivity, `RA` the reduction of area in a tensile test, shear/Rm the shear-strength ratio
used for cutting forces, and R/V the air-bent radius as a fraction of the V-die opening.
FLC0 is at 1 mm; it rises with thickness as described in section 12.

## 14. Validation

| Check | Result |
|---|---|
| Python port against the web app (`python/tests`, 13 tests) | Recognition, findings, fixes, scores, strip layouts and route costs agree with the app's own output on all six sample parts, through every pass of *Apply all fixes* (relative difference below 1e-6, formed-area share within 0.002); the material physics agrees to 1e-12 |
| Meshing against OpenCascade (occt-import-js) | Face areas within 0.18 % on every face of the samples, 0.022 % over the whole part |
| Unfolding against a hand calculation (notebook 02) | U-channel flat width 46.711 mm by DIN 6935 by hand and from the unfolder |
| Flow-curve calibration (notebook 04) | The Swift curve's engineering stress peaks within 1 % of Rm for most grades (4 % at most, brass) at a true strain just below n |
| Fix loop in the browser engine (`tests/js/fix_loop.mjs`) | Every sample ends at a score of 90 or more |
| Strip and die of every layout of the samples (`tests/js/tooling.mjs`, 28 dies) | Closed solids, no openings that touch, no failed check, a reason for every choice, STEP files that can be read back |
| Strip and die from Python (`python/tests/test_tooling.py`, 7 tests) | The same strips and dies as in the app; solids checked in OpenCascade when CadQuery is installed |
| 45 die sets and strips in OpenCascade (20 parts, 7 metals) | Every solid valid, no two of more than 7 000 placed parts overlap ([details](strip-and-die.md#11-how-it-was-tested)) |

Results on the sample parts (DC01, DC04 for the cup, 20 000 parts a year):

| Sample | t (mm) | Bends | Score as designed | After *Apply all fixes* | Cheapest route at 20 000 a year | Price a part, quick estimate | With the planned strip |
|---|--:|--:|--:|--:|---|--:|--:|
| Flat plate | 1.5 | 0 | 90 | 100 | Compound blanking die | 0.20 USD | not used |
| L-bracket | 2.0 | 1 | 97 | 100 | Progressive die | 0.48 USD | 0.53 USD |
| U-channel | 2.0 | 2 | 80 | 100 | Progressive die | 0.53 USD | 0.55 USD |
| Z-bracket | 1.5 | 2 | 100 | 100 | Progressive die | 0.43 USD | 0.46 USD |
| Tray | 1.2 | 4 | 55 | 100 | Progressive die | 1.00 USD | 0.97 USD |
| Drawn cup (DC04) | 1.0 | drawn | 91 | 94 | Progressive die | 0.78 USD | 0.76 USD |

## 15. Limits

The checker is an early-stage estimate built from public design guidelines and textbook
forming models, meant to start the conversation between design and tooling with the facts on
the table. Confirm with your toolmaker before you commit.

* **Geometry.** One solid body of constant thickness is analysed at a time. Bends must be
  cylindrical. Formed features (embossings, beads, louvers) are recognised as formed area and
  costed, but not checked rule by rule. Drawn parts must be round (cups and flanged cups);
  rectangular drawn boxes and stepped draws are not modelled.
* **Files.** STEP AP203, AP214 and AP242 only (no IGES or native CAD formats). B-spline faces
  are meshed through a closest-point inversion, which is slower and less exact than for
  analytic surfaces.
* **Physics.** The FLC, thinning and springback are textbook relations, not a finite element
  simulation; they flag risk, they do not replace a forming simulation for critical parts.
  Material values are typical, not certified.
* **Cost.** Rates, tooling and times are planning figures in USD for ranking routes and
  finding crossover volumes. They are not quotes. Set your own rates.
* **Strip and die.** A first design for discussion with the toolmaker, not a released drawing. The
  strip is not simulated, and side cams, sensors and slug chutes are not designed
  ([what is left to the toolmaker](strip-and-die.md#13-what-is-left-to-the-toolmaker)).
* **Not covered.** Tolerances and GD&T, welding and assembly, coatings, part stiffness and
  strength, and tool life.
