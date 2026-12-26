# Working principles and method

This page explains how the checker gets from a STEP file to an answer, a price, a strip and a die, with every formula and
every limit it uses. Two pages go deeper: [the rule book](design-rules.md) lists every rule that is checked on a part, and
[how the strip and the die are designed](strip-and-die.md) covers the tool.

There is one engine, in `app/js`. The web page, the Windows app, the command line and the Python package all run it, so they
give the same answer. The Python package also has readable modules that rebuild the reading, the unfolding and the material
physics step by step; tests compare them with the engine.

* [1. From the file to the answer](#1-from-the-file-to-the-answer)
* [2. Reading STEP](#2-reading-step)
* [3. Meshing](#3-meshing)
* [4. Recognising sheet metal](#4-recognising-sheet-metal)
* [5. The flat pattern, and its proof](#5-the-flat-pattern-and-its-proof)
* [6. Measuring, and changing the part](#6-measuring-and-changing-the-part)
* [7. The answer](#7-the-answer)
* [8. Bending: radius, springback, force](#8-bending-radius-springback-force)
* [9. Round drawn cups](#9-round-drawn-cups)
* [10. Material flow and forming limits](#10-material-flow-and-forming-limits)
* [11. Ways of making and their price](#11-ways-of-making-and-their-price)
* [12. For the meeting](#12-for-the-meeting)
* [13. Grades](#13-grades)
* [14. How it was tested](#14-how-it-was-tested)
* [15. What it leaves out](#15-what-it-leaves-out)

## 1. From the file to the answer

```
STEP text ─► entities ─► exact faces, edges and curves                      step.js
          ─► every face meshed from its own surface equation                tess.js
          ─► thickness, the two sides of the sheet, bends, formed shapes    sheet.js, features.js
          ─► flat pattern ─► folded back and compared with the model        sheet.js, analyse.js, brep.js
          ─► design model + the changes you accept                          rules.js
          ─► measurements ─► rules for the chosen way of making             rules.js, checks.js, drawn.js
          ─► ways of making, price against volume, best way                 process.js, cost.js
          ─► the answer, what it depends on, what nobody has checked        answer.js
          ─► every way of carrying the part on a strip, priced and proved   layout.js, stations.js, proof.js
          ─► die set as exact solids, and the press                         dieset.js, press.js
          ─► what would make it cheaper, each idea calculated in full       ideas.js
          ─► numbers on the part, small drawings, names, plain words        pins.js, sketch.js, names.js, wordpics.js, glossary.js
          ─► report, page to sign, flat pattern, strip, die, parts list     export.js, stepout.js
```

Reading runs once for a file, in about 0.2 s. Everything after it runs again for every change, every grade and every volume.
There is no random start and no learned model: the same part always gives the same answer.

**Rules and way of making depend on each other.** A flange of 7 mm is too short for a press brake and fine in a die. So the app
first prices every way of making the part, checks the part for the cheapest one, adds what the rules ask for (a restrike, a hole
pierced after bending) to the price, and repeats this until the way no longer changes.

## 2. Reading STEP

A STEP file (ISO 10303-21) is a list of numbered entities such as `#12 = CARTESIAN_POINT('', (0., 0., 1.2));`. The reader
splits the data section into these entities and follows the references when they are used. AP203, AP214 and AP242 share the
same description of geometry and all work.

* **Units** come from the file (`SI_UNIT`, `CONVERSION_BASED_UNIT`); everything is converted to millimetres. A sheet thinner
  than 0.15 mm that would be 0.3 to 25 mm thick in inches gets a question before anything is priced.
* **Bodies.** Every solid becomes a body. The largest is checked first, and you can choose another. A file with surfaces only,
  or a faceted (tessellated) one, is refused with the reason and the export setting that solves it.
* **Surfaces.** Plane, cylinder, cone, sphere, torus and B-spline (rational or not).
* **Curves.** Line, circle, ellipse, B-spline, and the seam, surface and trimmed curves around them. Circles are sampled about
  every 6° for display, and the exact arcs are fitted back for every distance and for the DXF and STEP files.

## 3. Meshing

Every face is meshed from its own surface equation; no CAD kernel is needed. The loops of a face are mapped into the
parameter plane of its surface, split into cells, triangulated (earcut) and mapped back with the exact equation and its normal.
From the mesh every face gets its area and up to 60 sample points with normals. Against the mesher of OpenCascade the areas
agree within 0.2 % for every face of the sample parts.

## 4. Recognising sheet metal

**Thickness.** Pairs of faces that look at each other at a constant distance are collected: parallel planes that overlap,
cylinders, spheres and tori on one centre. The distance with the largest paired area is the thickness `t`. The part is sheet
metal when

```
paired area / whole surface ≥ 0.6     and     t ≤ 25 mm     and     t < 0.35 × second longest side
```

Large areas at a second distance mean two thicknesses, or a milled or coined pocket. Both stop the answer, because a sheet has
one thickness.

**Two sides.** Neighbouring faces that meet at less than 15° belong together. The pairs then tell the two sides of the sheet
apart; what is left are the cut edges.

**Bends.** Cylinder pieces on one axis that join the same two flat faces are one bend, even when a hole or a relief splits
them. Two tabs on one line are two bends. A cylinder whose side runs on into a torus or a sphere belongs to a drawn shape. The
inside radius, the angle, the length and the direction are read from the faces. When inside and outside radius do not differ by
`t`, the app says so and offers to read the bend with the right radius.

**Formed shapes.** What stands out of a flat face is an island. Its walls, its free edges and its height say what it is:

| Shape | How it is recognised |
|---|---|
| Collar | a round wall around an opening, with one free ring at its end |
| Emboss | a raised or sunk face, parallel to the sheet, closed all round, with rounded or sharp edges |
| Louvre, bridge | a curved shell with one free slit, or with two |
| Lanced tab | a bend and a tab inside a slit that is open on three sides; wide ends of the slit are bend reliefs |
| Countersink, counterbore | a cone or a step in the wall of an opening |
| Hem | a bend of more than 165° |
| Offset | two opposite bends with less than 6 t between them |

Every opening is read from its walls, so a drilled hole, a slot, a window and sharp corners are told apart. A shape that fits
none of these is shown as unknown, and the answer is then *Ask tooling*, never *Yes*.

**Corners and tubes.** Two walls that are both bent up and touch are a closed corner: no blank can be cut for it, so the app asks for a
gap. Walls that run all the way round, and a sheet that is one round curve, are tubes; for a round one the app gives the
size of the flat piece it is rolled from.

## 5. The flat pattern, and its proof

The bend allowance is the length of the bend zone in the flat:

```
BA = θ · (R + K·t)                       θ in radians
K  = (0.65 + 0.5·log10(R / t)) / 2       DIN 6935, between 0.1 and 0.5
BA = 2·(R + t) − 0.43·t                  for a flat hem, R ≤ 0.5 t, which is pressed together
```

You can enter your own K-factor. The unfolding starts from the largest flat face and walks from face to face. Every flat face gets a
rigid movement into the flat; every bend turns by its angle and adds its allowance.

**Proof.** The app then folds its own flat pattern back into a solid and compares it with your model. The largest gap in
millimetres and the difference in volume are shown under *Your part*. The same solid is what you see when the slider folds the
part, and what stands on the strip.

## 6. Measuring, and changing the part

The flat pattern, the bends, the openings and the formed shapes make up a design model. It is measured, not the drawing:

| What | How it is measured |
|---|---|
| Opening to edge, to another opening, to a bend | the shortest distance between the true arcs and lines, in the flat pattern |
| Length of a flange | 15 rays from the bend across the flange, given as an outside dimension of the bent part |
| Webs and slots | rays from every edge into the metal and out of it |
| Reliefs | what lies beside both ends of every bend: metal, a relief, or the edge of the part |
| Overlaps | the exact area that two faces share in the flat |
| Channels and offsets | pairs of parallel bends on one face |
| Formed shapes | distance of their foot to edges, openings, bends and each other |

**Changes.** Every suggestion is a small change to this model: a radius, a longer flange, a moved or larger hole, a relief, a
corner radius, a countersink depth, a grade, a thickness, or a hole made after bending. When you accept one, everything is
calculated again. Suggested moves are tried against all rules first, so a hole that moves away from a bend does not end up beside an
edge. An opening that you lock is never moved or resized. Every change is given as the dimension you would type in CAD: what it is
now and what it needs. Your STEP file is not changed.

## 7. The answer

| Answer | When |
|---|---|
| Yes, it can be made | Every rule for this way of making is kept |
| Yes, if you change … | A rule is broken, and a change would solve it |
| Ask tooling first | The app sees something it cannot judge |
| No, not as it is drawn | Something stops the part, for example a corner without a radius |

A price, a strip and a die are only given when the part is understood. Beside the answer stand the questions that are still open, and
a list of what nobody has checked: strength in use, tolerances, burr side and marks, flatness, threads. That list is there after a *Yes* too.

**How sure.** *Fairly sure* needs a confirmed grade and your own presses. *Estimate* is the usual case. *Rough* means that something is
only settled in the try-out: formed shapes, hems, a very thin drawn blank, or a high-strength grade.

## 8. Bending: radius, springback, force

**Smallest inside radius.** The larger of the value from mill data for the grade and thickness and the relation of Datsko and Yang:

```
R_min / t = max(table, 50 / RA − 1)                RA: reduction of area in the tensile test, %
```

Along the rolling direction it is multiplied by 1.25 (mild and micro-alloyed steel), 1.5 (all other grades) or 2 (spring strip and
bronze), and is at least 0.5 t. A bend within 40° of the rolling direction counts as running along it, so a blank at 45° keeps two crossing
bends clear of it. A press brake route chooses the direction of its blank freely; in a die the strip decides it, and the app turns the part on
the strip accordingly.

The stretch on the outside of a bend is `ε = ln((R + t) / (R + t/2))`.

**Springback.** The textbook formula for a free bend, `Ri/Rf = 4x³ − 3x + 1` with `x = R·Y / (E·t)`, holds for a sheet that stays
round. A press shop measures far more. So every grade carries a band from published V-bend tests and mill tables, for a 90° bend
with `R = t`, scaled with the radius and the angle:

```
springback = band · (0.4 + 0.6·R/t) · angle / 90°
```

The sources are listed in [references.md](references.md#springback). Grades without published values get a band from their strength:
`S = (Rp + Rm) / 540 · 210 / E`, from 1.0·S to 2.6·S; this is the app's own fit. When you enter angles measured on your own test
strips, they replace the band for that grade.

When the middle of the band is above 2°, or the grade is a dual-phase steel, the app adds a restrike station and its price. It then expects about
±0.5° (±1° in advanced high-strength steel and titanium). Overbending alone leaves half the width of the band, at least ±1°. Up to ±2° the app says so: if the drawing
allows that much, the bend needs no second hit. The textbook value is shown beside the band, so the difference can be seen.

**Press brake.** In air bending the inside radius follows the die: `R ≈ a·V`, with `a` from 0.13 to 0.24 by grade. The app takes the
smallest standard V-die of at least `R / a`, between 6 t and 12 t. The force is

```
F = k · Rm · L · t² / W        k = 1.33 for a V-die, 0.33 for a wiping die, W = V or R + 4t
```

**Cutting.** `F = τ·L·t`, with `τ / Rm` from the table of grades. The smallest hole that can be punched keeps the punch below
1,800 MPa: `d_min = 4·τ·t / 1800`. In thin or soft sheet the tip buckles before that. The shortest tip that can be guided is `l = t + 4.5 mm` long, and it has to
be 1.5 times safe: `d_min = ∛(48·l²·τ·t / π²·E)`. The larger of the two counts, so every hole that this rule accepts gets a punch that holds.

## 9. Round drawn cups

A round wall with a bottom, with or without a flange, is checked as a drawn cup. Boxes, pans and free shapes are not: they need a forming simulation,
and the app says so.

**Blank.** Drawing moves metal and does not make any, so the blank has the area of the middle of the sheet:

```
D0 = √(4·A / π)     + a trim of max(2t, 0.025·D0) on every side, or the height of the ears + 0.5 mm
ears = 0.25 · |Δr| · draw-in
```

**Number of draws.** The limiting draw ratio follows from the r-values (Hosford and Caddell). A press shop reaches less, and a thin blank
less again, because friction under the blank holder takes a larger share of the force:

```
LDR         = exp(0.74 · √((1 + r̄) / 2))
first draw  β ≤ 0.85·LDR − 0.0011·(d/t − 100)
redraws     β ≤ min(1 + 0.27·(LDR − 1), 1.3 in mild steel or 1.25 in other metals), and 0.05 less for every further one
```

The plan adds draws until the diameter of the cup is reached. When one draw is not enough, the first stays 6 % below its limit. The app also says how much
lower the cup has to be to save a draw: every millimetre of wall takes `4·d` from the square of the blank diameter.

**Forces.** Punch: `F = π·d·t·Rm·(β − 0.7)`. Blank holder: Siebel's pressure `p = 0.0025·Rm·((β − 1)³ + 0.005·d/t)` on the ring outside the
die radius. Some books print the power 2 instead of 3, which gives up to a third more; the springs are set in the try-out.

**Thinning.** The bottom corner is stretched most. The app estimates 6 % for a light draw up to about 20 % at the limit, more for a tight radius,
and compares this point with the forming limit curve. When a larger bottom radius keeps it 10 % away from the limit, that radius is named. When not, the app
looks for a grade of the same family that does, and says how many draws it would take with a smaller first draw. Within 5 % of the limit it asks tooling.

**Thin blanks.** Below 0.5 % of its diameter a blank folds into wrinkles so easily that the holder force has to be controlled. That depends on the press, so it
is a question for tooling and not a change of the part.

## 10. Material flow and forming limits

**Flow curve.** Stress against true strain follows Swift's law with a term for the speed:

```
σ = K · (ε0 + ε)ⁿ · (rate / 0.001)ᵐ        K = Rm·(e/n)ⁿ,  ε0 = (Rp/K)^(1/n)
```

`K` is set so that the sheet necks at its tensile strength, and `ε0` so that the curve starts at the yield strength. The page draws it for a tensile
test (0.001 per second), a press brake (about 1) and a stamping press (about 30). A press stroke raises the stress in steel by 10 to 15 %, in
aluminium by about 2 %.

**Rolling direction.** The r-values at 0°, 45° and 90° say how the sheet resists thinning:

```
r̄ = (r0 + 2·r45 + r90) / 4          high: draws deep
Δr = (r0 + r90 − 2·r45) / 2          far from zero: a wavy rim (ears)
σ1² − 2r̄/(1 + r̄)·σ1·σ2 + σ2² = σY²  yield locus of Hill (1948) in plane stress
```

**Forming limit curve.** For steels its lowest point is the relation of Keeler and Brazier,

```
FLC0 = (23.3 + 14.13·t) · n / 0.21 %        t up to 3 mm, n up to 0.27, at most 60 %
```

Other metals carry a typical value from tables, raised by 7.5 % for every mm above 1 mm, at most 15 %. To the left the curve follows constant
thinning, to the right it rises with slope 0.6. Within 10 % of it a point counts as too close.

## 11. Ways of making and their price

| Way | Offered when | Machine time |
|---|---|---|
| Laser cutting, and a press brake for bends | sheet up to 25 mm in steel, 20 stainless, 15 aluminium, 12 titanium, 8 copper; blank up to 3,000 mm | cut length / speed, (0.3 + 0.35 t) s a start, 4 s handling, deburring |
| Punching machine, and a press brake | up to 6 mm (4 in stainless, 3 in titanium and high-strength steel), blank up to 2,500 mm, no hole that breaks its punch | 0.6 s a hit, 6 s handling, deburring |
| Blanking die, and a press brake | up to 10 mm, blank up to 800 mm | 3.5 s |
| A separate die for every step | bent parts up to 10 mm, blank up to 800 mm | 8 s a die, moved by hand |
| Progressive die | strip up to 500 mm wide, pitch up to 400 mm, and a strip that passes its proof | one stroke, or half a stroke for two parts |
| Transfer die | up to 10 mm, blank 60 to 800 mm long | one stroke, 8 to 30 a minute |
| Fine blanking | flat parts of 1 to 15 mm, up to 400 mm | 35 strokes a minute |
| Roll forming | all bends parallel over the whole length, longer than 250 mm, up to 6 mm | 15 m a minute |
| Separate draw dies | round cups, blank up to 800 mm | 10 s a stroke on a hydraulic press |
| Hydroforming or spinning | round cups from 30 mm | 90 s |

On a press brake a stroke takes 10 s. Bends on one line that one stroke makes together count once, an offset once, a hem twice.
Hemming tools carry about 1,000 kN a metre. To close a hem over a gap takes `0.36 · Rm · t` a metre and to press it flat
`0.95 · Rm · t`, after the table of a tool maker, so a flat hem in steel thicker than about 3 mm is left to a die.

**The price of one part**

```
metal    = gross weight · price − (gross − net) · price · share that comes back for scrap
machine  = Σ seconds · cost of an hour / 3600
set-up   = hours · cost of an hour / batch            batch: one month of demand, 25 to 20,000 parts
tools    = price of the tools / (parts a year · years)
```

A blank for the laser uses the sheet a little better than a blanking strip, at most 88 %. For the progressive die the first price is an
estimate; it is replaced as soon as the strip and the die are designed.

**The price of a die** is built from what it consists of. All values are starting values of this app, set with the help of a review by an AI model in
the role of a toolmaker. No public price list for dies was found, and quotes of different shops differ by more than 50 %.

<!-- prices -->
| Line | Starting value |
|---|---|
| Design | $1,800 + $700 a station |
| Steel, plates and bought parts | $1,500 + $9 a kg of the die |
| Cutting punches and their openings | $450 a punch + $3 a mm of cut |
| Bending tools | $1,200 a bend + $12 a mm of bend; half of it for a restrike |
| Drawing tools | $3,000 a draw + $35 a mm of diameter |
| Forming tools | collar $2,400, emboss $1,900, louvre $2,200, bridge $2,200, lanced tab $2,100, countersink $1,300 |
| Side cam | $5,000 each |
| Assembly | $900 a station |
| Sensors for feed and part-out | $1,200 |
| Try-out | 12 % of the lines above; × 1.25 for stainless, aluminium and titanium, × 1.7 for advanced high-strength steel, and + 0.5 for a drawn part |
| Checking gauge and first samples | $2,000 + $800 |
| Spare punches | 5 % of the punches |

Punches, bending, drawing and forming tools are multiplied with 1 + 0.12 for every mm of sheet above 2 mm, and with a factor for the metal: advanced high-strength steel 1.25, stainless 1.15, titanium 1.4, all others 1.

Share of the metal price that comes back for scrap: steel 12 %, advanced high-strength steel 12 %, stainless 35 %, aluminium 35 %, copper 60 %, titanium 20 %.
<!-- end prices -->

**Cost of an hour**

<!-- rates -->
| Machine and operator | $ an hour |
|---|--:|
| Laser cutting machine | 110 |
| Punching machine | 85 |
| Press brake | 75 |
| Small press, fed by hand | 75 |
| Deburring | 45 |
| Roll forming line | 150 |
| Fine blanking press | 160 |
<!-- end rates -->

A stamping press costs `$60 + $0.47 for every tonne above 35`, a quarter more when it is a fast one.

**Which way wins.** The cheapest. When a second way costs at most 8 % more and needs much less money for tools, it wins instead, because the prices are
estimates and the tool is paid first. The page shows the price of every way from 50 to 1,000,000 parts a year and where another one takes over.

**Range.** Prices are shown as a range: −12 to +18 % for a part and −18 to +25 % for a tool, wider for formed shapes, high-strength grades, a grade that
is not confirmed and a die that is estimated instead of drawn. The page says which of these count.

**Time to the first parts.** 6 weeks for design, steel and bought parts, 0.75 weeks a station, 1.5 a side cam, 1.5 a draw, 1 for stainless or titanium
and 4 for advanced high-strength steel; up to 35 % less for a small die. The longer figure adds 20 % for corrections after the first parts.

**CO₂.** The metal of one part, scrap included, × 2.5 kg of CO₂e a kg of steel, 3.7 of stainless and 10.5 of aluminium. These are averages from
[worldsteel, worldstainless and European Aluminium](references.md#co2). Scrap that is melted again is not credited. Copper alloys and titanium have no
value.

**What would make it cheaper.** Seven kinds of ideas, each calculated on top of the changes that are necessary anyway. The app lists those that save
at least 2 % and bring no new finding:

* a cheaper grade that is at least as strong and resists rust as well;
* for a cup, a softer deep-drawing grade that needs fewer draws, with a note that the cup gets softer too;
* a stronger grade in thinner sheet that is as strong in bending: yield strength × thickness² does not fall. Stiffness goes with thickness³, so the text
  says how many times as far the part bends under the same load. Above 2.5 times it is not offered;
* a change that the app only advises;
* a wider tolerance of the angles, when ±1° to ±2° without a restrike would do. It saves that station and its tools;
* flanges that stop short of a closed corner. There, the flange that is bent first stands in the way of the tool for the next one, and no strip can make
  both. The app shortens the later flanges by 2, 3, 4 mm and so on, up to 15 mm, until every tool has room, designs that strip and its die, and compares
  the prices;
* twice the volume.

**The press** for the die is the cheapest one that takes it. Seven tests decide: force (at most 80 %), table, height of the closed die, time to feed the
strip (180° of the turn is comfortable, 150° the least), force at the height where a draw needs it, work in one stroke, and strip lift and sheet
thickness for a fast press. Enter your own presses and only those are used.

<!-- presses -->
| Press | Table, mm | Height for the die, mm | Stroke, mm | Strokes a minute | Full force from, mm | $ an hour | Data |
|---|--:|--:|--:|--:|--:|--:|---|
| 30 t high-speed | 700 × 420 | 230 | 30 | 100 to 500 | 1.6 | 75 | starting value |
| 60 t high-speed | 1000 × 600 | 280 | 40 | 80 to 350 | 2 | 90 | starting value |
| 35 t, short stroke | 730 × 310 | 200 | 70 | 90 to 150 | 2.6 | 60 | AIDA NC1 |
| 35 t, long stroke | 730 × 380 | 250 | 120 | 55 to 115 | 2.6 | 60 | AIDA NC1 |
| 45 t, short stroke | 810 × 360 | 250 | 80 | 65 to 130 | 3.2 | 65 | AIDA NC1 |
| 45 t, long stroke | 810 × 440 | 270 | 120 | 50 to 105 | 3.2 | 65 | AIDA NC1 |
| 60 t, short stroke | 870 × 400 | 270 | 90 | 60 to 120 | 4 | 72 | AIDA NC1 |
| 60 t, long stroke | 870 × 520 | 300 | 140 | 45 to 95 | 4 | 72 | AIDA NC1 |
| 80 t, short stroke | 950 × 460 | 300 | 100 | 55 to 110 | 5 | 81 | AIDA NC1 |
| 80 t, long stroke | 950 × 600 | 320 | 160 | 40 to 85 | 5 | 81 | AIDA NC1 |
| 110 t, short stroke | 1070 × 520 | 320 | 110 | 50 to 100 | 5 | 95 | AIDA NC1 |
| 110 t, long stroke | 1070 × 680 | 350 | 180 | 35 to 70 | 5 | 95 | AIDA NC1 |
| 150 t, short stroke | 1170 × 600 | 350 | 130 | 40 to 85 | 6 | 114 | AIDA NC1 |
| 150 t, long stroke | 1170 × 760 | 400 | 200 | 30 to 60 | 6 | 114 | AIDA NC1 |
| 200 t, short stroke | 1390 × 680 | 410 | 160 | 35 to 70 | 6 | 138 | AIDA NC1 |
| 200 t, long stroke | 1390 × 840 | 450 | 250 | 25 to 50 | 6 | 138 | AIDA NC1 |
| 250 t, long stroke | 1750 × 900 | 540 | 300 | 20 to 40 | 6.5 | 161 | AIDA NC1 |
| 315 t, two-point | 2200 × 1000 | 600 | 300 | 20 to 40 | 7 | 192 | starting value |
| 400 t, two-point | 2500 × 1100 | 650 | 300 | 20 to 35 | 7 | 232 | starting value |
| 500 t, two-point | 2700 × 1200 | 700 | 350 | 15 to 30 | 7 | 279 | starting value |
| 630 t, two-point | 3000 × 1300 | 750 | 400 | 15 to 25 | 10 | 340 | starting value |
| 800 t, two-point | 3400 × 1400 | 800 | 400 | 12 to 20 | 10 | 420 | starting value |
| 1000 t, two-point | 3800 × 1500 | 900 | 500 | 10 to 18 | 13 | 514 | starting value |
<!-- end presses -->

## 12. For the meeting

* **Tolerances.** For the usual pairs of features the app says whether a die or a press brake holds your tolerance, and if not, what would: piercing after the
  bend, a side cam, a restrike. A die is expected to hold ±0.05 mm for a hole or between two holes on one face, ±0.15 mm from a hole to a bend, ±0.2 mm
  across one bend, ±0.3 mm across two, ±0.2 mm for the edge of a flange, ±0.2 mm flatness over 100 mm, and ±1° or better for an angle; a press brake 1.5 to 2 times as
  much. Values grow with the thickness above 3 mm and for advanced high-strength steel. They are starting values: your shop measures its own.
* **Two versions of a part.** The app finds where the new file lies, pairs bends, openings, shapes, reliefs and outlines, and lists what changed as
  dimensions. It checks every agreed change against the new file. When a die exists for the old version, both strips are designed in the same
  layout and compared punch by punch: which stations have to be opened, and which stay.
* **The page to sign** carries the answer, the price range, what was agreed, what is open and what was not checked.

## 13. Grades

Typical values from handbooks, standards and mill data sheets. They are good enough to compare designs and ways of making. For a decision, use the values of your
mill certificate: enter the grade under **Your shop data**.

**Strength and rolling direction**

<!-- strength -->
| Grade | E, GPa | Rp, MPa | Rm, MPa | A | n | m | r0 / r45 / r90 | r̄ | Δr | Density, kg/m³ |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| DC01 cold-rolled mild steel (`dc01`) | 210 | 210 | 330 | 33 % | 0.18 | 0.012 | 1.4 / 1 / 1.6 | 1.25 | 0.5 | 7850 |
| DC04 deep-drawing steel (`dc04`) | 210 | 170 | 310 | 40 % | 0.21 | 0.013 | 1.8 / 1.4 / 2.1 | 1.67 | 0.55 | 7850 |
| DC06 IF extra-deep-drawing steel (`dc06`) | 210 | 140 | 290 | 44 % | 0.23 | 0.014 | 2 / 1.7 / 2.5 | 1.98 | 0.55 | 7850 |
| DX51D+Z galvanised steel (`dx51`) | 210 | 250 | 340 | 26 % | 0.17 | 0.012 | 1 / 1 / 1.3 | 1.07 | 0.15 | 7850 |
| S355MC high-strength low-alloy steel (`s355mc`) | 210 | 380 | 480 | 22 % | 0.14 | 0.01 | 0.9 / 1 / 1 | 0.97 | -0.05 | 7850 |
| S420MC high-strength low-alloy steel (`s420mc`) | 210 | 450 | 540 | 19 % | 0.13 | 0.01 | 0.9 / 1 / 1 | 0.97 | -0.05 | 7850 |
| S500MC high-strength low-alloy steel (`s500mc`) | 210 | 530 | 610 | 16 % | 0.11 | 0.009 | 0.9 / 1 / 1 | 0.97 | -0.05 | 7850 |
| S700MC ultra-high-strength steel (`s700mc`) | 210 | 740 | 830 | 12 % | 0.08 | 0.008 | 0.8 / 1 / 0.9 | 0.92 | -0.15 | 7850 |
| DP600 dual-phase steel (`dp600`) | 210 | 380 | 620 | 20 % | 0.16 | 0.009 | 0.8 / 0.9 / 1 | 0.9 | 0 | 7850 |
| DP800 dual-phase steel (`dp800`) | 210 | 490 | 830 | 14 % | 0.12 | 0.008 | 0.8 / 0.9 / 1 | 0.9 | 0 | 7850 |
| DP1000 dual-phase steel (`dp1000`) | 210 | 660 | 1040 | 10 % | 0.08 | 0.007 | 0.8 / 0.9 / 1 | 0.9 | 0 | 7850 |
| 1.4301 / 304 stainless (annealed) (`ss304`) | 195 | 290 | 620 | 50 % | 0.4 | 0.01 | 1 / 1.1 / 0.9 | 1.03 | -0.15 | 7900 |
| 1.4016 / 430 ferritic stainless (`ss430`) | 200 | 280 | 480 | 25 % | 0.2 | 0.01 | 1.2 / 1 / 1.5 | 1.18 | 0.35 | 7700 |
| 1.4310 / 301 spring strip (C1300) (`ss4310`) | 185 | 1150 | 1380 | 10 % | 0.1 | 0.005 | 0.8 / 1 / 0.9 | 0.92 | -0.15 | 7900 |
| EN AW-5052-H32 aluminium (`al5052`) | 70 | 195 | 230 | 12 % | 0.11 | 0.002 | 0.6 / 0.7 / 0.8 | 0.7 | 0 | 2680 |
| EN AW-5754-O aluminium (`al5754`) | 70 | 100 | 220 | 22 % | 0.28 | 0.001 | 0.7 / 0.75 / 0.8 | 0.75 | 0 | 2670 |
| EN AW-6061-T6 aluminium (`al6061t6`) | 69 | 276 | 310 | 10 % | 0.06 | 0.002 | 0.6 / 0.6 / 0.7 | 0.63 | 0.05 | 2700 |
| Cu-ETP copper, half hard (R240) (`cu`) | 117 | 200 | 260 | 15 % | 0.2 | 0.005 | 0.9 / 0.9 / 0.9 | 0.9 | 0 | 8940 |
| CuZn37 brass, half hard (R350) (`brass`) | 110 | 250 | 370 | 25 % | 0.35 | 0.006 | 0.9 / 0.95 / 1 | 0.95 | 0 | 8440 |
| CuSn6 bronze strip (R420) (`cusn6`) | 118 | 390 | 470 | 17 % | 0.12 | 0.005 | 0.9 / 0.95 / 1 | 0.95 | 0 | 8800 |
| Titanium grade 2 (`ti2`) | 105 | 345 | 445 | 25 % | 0.15 | 0.015 | 3 / 3.5 / 4 | 3.5 | 0 | 4510 |
<!-- end strength -->

**Forming and cutting**

<!-- forming -->
| Grade | Smallest R / t across the rolling direction | Along it | Springback at R = t, 90° | FLC0 at 1 mm | Limiting draw ratio | Shear / Rm | Clearance per side | R / V in a V-die | Sold from … to | Price, $/kg |
|---|---|--:|--:|--:|--:|--:|--:|--:|---|--:|
| DC01 | ≤ 3 mm 0, ≤ 6 mm 0.5, thicker 1 | × 1.25 | 1 to 3° | 32 % | 2.19 | 0.78 | 7 % | 0.16 | 0.35 … 3 mm | 0.95 |
| DC04 | ≤ 3 mm 0, ≤ 6 mm 0.5, thicker 1 | × 1.25 | 0.8 to 2.5° | 37 % | 2.35 | 0.78 | 6 % | 0.15 | 0.35 … 3 mm | 1 |
| DC06 | ≤ 3 mm 0, ≤ 6 mm 0.5, thicker 1 | × 1.25 | 0.8 to 2.5° | 41 % | 2.47 | 0.78 | 6 % | 0.15 | 0.35 … 3 mm | 1.08 |
| DX51D | ≤ 3 mm 0.5, ≤ 6 mm 1, thicker 1.5 | × 1.25 | 1 to 3° | 30 % | 2.12 | 0.78 | 7 % | 0.16 | 0.4 … 6 mm | 1.1 |
| S355MC | ≤ 3 mm 0.3, ≤ 6 mm 0.5, thicker 0.8 | × 1.25 | 2 to 4° | 25 % | 2.09 | 0.78 | 8 % | 0.18 | 1.5 … 20 mm | 0.98 |
| S420MC | ≤ 3 mm 0.4, ≤ 6 mm 0.5, thicker 0.8 | × 1.25 | 2.5 to 5° | 23 % | 2.09 | 0.78 | 9 % | 0.18 | 1.5 … 20 mm | 1.02 |
| S500MC | ≤ 3 mm 0.6, ≤ 6 mm 0.8, thicker 1.2 | × 1.25 | 3.5 to 6° | 20 % | 2.09 | 0.76 | 10 % | 0.19 | 1.5 … 16 mm | 1.08 |
| S700MC | ≤ 3 mm 0.8, ≤ 6 mm 1.2, thicker 1.6 | × 1.5 | 5.5 to 8° | 12 % | 2.07 | 0.72 | 12 % | 0.21 | 2 … 10 mm | 1.3 |
| DP600 | ≤ 3 mm 1, ≤ 6 mm 1.5, thicker 2 | × 1.5 | 4 to 6.5° | 25 % | 2.06 | 0.75 | 11 % | 0.2 | 0.5 … 3 mm | 1.25 |
| DP800 | ≤ 3 mm 1.5, thicker 2 | × 1.5 | 6 to 9° | 18 % | 2.06 | 0.72 | 13 % | 0.22 | 0.5 … 2.5 mm | 1.4 |
| DP1000 | ≤ 3 mm 2, thicker 3 | × 1.5 | 8 to 12° | 12 % | 2.06 | 0.68 | 14 % | 0.24 | 0.5 … 2.1 mm | 1.55 |
| 304 stainless | ≤ 3 mm 0.5, ≤ 6 mm 1, thicker 1.5 | × 1.5 | 2 to 4° | 40 % | 2.11 | 0.8 | 9 % | 0.21 | 0.1 … 20 mm | 3.2 |
| 430 stainless | ≤ 3 mm 0.5, ≤ 6 mm 1, thicker 1.5 | × 1.5 | 1 to 3° | 36 % | 2.16 | 0.8 | 8 % | 0.18 | 0.3 … 6 mm | 2.2 |
| 1.4310 spring | ≤ 0.25 mm 1.5, ≤ 0.5 mm 2, ≤ 0.75 mm 2.5, thicker 3 | × 2 | 5 to 14° | 10 % | 2.07 | 0.65 | 12 % | 0.24 | 0.05 … 2.5 mm | 6.5 |
| 5052-H32 | ≤ 1.6 mm 0.5, ≤ 3.2 mm 1, ≤ 6.4 mm 1.5, thicker 2 | × 1.5 | 1.5 to 4° | 20 % | 1.98 | 0.62 | 5 % | 0.14 | 0.3 … 10 mm | 4 |
| 5754-O | ≤ 3 mm 0.5, ≤ 6 mm 1, thicker 1.5 | × 1.5 | 1.5 to 3° | 25 % | 2 | 0.62 | 5 % | 0.13 | 0.3 … 12 mm | 4.2 |
| 6061-T6 | ≤ 1 mm 1, ≤ 1.6 mm 1.5, ≤ 3.2 mm 2.5, ≤ 6.4 mm 3.5, thicker 4.5 | × 1.5 | 3.3 to 8.5° | 12 % | 1.95 | 0.65 | 6 % | 0.16 | 0.4 … 25 mm | 4.5 |
| Cu-ETP | ≤ 3 mm 0.5, ≤ 6 mm 1, thicker 1.5 | × 1.5 | 0.3 to 1° | 25 % | 2.06 | 0.7 | 5 % | 0.14 | 0.05 … 10 mm | 10.5 |
| CuZn37 | ≤ 3 mm 0.5, ≤ 6 mm 1, thicker 1.5 | × 1.5 | 0.5 to 1.5° | 30 % | 2.08 | 0.7 | 6 % | 0.15 | 0.1 … 10 mm | 8 |
| CuSn6 | ≤ 0.5 mm 0.5, ≤ 1 mm 1, thicker 1.5 | × 2 | 2.8 to 7° | 18 % | 2.08 | 0.68 | 7 % | 0.17 | 0.05 … 5 mm | 14 |
| Ti grade 2 | ≤ 1.6 mm 2, ≤ 3.2 mm 2.5, thicker 3 | × 1.5 | 2.9 to 7.5° | 22 % | 3.03 | 0.7 | 8 % | 0.22 | 0.3 … 20 mm | 32 |
<!-- end forming -->

`R / V` is the inside radius that air bending gives, as a share of the V-die opening. The springback band is the starting value; see
[section 8](#8-bending-radius-springback-force).

## 14. How it was tested

| Test | What it shows |
|---|---|
| `node tests/js/run.mjs` | About 9,600 checks on 7 sample parts and 68 test parts: every answer, finding and price range is the expected one, every rule of the rule book is reached by a part with a known fault, every suggested change works, every strip and die passes its own checks, and every saved file can be read back |
| `pytest` in `python/` | The page's engine from Python, and the readable Python modules for reading, unfolding and material physics against it, part by part |
| OpenCascade | 73 strips and 73 die sets of 45 parts in eight grades, opened in a real CAD kernel: all solids valid, no two parts overlap |
| Fold-back proof | Every flat pattern folded into the part again and compared with the model, on every file you open |

The app was also reviewed twice, by AI agents in the role of a toolmaker with 20 to 30 years in the trade and of a designer in their first two years. Version 2.0 is built on
their 70 points. That is no replacement for a real toolmaker: no strip or die from this app has been built and run yet, and the prices were not compared with quotes.

## 15. What it leaves out

* **Strength in use.** Only the making is judged.
* **Forming simulation.** Drawing is judged with formulas for round cups. Wrinkles, tears and exact thinning need a simulation.
* **Tolerances and surface** are not read from the file. You enter what matters.
* **Flatness, burr side, marks, coating, threads**: named in the list of what was not checked.
* **Coils.** Grades vary from coil to coil, most of all in springback.
* **Prices** are estimates to compare ways of making, not quotes.
