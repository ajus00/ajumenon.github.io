# How the strip and the die are designed

The app lays out the strip and designs the whole progressive die for the part, and it shows its work. Every result comes with the method that
produced it, the reason for the choice, what was rejected and why, and the source of the rule. This page is the long version: every step, every
formula and every limit.

The code is in `app/js`: `layout.js` (search and price), `stations.js` (cuts, bends, forces), `proof.js` (the strip checked again), `press.js` (which
press takes the die), `cost.js` (what the die costs), `tooling.js` (rules and sources), `dieset.js`, `plates.js`, `hardware.js` and
`shapetools.js` (the die), `brep.js`, `loops.js` and `stepout.js` (solids and STEP files). The page, the command line, the Python package and the
Windows app all run this same code, so they give the same strip and the same die.

To see all of it with the numbers of your own part:

```bash
node tools/check.mjs part.step --rules
```

* [1. From the part to the die](#1-from-the-part-to-the-die)
* [2. The part on the strip](#2-the-part-on-the-strip)
* [3. Ways of carrying the part](#3-ways-of-carrying-the-part)
* [4. The search](#4-the-search)
* [5. The price of a layout](#5-the-price-of-a-layout)
* [6. The stations](#6-the-stations)
* [7. The strip is proved](#7-the-strip-is-proved)
* [8. Forces and the press](#8-forces-and-the-press)
* [9. The die set](#9-the-die-set)
* [10. The checks of the finished die](#10-the-checks-of-the-finished-die)
* [11. Solids and STEP files](#11-solids-and-step-files)
* [12. How it was tested](#12-how-it-was-tested)
* [13. Every rule and its source](#13-every-rule-and-its-source)
* [14. What is left to the toolmaker](#14-what-is-left-to-the-toolmaker)

## 1. From the part to the die

```
flat pattern + bends + holes + formed shapes
   ─► which face stays flat, which side is up
   ─► every way of carrying the part × every 2° of part angle          631 layouts for a bent part
   ─► smallest pitch, strip width, tabs, pilots, grain direction
   ─► rules drop what cannot be built          (the reason is kept)
   ─► price per part, plus a share for what is harder to run
   ─► the cheapest angles of every way, designed station by station
   ─► proof: do the cuts free the whole part, and nothing else?        (a strip that fails is refused)
   ─► the cheapest of those is the strip       (the others stay one click away)
   ─► punches, openings, bending, forming and drawing tools ─► plates ─► springs, lifters, guides, screws
   ─► the cheapest press that takes this die: force, table, height, time to feed
   ─► checks on the finished die
   ─► exact solids ─► 3D view, STEP files, parts list, price of the die
```

The search tries every listed way at every listed angle. There is no random start and no learning step, so the same part always gives the same strip,
and every rejected layout has a reason that can be read. That was a choice: a tool designer can only accept or correct a proposal when they can see
where it came from.

## 2. The part on the strip

* **The flat face.** The strip lies flat, so one face of the part has to stay flat with it. Of the faces with at least 40 % of the area of the
  largest one, the app takes the one from which the fewest bends in a row lead to every other face, then the largest.
* **Which side is up.** Cutting from above leaves the burr underneath. When a flange goes down, the underside is the inside of the bend, where the
  metal is squeezed instead of stretched. The part is therefore turned so that most of its bend length goes down. There are two exceptions: a hem
  folds upwards, because it is pressed flat from above, and a bend beside a hole that is pierced last goes up, so the die plate keeps its steel
  around that hole.
* **Which bends can be made.** Straight tools make the bends: a punch wipes the flange over a block with the inside radius, down into the die or up
  into the stripper. Bends past 95° are closed in later stations, hems are flattened in one more. Two bends close together, one up and one down,
  are pressed in one hit as an offset.
* **Formed shapes.** Collars, embosses, ribs, half shears, louvres, bridges, lanced tabs and countersinks get a hit of their own. A collar starts from a smaller
  hole, a countersink gets its hole cut to size after the metal has been pressed. A shape beside a bend is formed after that bend, because its
  pocket would weaken the bending block.
* **The burr of a collar.** Its small hole is cut from above, so the burr lies underneath. A collar that goes up is pulled by a punch from below, which
  runs over the burr. One that goes down has the burr on the outside of its rim, where the metal stretches most. In tests on DP590 punched holes
  stretched up to 20 % further with the burr towards the punch. The app says which case it is; the turn of the part follows the bends.

## 3. Ways of carrying the part

| Way | Strip | Good for |
|---|---|---|
| Carrier on one side | one carrier along one edge, one tab per part | parts with one free edge |
| Carrier on both sides | a carrier along both edges, two tabs | long or thin parts that would sag |
| Two parts on a shared carrier | a carrier in the middle, two parts per stroke | large volumes |
| Linked part to part | no carrier; a straight link between neighbours | parts whose flat face reaches the next part |
| Blanked in one row | flat blanks cut from a skeleton | flat parts; bends on a press brake |
| Blanked in two rows | interlocked rows, the second turned by 180° | flat L, T and triangular shapes |
| One row of cups | the blank hangs on two links between hourglass slots | round drawn cups with a flange |
| Two rows of cups | the same, twice, between three straight edges | large volumes |

**Cups.** While a cup is drawn, the edge of its blank moves inwards. A blank that is held stiffly would tear, and one that pulls on the edge of the
strip would shorten the pitch, so that the pilots no longer fit. The app therefore cuts the edge of the blank free with hourglass slots and leaves two
links. Each link hangs on a narrow strap, and a slot behind the strap separates it from the straight edge of the strip. The straps give way and
stretch; the edges stay straight and carry the pilots. A strap may stretch by at most half of what the metal can take. A cup without a flange has
nothing to hang on, so its blank is cut in one die and drawn in others.

## 4. The search

**Angles.** Every way is tried at every 2° of part angle: 180 angles where the two sides of the strip differ, 90 where turning the strip around gives
the same layout.

**Pitch.** At every angle the outline is cut into thin horizontal bands. The smallest pitch is the one at which a copy of the part, moved along the
strip, keeps the gap everywhere, in the same band and in all bands within the gap. For bent parts the gap is the width of the slot punch between two
parts, for blanks it is the web of the skeleton. The two-row layout also searches the offset of the second row along and across the strip (24 steps
along the pitch).

**The slot punch** has to be thick enough not to buckle. Both of its edges cut, so it carries `2·τ·t` per millimetre of length. Set against Euler's
load for a plate guided by the stripper,

```
w = ∛( 24 · τ · t · Lₑ² · S / (π² · E) )        Lₑ² = 60² / 2,  S = 5,  at least 3t and 3 mm
```

**Small and thin parts** run in a precision die with ground inserts, whose stripper guides every punch close to the sheet. For sheet up to 0.6 mm and
parts up to 60 mm long, the app uses the smaller limits in the right-hand column. In any die a layout that keeps them can be ground; whether your
toolmaker wants to is worth asking.

| Limit | Usual die | Precision die |
|---|---|---|
| Free length of a slot punch | 60 mm | 20 mm |
| Gap cut between parts, at least | 3t and 3 mm | 3t and 1 mm |
| Die steel between openings | 3t + 2 mm, at least 5 mm | 3t + 1 mm, at least 2 mm |
| Smallest pilot | 8 mm; 6 mm up to 1.5 mm sheet; 4 mm for parts under 60 mm | 1.5 mm |
| Metal beside a pilot hole | the larger of 2t and 3 mm, plus 0.25 mm | the larger of 2t and 1.5 mm, plus 0.25 mm |
| Trim at the strip edge | 1.5t, at least 1.5 mm | 1.5t, at least 0.8 mm |
| Narrowest tab | 4t, at least 5 mm | 4t, at least 1.2 mm |
| Overlap of two cuts | 0.5t, at least 0.5 mm | 0.5t, at least 0.2 mm |
| Punch beyond the strip edge | 2t, at least 3 mm | 2t, at least 1.5 mm |
| Bending punch | 10 mm or 5t, never under 4 mm | 5t, at least 3 mm; never under 1.2 mm |

**Tabs.** A tab joins the part to the carrier. The app looks for a straight run of the outline that can be reached from the carrier, is wide enough
and keeps clear of the bends, and takes the one that is shortest and nearest to the middle of the part. The flat face comes first; a flange is used
when the flat face cannot be reached, and is then bent in the last station.

**Rolling direction.** The strip fixes it: the grain of the coil runs along the feed. A bend whose line lies within 40° of the feed counts as bent
along the grain and needs the larger minimum radius. At 45° two bends at right angles to each other are therefore both clear of it.

**Room for the tools.** Beside every flange the bending punch needs room before the next part or the carrier. When there is too little, the pitch or
the strip is widened and the layout is worked out again.

**What drops a layout**

| Reason | Limit |
|---|---|
| A bend runs along the grain below its minimum radius | within 40° of the rolling direction, radius from [method.md, section 8](method.md#8-bending-radius-springback-force) |
| No edge for a tab or a link | narrower than the narrowest tab, or the tab would be longer than 2.5 × its width |
| Strip too wide or pitch too long | 500 mm, 400 mm |
| The bending tools do not fit | punch thinner than `√(6·F·L / σ)` or than the limit above |
| A tool would hit a flange that is already bent | any overlap |
| A cut would run into the pocket of a flange that is already bent | less than the larger of 2t and 3 mm of die steel |
| The strip would have to jump too high | more than 50 mm in every stroke |
| The straps of a cup would tear | more than half of the elongation of the metal |
| The strip fails its own proof | [section 7](#7-the-strip-is-proved) |

A sheet thicker than 6 mm gets a warning, because coil-fed progressive dies rarely take it.

## 5. The price of a layout

All parts of the price are per finished part:

```
metal     = gross · price − (gross − net) · price · scrap credit       gross = pitch · width · t · ρ / parts per stroke
press     = 60 / spm · press rate / parts per stroke                   spm and rate of the cheapest press that takes the die
set-up    = 1.5 h · press rate / batch                                 batch = one month of demand, 25 to 20 000
die       = price of the die / (volume · years)                        built from its weight, punches, bends, stations, try-out
after     = press brake, draw dies or drilling, when the die leaves something open
```

What a die costs and what an hour on a press costs is in [method.md, section 11](method.md#11-ways-of-making-and-their-price), with every price in a
table. All prices are starting values of this app. Put your own in with "Your shop data".

**From estimate to drawing.** Hundreds of layouts cannot all be drawn, so their dies are first estimated from the size of the strip, the length of the
cuts and the number of bends. The cheapest angles of every way, up to four that lie at least 30° apart, are then laid out station by station and priced
again. The lowest price after that wins. When its die is drawn, the price is worked out once more from the real weight and the real parts.

**What is harder to run costs more.** The lowest price is not always the best die. Before the layouts are ranked, a share is added to the price, and
the app says so:

| What | Added |
|---|--:|
| A bend along the grain with a radius below 1.5 × the minimum | 5 % each |
| A tab on a flange: the last bend is made on a part that is already cut free | 15 % each |
| The part hangs on one tab and sags by more than its thickness | 15 % |
| The strip jumps more than 30 mm in every stroke | 5 % |
| No press in the list takes the die | 25 % |
| A tilted part: its punches are harder to grind | 1 % |

These shares are this app's own judgement. Change them in `layout.js` (`cautions`).

The app lists the price of every way that can be built, line by line, and lets you choose another one: the die, the price and the reasons follow. It
also says what one step more would change: 1 mm of strip width, 1 mm of pitch, one station, one punched hole, one restrike.

## 6. The stations

The tools are placed one after the other. Each takes the earliest station that comes after everything it depends on and that leaves enough steel to
every other opening in its own station and in the two on either side. When a cut has to move on, the app says which opening was in the way. Stations
left empty by this are shown as empty.

1. **Pilots and holes** in flat metal, before a bend can pull them out of shape. Pilots sit in the carrier, in the scrap, or in two round holes of the
   part that are large enough and far apart. Small holes for collars and countersinks are pierced here too.
2. **Slots and notches** that free the edges. The scrap between two parts is split into punches without weak necks; punches that share a line overlap
   a little. The cut next to the carrier comes last, so the strip stays stiff.
3. **Formed shapes.** A hole inside an emboss that is pressed down is cut afterwards on the floor of the emboss; one inside an emboss that rises is
   cut before. Openings near an emboss (up to 5 t + 2 × its height) and openings within 3 t of a collar, louvre or bridge wait until the metal has
   moved, as long as the steel that the die needs beside a pocket plus 0.5 mm lies between them. Closer ones are pierced first, and so are all
   openings when the shape sits beside a bend and is pressed after it. The answer then says how far to move the opening.
4. **Bends from the outside in.** A flange behind another bend is made first. Parallel bends on opposite sides are made together, because their side
   forces cancel out. Bend lines across the feed come before the others, which need more room for their tools. Past 95° a second tool closes the
   bend; a hem is closed to 135° and then pressed flat, or down to its gap.
5. **A restrike** where the angle would not hold: the middle of the springback band is above 2°, the grade is dual-phase, or the radius is below 0.5t.
   Bends on the flat face are hit again together at the end, the others right after they were made.
6. **Holes marked to be pierced after forming**, when they lie on the flat face and enough die steel is left beside the bends. The others get a side
   cam or are drilled, whichever is cheaper at the volume, and the app lists them.
7. **Cut-off**, with the last bend when the tab sits on a flange.

Drawn cups get pilots, hourglass slots, the slots beside the edges, one station per draw, a restrike when the radii have to be pressed smaller, the
holes, and the flange cut. The height of the cup after every draw follows from equal surface area.

This order agrees with the rules of Yang and Hinduja (2023) for bent parts: pilots and cuts first, bends that lie farther out earlier, bends across the
feed before those along it, and two steps for bends past 90°. It is listed with the other work on nesting and sequencing in
[references.md](references.md#strip-layout-and-progressive-dies).

### Where a new strip starts

The front edge of a new strip runs through the whole die once, one pitch further on at every stroke. A tool that it crosses finds metal on one side
only and is pushed to the other side. The punch then bends and rubs on the die. The front edge stands at the same place of every station, so one place
is good or bad for all of them, and the first stroke decides it. `start.js` looks for that place from the station plan alone:

```
force on one side of a punch            F = cutting force / length of its cut · length of the front edge inside the punch
force on one side of a forming tool     F = forming force / width of the tool · length of the front edge on it
```

1. **Where may it stand?** Behind the pilot holes of station 1, so that the pilots hold the strip from the second stroke on, and in front of the next
   pilot, which would otherwise come down on a strip without a hole. It must not cut a pilot hole open.
2. **What does it cross?** Every place in that range is tried, in steps of a tenth of a millimetre or a little more. The forces on one side of all
   tools are added up. A tool that would find less than half of its length counts double. The front edge may miss its place by 0.3 mm, so the worst
   value within 0.3 mm counts.
3. **Which place is taken?** Among all that are as good as the best one, within 10 % of it and 5 % of the worst, the one with the most room on both
   sides.

The app shows the place, every tool that the front edge crosses with its stroke and force, the worst place for comparison, and the stroke that gives
the first good part. The strip drawing shows it as a dashed line, and the die gets a stop pin there. Where the openings leave no steel for the pin, it
stands one pitch further back and the strip is fed by one pitch before the first stroke. That a strip has to start at a fixed place, and why, is in
The Fabricator (*first-hit line*); how the place is found is this app's own method.

## 7. The strip is proved

The planner decides where every punch goes. A second piece of code (`proof.js`) then checks the finished strip as if somebody else had drawn it. A strip
that fails one point is refused, with the reason, and the next one is tried. So no strip is shown that would not make the part.

| What is proved | How |
|---|---|
| Every station has a place and a force | All station numbers and forces are finite. |
| The cuts go all the way round the part | A point 0.02 mm outside the outline, at least one in every millimetre, lies in a cut or beyond the strip. |
| No cut runs into the part | A point 0.02 mm inside the outline lies in no cut. |
| What is left is the part and its carrier | The area of one pitch minus all cuts equals the part plus the carrier. |
| The part comes loose in the last station | After the last stroke the metal falls into the strip and the finished part, with no scrap left in between. |
| The blank is free to shrink before the first draw | Its edge is cut free but for its two links, and each link hangs on a strap with a slot behind it. |
| Every bend reaches its angle | The angle after the last hit of every bend equals the angle in the drawing. |
| Every hole and shape is made once | Each one belongs to exactly one station, or is listed as made outside the strip. |

The result of each point, with its numbers, is on the "Strip" step of the page, in the report and in the data file. The same step answers these
questions with the numbers of your part:

| Question | In short |
|---|---|
| Which face stays flat? | The largest one from which every other face is few bends away. |
| Which side is up? | The one that sends most of the bend length down, unless a hem or a late hole asks for the other. |
| Where does the tab sit? | On the flat face, near the middle of the part, or on a flange when nothing else can be reached. |
| Why this carrier? | The cheapest way, the next best one, and what makes the difference. |
| How does your choice compare? | The same, when you chose another way yourself. |
| Why this angle? | The cheapest of all angles tried, and how the bends lie to the grain. |
| Why this pitch? | The length of the part and the gap that the slot punch needs. |
| Why this order of stations? | The reasons of [section 6](#6-the-stations), as far as they count for this part. |
| Where is the burr of a collar? | Inside when the collar goes up, outside on its rim when it goes down, and what to do when that rim cracks. |
| Where are the pilots? | In the carrier, in the skeleton, or in holes of the part. |
| Why so many slots? | Only for cups: they let the blank shrink and keep the strip straight. |

## 8. Forces and the press

```
cutting     F = τ · L · t · 1.1                        L = cut length that still has metal on both sides
bending     F = 0.33 · Rm · L · t² / (R + 4t) · 1.3    · 2 instead of 1.3 for a restrike
hem         F = 0.36 · Rm · L · t to close it over a gap, 0.95 · Rm · L · t to press it flat
drawing     F = π · d · t · Rm · (β − 0.7)             β = draw ratio of the stage; the bracket is at least 0.3
sizing      F = 0.6 · π · d · t · Rm
collar      F = 1.1 · π · t · Rp · (dm − d₀)           dm = mean diameter of the collar, d₀ = hole before forming
emboss      F = 0.7 · L · t · Rm                       L = length of its edge; the same for a rib
half shear  F = τ · L · t · 1.1                        as for a hole: the force peaks before the punch is half way through
louvre      F = shearing the slit + 0.3 · L · t · Rm   the same for a bridge
lanced tab  F = shearing three sides + the bend
countersink F = 3 · Rm × pressed area
holding     Siebel's blank-holder pressure × ring area, half of it for a redraw
stripping   15 % of the cutting force below 2 mm, 20 % up to 3.5 mm, 25 % above
```

The centre of load is the average of all forces, weighted by force.

**Which press takes the die?** Force alone does not decide it. The app draws the die first and then looks through its list of presses, or through yours,
for the cheapest one per part that passes every test:

| Test | Limit |
|---|---|
| Force | the sum of all forces is at most 80 % of the rated force. The reserve covers dull punches, which need up to 60 % more. |
| Table | the die has to fit, along the strip and front to back |
| Height of the closed die | at most the shut height of the press; a lower die gets a plate underneath |
| Time to feed | the ram has to be clear of the strip for at least 150° of a turn; 180° is comfortable. `window = 360° − 2·arccos(1 − 2h / S)`, with `h` the height at which the strip can move and `S` the stroke |
| Force above the bottom, for draws | a crank press has its rated force only near the bottom: `F(h) = F · sin(α rated) / sin(α)`, 80 % of it |
| Work in one stroke, for draws | rated force × the height at which it starts; more than that stalls the flywheel |
| High-speed presses | strip lift up to 12 mm, sheet up to 1.5 mm |

The strokes per minute are the smallest of 85 % of what the press can do and `9000 / (pitch + 50)`, with 20 % less when the die forms. A high-speed press
gets `24000 / (pitch + 50)`, but never more than `400 · √(5 / lift)`, because a strip that jumps higher needs more time to come to rest.

The presses from 35 to 250 t are the short and long stroke versions of AIDA's NC1 series; the high-speed and two-point presses are typical sizes of this
app. The whole list is in [method.md](method.md#11-ways-of-making-and-their-price).

## 9. The die set

The die is designed from the strip outwards. It is drawn closed, with the strip on the die face.

1. **Punches and openings** follow the cut outlines. A hole gets its size from the punch, a blank from the die; the clearance per side is 5 to 11 % of
   the thickness, depending on the metal. Below a straight land the opening is wider, so slugs fall freely. A slug can still come up again with its
   punch, because the air trapped under the punch makes a vacuum. So every punch that is at least 6 mm wide and has room for it gets a spring pin that
   pushes the slug off (`slugs.js`): the largest of M3 to M8 that is at most half as wide as the punch and whose bolt meets metal, two for a slug
   longer than 60 mm. A punch that would be pressed with more than 1200 MPa with a hole in it stays whole, and the check says what helps instead.
2. **Bending tools**: a block with the inside radius of the bend, a punch that wipes the flange down, and a pocket with room for the flange in this and
   all later stations. The wall of the block leans back by the upper end of the springback band, so the flange can be pressed past its angle. Upward
   bends turn this round: the block stands on the die and the radius sits in the stripper.
3. **Forming tools** for collars, embosses, ribs, half shears, louvres, bridges, lanced tabs and countersinks: a punch and an insert, each in its own pocket, on the
   side from which the shape is pressed. A spring pin in the floor of its pocket pushes a half shear out again.
4. **Drawing tools**: a ring, a punch with a vent, an ejector and a blank holder with springs of its own for every draw.
5. **Plates** follow from the cutting force and from the deepest tool. The lower shoe is made thicker until it sags less than half the cutting
   clearance.
6. **Springs** follow from the stripping, holding and bending force. Coil springs to ISO 10243 are tried first; gas springs are used where coil springs
   would not fit.
7. **Lifters** raise the strip clear of everything that hangs down. Those at the strip edges have a groove that guides the strip.
8. **Pilots** stand in every station that cuts or forms, where there is room for them.
9. **The entry**: two stock guides lead the strip into station 1 and hold both of its edges, and a stop pin sets the place in which
   [a new strip starts](#where-a-new-strip-starts).
10. **Posts, pins, screws and dowels** follow from the size of the plates.
11. **The press data**: load, shut height, stroke, the angle left for feeding, and the size of the shoes.

Every part carries the rule that sized it. Click a part in the 3D view, or read the parts list. The questions that the page answers for the die are
these:

| Question | In short |
|---|---|
| How does this die work? | What happens in one stroke: pilots, then the stripper, then the tools; on the way up the lifters raise the strip. |
| Why this thickness of the die plate? | The cutting force or the deepest pocket asks for this thickness. |
| Why more than one die section? | Long hardened plates warp, and a damaged section can be replaced on its own. |
| Why is the die plate in one piece? | No straight joint stays 5 mm away from every opening. |
| Why separate blocks for the bends? | They wear, and they are shimmed for springback. |
| How does it bend upwards? | The stripper presses the strip down over a block that stands up, so its springs do the bending. |
| Why these springs? / Why gas springs? | Number, size and force against what has to be stripped, held and bent. |
| Why does each draw have its own holder? | The first draw needs far more holding force than the next. |
| How is a new strip started? | Against the stop pin, in the place where the front edge crosses the least of every tool. |
| Why this press? | The cheapest one that takes the die, and what the smaller ones lack. |

## 10. The checks of the finished die

The finished die is measured again, independently of the rules that shaped it. A check passes, needs a look, or fails, and it always shows the number,
the limit and the formula.

| Check | Limit | Formula |
|---|---|---|
| Slimmest punch against buckling | safety of at least 3 | `S = 2·π²·E·I / (l²·F)`: the stripper guides the tip |
| Highest pressure on a punch | 1200 MPa for 1.2379, 2000 MPa for high-speed steel | `σ = F / A` |
| Thinnest steel in the die plate | the steel between openings, less relief and clearance | shortest distance in the model below the land |
| Die plate thickness | the thickness that the cutting force needs | `H = 10 + 5t + 0.7·√(a + b)` |
| Sag of the lower shoe | half the cutting clearance | `f = F·L³ / (48·E·I)` with 80 % of the cutting force |
| Sag of the upper shoe | half the cutting clearance | `f = 5·w·L⁴ / (384·E·I)`: it hangs from its clamps |
| Stripper springs, for every section | 1.5 × stripping force + forming force | number × force |
| Blank holder force, for every draw | Siebel's force | number × force |
| Springs against the strip lifters | stronger than all lifters together | number × preload |
| Springs against upward forming | 1.5 × the force of everything formed upwards | number × force |
| Smallest die radius of the draws (narrow flanges only) | 4 × thickness: the usual least is 5, less 20 % when the part keeps a flange | what the flange leaves room for |
| Stretch of the straps (cups) | half of what the metal can take | `√(1 + (s / L)²) − 1` |
| Punches stay in the stripper | at least 5 mm | stripper + sheet + punch entry − travel |
| Overlap of posts and bushes | stripper travel + strip lift + 15 mm | measured with the die open |
| Strip lift | the deepest shape + 2 mm, and at most 30 mm to run fast | stroke of the lifters |
| Strip guided at its edges | at least one edge inside the die, and both in front of it | stock guides at the entry, and lifters with a groove at every straight part of the edge |
| Strip carried in every station | all of them | a lifter in the station or within half a pitch of it |
| Pilots in the working stations | all of them | stations 2 and later that cut or form |
| Two pilots in a wide strip | all of them when the strip is wider than 60 mm | two pilots stop the strip from turning |
| Bends that cannot be hit again | none | bends made in the stroke that cuts the part free, in a metal that needs a restrike |
| Slugs pushed off the punches | all punches that are at least 6 mm wide | those with a spring pin are counted, and why the others have none |
| Stop for a new strip | the room of the best place | cutting and forming force on one side only, [as described above](#where-a-new-strip-starts) |
| Load centre off the die centre | 10 % of the die, or room to move the die on the table | average of all forces |
| Load on the press | 80 % | cutting + forming + stripping + holding |
| Die in the press | table, height, force and work | every test of [section 8](#8-forces-and-the-press) |
| Time to feed the strip | 180° is comfortable, 150° the least | `360° − 2·arccos(1 − 2h / S)` |

## 11. Solids and STEP files

`brep.js` is a small solid modeller. It builds prisms with stepped outlines and stepped holes, bodies of revolution, folded sheet with its formed
shapes, and drawn cups as exact boundary representations: planes, cylinders, cones, tori and ruled surfaces, not triangles. The 3D view is meshed from
these solids and the STEP file is written from them, so both show the same part.

`stepout.js` writes ISO 10303-21 files (AP214, millimetres) with names, colours and an assembly tree. A part that is used eight times is written once
and placed eight times.

| File | What is in it |
|---|---|
| `…-strip.step` | the strip as it lies in the die, with every station, and the finished part as a second solid |
| `…-strip.svg` | the same strip from above, with station names |
| `…-die-set.step` | the die set, closed, as an assembly of five groups: lower half, lifters, stripper, upper half and strip |
| `…-die-parts.csv` | the parts list: name, number, size, material, standard |
| one die part | the part on its own, from its panel in the app |

Screw threads are plain cylinders and die springs are tubes. SOLIDWORKS, Inventor, Creo, NX, CATIA, Fusion, Onshape and FreeCAD read AP214.

## 12. How it was tested

| Test | What it looks at |
|---|---|
| `node tests/js/run.mjs dies` | strips and dies of the sample parts and the test parts, as drawn and with every change accepted, in the grade that suits them: every strip passes its proof, no openings touch, all solids are closed, no check fails without being listed as a known warning, and every choice has a reason |
| `node tests/js/run.mjs docs` | every rule, check, proof and question that the app shows is explained on this page, and the tables taken from the code are up to date |
| `node tests/js/run.mjs files` | every file that can be saved, read back: STEP, SVG, DXF, CSV and the data file |
| `python tools/check_step.py FOLDER` | the saved STEP files in OpenCascade, the kernel behind FreeCAD and CadQuery: every solid is valid and no two parts overlap |
| `pytest` in `python/` | the Python package gives the same strips and dies |

The last run in OpenCascade, on 26 December 2026: 76 strips and 76 die sets of 47 parts in eight grades, as drawn and with the changes accepted. They hold
11,159 placed parts. None is invalid, and none of the 28,367 pairs that lie next to each other overlaps.

The strips and dies have not been compared with tools that were built and run. The strip has not been simulated.

## 13. Every rule and its source

`t` is the sheet thickness. *Own rule* means that no public source was found that settles the value for small dies: compare these with your shop
standard first. The sources are listed in [references.md](references.md#strip-layout-and-progressive-dies). The rules for the part itself are in
[the rule book](design-rules.md).

### The strip

| Rule | How it is found | Why | Source |
|---|---|---|---|
| Gap cut between parts | Largest of w = ∛(24·τ·t·Lₑ²·S / π²E), 3t and 3 mm (1 mm in a precision die) | A long punch thinner than this buckles before the sheet shears. The gap between two parts is exactly the width of that punch. | 4Ming, MISUMI |
| Web between blanks | B = 1.25t for a pitch below 64 mm, 1.5t above, at least 1 mm | A thinner web twists into the die and jams the strip. | press tool notes |
| Web at the strip edge | A = t + 0.015·H, at least 1.2 mm | The skeleton must stay stiff enough to pull through the die. | punch and die notes |
| Pilot diameter | Largest of 8 mm (6 mm up to 1.5 mm sheet, 4 mm for parts under 60 mm, 1.5 mm in a precision die), 2t and strip length/40, next standard size; or the part’s own holes when they are large enough and far apart | The pilots pull every station into the same position. They must be strong enough to drag the strip. Automotive standards ask for at least 10 mm. | *own rule*, Adient |
| Metal beside a pilot hole | Die steel beside a pocket + 0.25 mm; the strip alone needs the larger of 1.5t and 2 mm (1 mm) | The pilot also works in the stations that cut the metal beside it. The die needs this much steel between the pilot hole and that opening. | Leonavičius, *own rule* |
| Carrier width | Pilot diameter + 2 × the metal beside it | The carrier moves the parts through the die and holds the pilot holes. | Leonavičius, *own rule* |
| Trim at the strip edge | Largest of 1.5t and 1.5 mm (0.8 mm) | Enough scrap for a clean cut on both edges of the punch. | Leonavičius, punch and die notes |
| Narrowest tab | Largest of 4t and 5 mm (1.2 mm) | A narrower tab bends when the strip lifts and feeds. | *own rule* |
| Tab to bend line | Largest of 3 mm (1.5 mm) and 2t, plus the overlap; 2t beside a bend that goes up | The die needs steel between the pocket for the bent flange and the edge that cuts the tab. | *own rule* |
| Overlap of two cuts | Largest of 0.5t and 0.5 mm (0.2 mm) | Two punches that share a line overlap a little, so no sliver is left at the joint. | *own rule* |
| Punch beyond the strip edge | Largest of 2t and 3 mm (1.5 mm) | The punch reaches past the edge so a wandering strip is still trimmed. | *own rule* |
| Die steel between openings | Largest of 3t + 2 mm and 5 mm (3t + 1 mm and 2 mm) | Less steel between two openings cracks in service, so the second cut moves to a later station. Automotive standards ask for 10 mm. | *own rule*, Adient |
| Bending punch thickness | Largest of 10 mm and 5t, limited by the free space; at least √(6·F·L / σ) | The punch must fit between the flange and the next part without bending sideways. | strength of materials, *own rule* |
| Link that holds the blank | The larger of 0.2 × blank diameter and 10 mm | The blank stays on the strip by two links while its edge flows inwards. A wider link would hold the metal back and tear the cup. | *own rule* |
| Strap beside the edge | As the narrowest tab: the larger of 4t and 5 mm | A slot between the strap and the edge of the strip lets the strap give way, so the edge stays straight and the pitch stays true. | *own rule* |

### Plates

| Rule | How it is found | Why | Source |
|---|---|---|---|
| Die plate thickness | H = 10 + 5t + 0.7·√(a + b), with a × b the largest opening; at least the deepest pocket + 10 mm | A thinner plate bends under the cutting force and its edges chip. The next stock thickness is used. | Jundi & Alaiwi, *own rule* |
| Straight land | 3t, between 4 and 9.5 mm | Below the land the opening is 0.75 mm wider on each side, so slugs fall freely. The land also sets how often the plate can be ground. | Mursix, Adient |
| Steel around the openings | 10 mm + 0.8 × required thickness | The cutting force also pushes the openings apart. | Jundi & Alaiwi |
| Sections | No section much longer than 400 mm; joints at least 5 mm from every opening | A long plate warps when it is hardened, and a damaged section can be replaced on its own. | *own rule* |
| Lower shoe thickness | 1.75 × die plate, then thicker until it sags less than half the cutting clearance | It spans the opening of the press table, so it carries the die in bending. | Jundi & Alaiwi, Mastanamma et al. |
| Upper shoe thickness | 1.25 × die plate, or what the springs need | Spreads the press force over all stations. | Jundi & Alaiwi, *own rule* |
| Stripper thickness | Largest of 0.5 × die plate, 20 mm and what guides the punches when the die is open; for a drawing pad the deepest pocket + 12 mm | It strips the sheet off the punches and guides their tips, so it must stay flat and never leave the punches. | Jundi & Alaiwi, *own rule* |
| Travel | Deepest tool below the die face + sheet + 1 mm; for a blank holder the depth of the cup + 1 mm | The stripper clamps the strip before the first tool touches it. | *own rule* |
| Punch plate thickness | 0.75 × die plate | Holds the punches upright. | Jundi & Alaiwi |
| Backing plate thickness | 6 to 12 mm, hardened | Small punch heads would sink into the soft shoe. | Jundi & Alaiwi, 4Ming |
| Riser height | What sticks out below the shoe + 12 mm | Room for the spring housings, and for the parts and slugs that drop through. | *own rule* |

### Cutting

| Rule | How it is found | Why | Source |
|---|---|---|---|
| Cutting clearance | 5 to 11 % of the thickness per side, by metal; the notes give 5 to 12 % | A hole takes the size of the punch, so the die is larger; a blank takes the size of the die, so the punch is smaller. | punch and die notes, 4Ming |
| Shank | Next standard diameter above the tip | The thick shank ends close to the sheet, so only a short piece of the punch is thin. | ISO 8020 |
| Free tip | Short enough to be 3 times safe against buckling, with at least 2.5 mm of it in the stripper | A punch that is thin for its sheet has its shank in the stripper as well, so only this short tip is free. | MISUMI, *own rule* |
| Held by | Screws from the backing plate where they fit, otherwise a head 1.5 to 2 mm wide; bending blocks sit tight in their pocket | When the die opens, the strip pulls on the punch. A bend pushes its block sideways, and the wall of the pocket takes that force, not the screws. | *own rule* |
| Punch screw | The largest that leaves 2.5 mm of punch around it | Holds the punch against the stripping force. Its head is sunk in the backing plate. | ISO, *own rule* |
| Pin that pushes the slug off | In every punch at least 6 mm wide; the largest of M3 to M8 that is at most half as wide as the punch. Its bolt stands out 1.5 mm, 1 mm for M3, and its hole is 5 mm deeper than the pin | Air trapped under the punch can pull the slug up again. Then it lies on the die when the next stroke comes. With the deeper hole the punch can be ground. | The Fabricator (*slug control*), Ganter, *own rule* |
| Pressed in | A pilot sits 20 mm deep in the blanking punch | It enters the hole of the part before the punch cuts, so the outline is cut in the right place around it. | *own rule* |

### Bending

| Rule | How it is found | Why | Source |
|---|---|---|---|
| Bending radius | Inside radius of the part; the wall of the block leans back by the upper end of the springback band | The flange can be pressed past its angle, so that it springs back to it. | Kalpakjian, *own rule* |
| Gap for the flange | 1.05 × sheet thickness | A tighter gap irons the flange, a wider one leaves it curved. | *own rule* |
| Nose radius | Smallest of 3t, 10 mm and 0.6 × punch thickness | A rounded nose slides along the flange without scratching it. | *own rule* |
| Bending force | F = 0.33·Rm·L·t² / (R + 4t), with a margin | The wiping punch leans on the wall of its pocket, so this force does not bend it. | Kalpakjian |
| Force for the upward bend | F = 0.33·Rm·L·t² / (R + 4t), with a margin | The insert sits in the stripper, so the springs make this bend. | Kalpakjian, *own rule* |
| Block screw | By the width of the block | Pulls the block onto the floor of its pocket. The pocket walls take the side force. | ISO, *own rule* |

### Formed shapes

| Rule | How it is found | Why | Source |
|---|---|---|---|
| Forming force | By the kind of shape, as in [section 8](#8-forces-and-the-press) | The punch is ground to its final length in the try-out, because the metal stretches a little differently in every die. | *own rule* |
| Hole before forming | d₀ = √(D² − V / (π/4·t)): the volume of the sheet does not change | The metal for a collar comes out of the hole. A higher collar needs a smaller hole, so its edge is stretched further and cracks first. | *own rule*; [MachineMFG](https://machinemfg.com/hole-flanging-coefficients) |
| Depth of the shape | From the model | The pocket in the die plate is exactly this deep, so the shape is pressed against its floor. | *own rule* |
| Outline of the pin | Sheared half way through; 2 % of the thickness as clearance per side, at least 0.02 mm | The punch of a half shear has sharp edges and very little clearance, so the pin gets a straight side. It stops half way, so the pin stays joined to the sheet. | *own rule* |
| Pin that pushes the half shear out | The largest up to M6 that fits the floor of the pocket | The pin of a half shear fits its pocket without play and sticks in it. The bolt is pressed in while the die is closed and pushes the metal out when it opens. | *own rule*, Ganter |
| Slit | Length that is sheared in the same hit | The edge of the punch along the slit is sharp and cuts; the other sides are rounded and stretch the metal. | *own rule* |
| Pressed area | Ring between the hole and the outside of the countersink | The metal has to flow into the hole, so the hole is cut to size only afterwards. | *own rule* |
| Cut on the floor of the emboss | Depth of the emboss | Pressing the emboss would pull a finished hole out of round, so it is cut afterwards. The emboss rests on the cutting edge. | *own rule* |

### Drawing

| Rule | How it is found | Why | Source |
|---|---|---|---|
| Drawing gap | 1.1t in the first draw, 1.07t in the next, 1.01t when sizing | The rim thickens while it is drawn in. The last stroke sizes the wall. | Kalpakjian, *own rule* |
| Die radius | The larger of the part radius and 0.8·√((D − d)·t); less when the flange is narrow | A small radius tears the cup, a large one lets the rim wrinkle. | 4Ming, *own rule* |
| Punch nose radius | Largest in the first draw, down to the part radius in the last | The metal stretches over the nose; a sharp nose tears it. | Kalpakjian, *own rule* |
| Drawing force | F = π·d·t·Rm·(β − 0.7) | The wall of the cup carries this force; above it the bottom tears off. | Kalpakjian |
| Blank holder force | Siebel: p·A with p = 0.0025·Rm·((β − 1)³ + 0.005·d/t); 10 % of the sizing force for the last stroke | Too little and the rim wrinkles, too much and the wall tears. Some books print the power 2 instead of 3, which gives up to a third more; set the springs in the try-out. | Siebel, *own rule* |
| Sizing force | 0.6·π·d·t·Rm | The wall of the cup carries this force; above it the bottom tears off. | Kalpakjian |
| Ejector stroke | Depth of the cup | The cup grips the ring when the punch leaves. The ejector pushes it up to the die face; its collar then stops under the ring. | *own rule* |
| Vent hole | Through the axis of the punch | Lets air in behind the cup, so it does not stick to the punch. | *own rule* |
| Locating plug | Inside diameter of the cup − 0.3 mm | The plug enters the cup before the punch cuts, so the flange is trimmed concentric with the wall. | *own rule* |
| Cut at the bottom of the cup | Depth of the finished cup | The cup stands in a pocket of the die plate and its bottom rests on the cutting edge. The shank fits inside the cup, so only a short tip is free. | *own rule* |

### Guiding, lifting and springs

| Rule | How it is found | Why | Source |
|---|---|---|---|
| Pilot in its hole | 0.05 to 0.1 mm smaller than the hole | Loose enough to enter, tight enough to line up the strip. | Mursix |
| Reach below the stripper | Travel of the stripper + 1 mm + nose | The pilots are in their holes before the stripper clamps the strip and before any punch touches it. | *own rule*, Mursix |
| Guide pin | Ø16 up to 300 mm of die length, Ø20 up to 600, Ø25 above | Lines up stripper, punch plate and die plate, so the stripper can guide the punches. | *own rule* |
| Guide post | Ø25 up to 250 mm of die length, Ø32 up to 400, Ø40 up to 630, Ø50 up to 1000, Ø63 above | The posts line up both halves before any tool touches the strip. Automotive standards ask for 50 mm. | *own rule*, Adient |
| Overlap of post and bush | Stripper travel + strip lift + 15 mm | The bushes must sit on the posts before the stripper reaches the strip. | *own rule* |
| Strip lift | Deepest shape below the strip, or highest block above the die, + 2 mm; at least 3 mm | The strip must rise clear of the die before it can feed. | *own rule* |
| Groove | Sheet thickness + 0.5 mm, 3 mm deep | Guides the edge of the strip and pulls the strip off the stripper when the die opens. | *own rule* |
| Lifter spring | Rate × preload, pressed by at most 30 % of the free length; a gas spring at low pressure when the lift is too long for a coil | Strong enough to carry the strip, and not pressed so far that it breaks early. | HPC, MISUMI gas springs, STRACK, DADCO |
| Gas spring | Smallest size whose stroke covers the cup depth | A coil spring with this much travel would be longer than the die is high. | MISUMI gas springs |
| Spring housing | Spring diameter + 2 × 6 mm | Screwed in from below, so the spring can be changed without opening the die. | *own rule* |
| Spring cap | Collar diameter + 1 mm | Screwed in from below, so the pin and its spring come out without opening the die. | *own rule* |
| Stripper force | 1.5 × stripping force, + the forming force when the stripper holds the part | The sheet grips the punches with 15 to 25 % of the cutting force. The stripper pushes it off. | 4Ming, Jundi & Alaiwi |
| Force of the springs | Number × rate × (preload + travel left when the punches leave the sheet) | Pressed by 20 to 30 % of their free length, which gives a normal service life. | STEINEL, HPC |
| Force of the gas springs | Number × initial force | Steel springs with this force would need more room than there is beside the strip. | MISUMI gas springs |
| Room between the stock guides | Strip width + 2 × 0.25 mm | They lead the strip straight into station 1 and hold both of its edges, also where a notch cuts them away further on. A wide lead at the front end lets the strip in; it is not drawn. | The Fabricator (*smooth feeding*), *own rule* |
| Height under the lip | Strip lift + sheet + 1 mm | The strip can rise to its full lift, but it cannot jump out. | *own rule* |
| Screw of a stock guide | Two M6 for each guide | It comes from below, so nothing stands in the way of the strip. | *own rule* |
| Front edge of a new strip | The place in one pitch where the front edge leaves the least cutting and forming force on one side only | A tool that finds metal on one side only is pushed to the other side, so the punch bends and rubs on the die. | The Fabricator (*first-hit line*), *own rule* |
| Stroke of the pin | Strip lift + sheet + 1.5 mm above it + 0.5 mm below the die face | It stops the front edge at the height at which the strip feeds. While the die runs it stays pushed down. If the press runs while it is up, the stripper pushes it down, so nothing breaks. | The Fabricator (*first-hit line*), *own rule* |
| Spring of the stop pin | Twice the stroke + 20 mm, next 5 mm | It only has to lift the pin, so a light one is enough. | *own rule* |
| Shoulder length | Next standard length that leaves 6 mm of punch plate under the head | Hangs the stripper from the upper half, lets it move, and carries the preload of the springs. | ISO |
| Plate screws | M8 below 250 cm² of plate, M10 below 600 cm², M12 above | Hold the plates together. They are not meant to take side forces; the dowels do that. | Naranje & Kumar, ISO |
| Dowel pins | Same diameter as the screws, two per plate at opposite corners | Two pins fix the position of a plate, so it goes back to the same place after grinding. | punch and die notes, ISO |

## 14. What is left to the toolmaker

The die is a first design for discussion, not a released drawing.

* **Not in the model:** sensors, slug chutes, side cams, lubrication, safety guards, fits, tolerances and surface finishes. The wide lead of the stock
  guides and the cross pin that locks the stop pin are not drawn either. The sensors for feed, part-out and stripper and the side cams are in the price.
* **Springback** is given as a band and the bending blocks leave room to overbend, but the final angle is set in the try-out.
* **Drawn parts** are round cups with a flange. Rectangular boxes and stepped cups are not planned.
* **Purchased parts** follow the standard named in the parts list. Check them against your supplier.
* **Prices** compare the layouts and the ways of making the part. They are not quotes.
