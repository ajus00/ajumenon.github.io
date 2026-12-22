# Design rules

Every design rule the checker applies, with its limit, its severity, the one-click fix it offers
and its source. `t` is the sheet thickness and `R` the inside bend radius; all distances are taken
in the flat pattern. The rules live in `rules.py` / `rules.js` (bent and flat parts) and
`drawn.py` / `drawn.js` (drawn cups); the measurements behind them are described in
[method.md, section 7](method.md#7-measurements-and-design-rules). The rules for the strip and the
die are in [strip-and-die.md](strip-and-die.md#12-every-rule-and-its-source).

**Severities and score.** *Critical* means the part cannot be made as designed, *major* that it
needs a change or special tooling, *minor* that it costs more or is less robust than it could
be, *info* that tooling should know. The score is
`100 − 25 · critical − 10 · major − 3 · minor` (at least 0). Identical findings, such as four
identical holes too close to an edge, are merged into one finding whose fix applies to all of
them.

## Sheet and material

| Code | Finding | Limit and severity | Fix offered | Source |
|---|---|---|---|---|
| `not-sheet` | Not a sheet metal part | constant-thickness skin < 60 % of the surface, or t > 25 mm, or t ≥ 0.35 × the second-largest part size: critical | – | Recognition (method, section 4) |
| `thick-std` | Non-standard thickness | more than 0.02 mm from the nearest stock gauge (0.5 … 20 mm): minor | use the nearest standard gauge | Stockist gauge range; EN 10131 tolerances |
| `formed` | Formed (non-developable) features | more than 2 % of the surface stretched or drawn: info | – | Forming limits (Keeler–Brazier) |

## Bends

| Code | Finding | Limit and severity | Fix offered | Source |
|---|---|---|---|---|
| `bend-crack` | Radius below the minimum for the material | R < Rmin = t · max(50/RA − 1, bend table), × 1.25 (steel) or × 1.5 (others) when the bend runs along the grain: major | set R to the next standard radius ≥ Rmin | Datsko–Yang; supplier bend tables; Kalpakjian (grain) |
| `bend-sharp` | Sharp radius | R < 0.5 t and angle < 150°: minor (needs bottoming or coining, 3–5 × the air-bend force) | set R to a standard radius ≥ max(t, smallest air-bend radius) | Press brake practice |
| `bend-large` | Large radius | R > 10 t and R > 6 mm: minor (bump bending, strong springback) | – | Kalpakjian (springback) |
| `springback` | Large springback | angle lost > 4°: minor (overbend or restrike) | – | Kalpakjian / Gardiner springback model |
| `hem` | Hem or closed bend | angle > 135°: info (two operations or a hemming station) | – | Press brake hemming practice |
| `grain` | Bend along the rolling direction | bend line within 45° of the rolling direction of the best nest and Rmin ≤ R < 1.5 Rmin: minor | – | Kalpakjian; bend tables |
| `radii-mixed` | Several bend radii | more than one radius: minor (one punch and die set-up each) | use the most common radius for all bends (offered when it is ≥ Rmin) | Protolabs (one radius for all bends) |
| `u-narrow` | Deep U | two parallel bends in the same direction from one face, with a flange taller than the channel is wide: minor (gooseneck punch or die-formed U) | – | Press brake tooling clearance |

## Flanges

| Code | Finding | Limit and severity | Fix offered | Source |
|---|---|---|---|---|
| `flange-short` | Flange too short | flange measured to the outside of the bend < max(4 t, 0.7 V), V the V-die opening that suits R: major | lengthen the flange (end flanges); otherwise advice to wipe-form it in a die | Protolabs (4 t); Benson, The Fabricator (70 % of V) |

## Holes and cut-outs

| Code | Finding | Limit and severity | Fix offered | Source |
|---|---|---|---|---|
| `hole-small` | Too small to punch | hole (or slot width) < d_min = 4 τ t / 1800 MPa: major | enlarge to a standard punch ≥ max(t, d_min) (round holes) | Punch stress 4τt/d; Protolabs; The Fabricator |
| `hole-lt-t` | Smaller than the thickness | d < t: minor (punch wear; laser is fine) | enlarge to a standard punch ≥ t | Protolabs; The Fabricator (hole ≥ t) |
| `hole-std` | Not a common punch size | round hole more than 0.05 mm from every stocked punch size: info | use the nearest standard punch | Turret and die punch catalogues |
| `hole-edge` | Close to the edge | hole to part edge < 2 t: minor; < 1 t: major (edge bulges, punch can break) | move the hole inwards to 2 t | Common DFM practice; Protolabs hole-to-edge spacing |
| `hole-hole` | Holes close together | web between holes < 2 t: minor; < 1 t: major | move the second hole to 2 t | Common DFM practice |
| `hole-bend` | Close to a bend | hole edge to the start of the bend radius < 2 t (round holes) or 2.5 t + R (slots and cut-outs): minor; < 1.5 t: major (the hole stretches into an oval) | move it clear of the bend, or pierce it after forming (then info) | The Fabricator (2 t); common DFM guidance (2.5 t + R) |
| `hole-crosses-bend` | Crosses a bend | the hole reaches into the bend zone: critical | move it clear of the bend, or pierce it after forming (then info) | The Fabricator |

## Bend reliefs, webs and gaps

| Code | Finding | Limit and severity | Fix offered | Source |
|---|---|---|---|---|
| `relief-missing` | No bend relief | the bend stops inside a wider flange: major (tears or bulges at the bend end) | cut a relief max(t, 0.5 mm) wide reaching 0.5 t + 0.25 mm past the bend zone | The Fabricator (relief ≥ t + R); CAD default width t |
| `relief-small` | Relief too small | relief narrower than 0.5 t, or reaching less than 0.1 mm past the bend line: minor | – | The Fabricator |
| `web-narrow` | Narrow web | narrowest strip of the outline < 1.5 t: minor; < 1 t: major (twists when punched, overheats when laser cut) | – | Protolabs (tabs, notches); punching and laser practice |
| `gap-narrow` | Narrow slot or notch | opening < 1 t: minor; < 0.5 t: major (fragile punches) | – | Protolabs (notches ≥ t) |
| `flat-overlap` | Flat pattern overlaps itself | two flanges occupy the same material in the flat: critical | – | Unfolding check |

## Deep-drawn cups

| Code | Finding | Limit and severity | Fix offered | Source |
|---|---|---|---|---|
| `draw-stages` | Draws needed | 2 draws: minor; 3 or more: major (each adds a station and about 10 % to the die cost) | – | Hosford and Caddell (LDR from r̄) |
| `draw-wrinkle` | Thin blank for drawing | relative thickness 100 t / D0 < 1.5: minor; < 0.5: major | plan a blank holder (pressure and force by Siebel) | Siebel; deep-drawing practice |
| `draw-radius` | Tight punch radius | punch radius < 4 t: minor; < 2 t: major (the cup tears at the bottom corner) | set the punch radius to 4 t (rounded up to 0.5 mm) | Deep-drawing design rules (punch radius 4–10 t) |
| `draw-radius-die` | Tight die radius | die radius < 5 t: minor; < 3 t: major | set the die radius to 5 t (rounded up to 0.5 mm) | Deep-drawing design rules (die radius 5–10 t) |
| `draw-thin` | Thinning at the punch radius | plane-strain point on the forming limit curve: marginal (within 10 %) major, beyond it critical | – | Keeler–Brazier FLC0 |
| `earing` | Earing expected | \|Δr\| ≥ 0.1: info (ear height and trim allowance) | – | Planar anisotropy Δr |
| `hole-small` | Hole too small | d < d_min: major; d < t: minor | – | Punch stress; Protolabs |
| `hole-bend` | Hole near a drawn radius | < 2 t from the punch or die radius: minor; < 1 t: major | – | The Fabricator (2 t) |
| `hole-edge` | Hole near the flange edge | < 2 t: minor; < 1 t: major | – | Common DFM practice |
| `hole-wall` | Hole in the wall | any hole in the drawn wall: minor (cam-pierce station) | – | Stamping die practice |

## Geometry warnings

| Code | Finding | Severity |
|---|---|---|
| `unfold-partial` | Some faces could not be reached when unfolding; the flat pattern may be incomplete | major |
| `flat-multi` | The flat pattern splits into several pieces (an assembly, or closed or welded corners) | major |
| `var-thickness` | Some areas have another wall thickness (coining, machining or a countersink) | info |

## Changing a rule

The limits are plain numbers in `run_checks` (`rules.py`, `rules.js`) and `draw_checks`
(`drawn.py`, `drawn.js`). Change both files to keep the web app and the Python package in step,
then run `tests/js/export_reference.mjs` and `pytest` in `python/` so that the parity tests
check the new rule (see the README). The rules for the strip and the die exist once, in
`app/js/tooling.js` and `app/js/dieset.js`; run `tests/js/tooling.mjs` after changing one.
