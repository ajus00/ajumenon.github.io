# How the strip and the die are designed

The app designs the strip layout and the complete progressive die for the part, and it shows its
work. Every result comes with the method that produced it, the reason for the choice, what was
rejected and why, and the source of the rule. This page is the long version: every step,
every formula and every limit.

The code is in `app/js`: `layout.js` (search and price), `stations.js` (cuts, bends, forces),
`tooling.js` (rules and sources), `dieset.js`, `plates.js` and `hardware.js` (the die),
`brep.js`, `loops.js` and `stepout.js` (solids and STEP files). Python and the command line run the
same code, so all of them give the same strip and the same die.

To see all of it with the numbers of your own part:

```bash
node tools/plan_die.mjs part.step --rules
```

* [1. From the part to the die](#1-from-the-part-to-the-die)
* [2. The part on the strip](#2-the-part-on-the-strip)
* [3. Ways of carrying the part](#3-ways-of-carrying-the-part)
* [4. The search](#4-the-search)
* [5. The price of a layout](#5-the-price-of-a-layout)
* [6. The stations](#6-the-stations)
* [7. Forces and the press](#7-forces-and-the-press)
* [8. The die set](#8-the-die-set)
* [9. The checks](#9-the-checks)
* [10. Solids and STEP files](#10-solids-and-step-files)
* [11. How it was tested](#11-how-it-was-tested)
* [12. Every rule and its source](#12-every-rule-and-its-source)
* [13. What is left to the toolmaker](#13-what-is-left-to-the-toolmaker)

## 1. From the part to the die

```
flat pattern + bends + holes
   ─► which face stays flat, which side is up
   ─► every way of carrying the part × every 2° of part angle          631 layouts for a bent part
   ─► smallest pitch, strip width, tabs, pilots, grain direction
   ─► rules drop what cannot be built          (the reason is kept)
   ─► price per part, plus a share for what is harder to run
   ─► the cheapest angle of every way, designed station by station
   ─► the cheapest of those is the strip       (the others stay one click away)
   ─► punches, openings, bending and drawing tools ─► plates ─► springs, lifters, guides, screws
   ─► checks on the finished die               (strength, springs, guiding, press)
   ─► exact solids ─► 3D view, STEP files, parts list
```

The search is exhaustive over the listed ways and angles. There is no random start and no
learning step, so the same part always gives the same strip, and every rejected layout has a
reason that can be read. That was a choice: a tool designer can only accept or correct a proposal
when they can see where it came from.

## 2. The part on the strip

* **The flat face.** The strip lies flat, so one face of the part has to stay flat with it. Of
  the faces with at least 40 % of the area of the largest one, the app takes the one from which
  the fewest bends in a row lead to every other face, then the largest.
* **Which side is up.** Cutting from above leaves the burr underneath. When a flange goes down,
  the underside is the inside of the bend, where the metal is squeezed instead of stretched. The
  part is therefore turned so that most of its bend length goes down. A hem has to fold upwards,
  because it is pressed flat from above.
* **Which bends can be made.** Straight tools make the bends: a punch wipes the flange over a
  block with the inside radius, down into the die or up into the stripper. Bends past 90° are
  closed in later stations, hems are flattened in one more.

## 3. Ways of carrying the part

| Way | Strip | Good for |
|---|---|---|
| Carrier on one side | one carrier along one edge, one tab per part | parts with one free edge |
| Carrier on both sides | a carrier along both edges, two tabs | long or thin parts that would sag |
| Two parts on a shared carrier | a carrier in the middle, two parts per stroke | large volumes |
| Linked part to part | no carrier; a straight link between neighbours | parts whose flat face reaches the next part |
| Blanked in one row | flat blanks cut from a skeleton | flat parts; bends on a press brake |
| Blanked in two rows | interlocked rows, the second turned by 180° | flat L, T and triangular shapes |
| One row of cups | links between hourglass slots, so the blank can shrink | round drawn cups with a flange |

Two rows of cups are always rejected: while the cups are drawn, the two rows would pull the links
between them in opposite directions and tear them.

## 4. The search

**Angles.** Every way is tried at every 2° of part angle: 180 angles where the two sides of the
strip differ, 90 where turning the strip around gives the same layout.

**Pitch.** At every angle the outline is cut into thin horizontal bands. The smallest pitch is the
one at which a copy of the part, moved along the strip, keeps the gap everywhere, in the same band
and in all bands within the gap. For bent parts the gap is the width of the slot punch between two
parts, for blanks it is the web of the skeleton. The two-row layout also searches the offset of the
second row along and across the strip (24 steps along the pitch).

**The slot punch** has to be thick enough not to buckle. Both of its edges cut, so it carries
`2·τ·t` per millimetre of length. Set against Euler's load for a plate guided by the stripper,

```
w = ∛( 24 · τ · t · Lₑ² · S / (π² · E) )        Lₑ² = 60² / 2,  S = 5,  at least 3t and 3 mm
```

**Tabs.** A tab joins the part to the carrier. The app looks for a straight run of the outline
that can be reached from the carrier, is at least `max(4t, 5 mm)` wide and keeps clear of the
bends, and takes the one that is shortest and nearest to the middle of the part. The flat face
comes first; a flange is used when the flat face cannot be reached, and is then bent in the last
station.

**Room for the tools.** Beside every flange the bending punch needs room before the next part or
the carrier. When there is too little, the pitch or the strip is widened and the layout is worked
out again.

**What drops a layout**

| Reason | Limit |
|---|---|
| A bend runs along the grain below its minimum radius | within 45° of the rolling direction, radius from [method.md, section 12](method.md#12-forming-physics) |
| No edge for a tab or a link | narrower than `max(4t, 5 mm)`, or the tab would be longer than 2.5 × its width |
| Strip too wide or pitch too long | 500 mm, 400 mm |
| The bending tools do not fit | punch thinner than `√(6·F·L / σ)` or 4 mm |
| A cut would run into the pocket of a flange that is already bent | less than `max(2t, 3 mm)` of die steel |
| A cup without a flange | nothing is left to hold it on the strip |

A sheet thicker than 6 mm gets a warning, because coil-fed progressive dies rarely take it.

## 5. The price of a layout

All parts of the price are per finished part:

```
metal     = gross · price − (gross − net) · price · scrap credit       gross = pitch · width · t · ρ / parts per stroke
press     = 60 / spm · press rate / parts per stroke                   spm   = min(120, max(15, 9000 / (pitch + 50))), × 0.8 when the die forms
set-up    = 1.5 h · press rate / batch                                 batch = one month of demand, 25 to 20 000
die       = (6000 + n · (1400 + 800 · parts per stroke + 3300 · S)) · f_t · f_m / (volume · years)
after     = press brake or draw dies, when the strip only cuts blanks
S         = max(0.3, √(pitch · width) / 100)                           n = stations
```

`f_t`, `f_m`, the scrap credit and the machine rates are those of
[method.md, section 11](method.md#11-process-routes-and-cost).

**What is harder to run costs more.** The lowest price is not always the best die. Before the
layouts are ranked, a share is added to the price, and the app says so:

| What | Added |
|---|--:|
| A bend along the grain with a radius below 1.5 × the minimum | 5 % each |
| A tab on a flange: the last bend is made on a part that is already cut free | 15 % each |
| The part hangs on one tab and sags by more than its thickness | 15 % |
| A tilted part: its punches are harder to grind | 1 % |

These shares are this app's own judgement. Change them in `layout.js` (`cautions`).

**From price to design.** The number of stations is not known until the die is laid out. The first
price therefore uses a typical number. Then the cheapest angle of every way is designed in full, up
to four clearly different angles when the tools do not fit, and is priced again with its real
stations and widths. The lowest price after that wins. The app lists the price of every way that
can be built, part by part, and lets you choose another one: the die, the price and the
reasons follow.

## 6. The stations

The tools are placed one after the other. Each takes the earliest station that comes after
everything it depends on and that leaves enough steel, `max(3t + 2 mm, 5 mm)`, to every other
opening in its own station and in the two on either side. When a cut has to move on, the app says
which opening was in the way. Stations left empty by this are shown as empty.

1. **Pilots and holes** in flat metal, before a bend can pull them out of shape. Pilots sit in the
   carrier, in the scrap, or in two round holes of the part that are large enough and far apart.
2. **Slots and notches** that free the edges. The scrap between two parts is split into punches
   without weak necks; punches that share a line overlap by `max(0.5t, 0.5 mm)`. The cut next to
   the carrier comes last, so the strip stays stiff.
3. **Bends from the outside in.** A flange behind another bend is made first. Parallel bends on
   opposite sides are made together, because their side forces cancel out. Bend lines across the
   feed come before the others, which need more room for their tools. Past 90° a second tool
   closes the bend.
4. **A restrike** where a bend springs back more than 3° or has a radius below 0.5t.
5. **Holes marked to be pierced after forming**, when they lie on the flat face and enough die
   steel is left beside the bends. The others are listed as a second operation.
6. **Cut-off**, with the last bend when the tab sits on a flange.

Drawn cups get pilots, hourglass slots, one station per draw, a sizing station, the holes, and the
flange cut. The height of the cup after every draw follows from equal surface area.

This order agrees with the rules of Yang and Hinduja (2023) for bent parts: pilots and cuts first,
bends that lie farther out earlier, bends across the feed before those along it, and two steps for
bends past 90°. It is listed with the other work on nesting and sequencing in
[references.md](references.md#strip-layout-and-progressive-dies).

## 7. Forces and the press

```
cutting     F = τ · L · t · 1.1              L = cut length that still has metal on both sides
bending     F = 0.33 · Rm · L · t² / (R + 4t) · 1.3          × 2 for a restrike
drawing     F = π · d · t · Rm · (β − 0.7)                    β = draw ratio of the stage
sizing      F = 0.6 · π · d · t · Rm
holding     Siebel's blank-holder pressure × ring area, half of it for a redraw
stripping   15 % of the cutting force below 2 mm, 20 % up to 3.5 mm, 25 % above
```

The press is the next standard size of which the sum is at most 80 %, the limit of the Johnson
Controls (Adient) standard. Worn edges raise the cutting force by up to 60 %, so the reserve is
needed. The centre of load is the average of all forces, weighted by force.

## 8. The die set

The die is designed from the strip outwards. It is drawn closed, with the strip on the die face.

1. **Punches and openings** follow the cut outlines. A hole gets its size from the punch, a blank
   from the die; the clearance per side is 5 to 11 % of the thickness, depending on the metal.
   Below a straight land the opening is wider, so slugs fall freely.
2. **Bending tools**: a block with the inside radius of the bend, a punch that wipes the flange
   down, and a pocket with room for the flange in this and all later stations. Upward bends turn
   this round: the block stands on the die and the radius sits in the stripper.
3. **Drawing tools**: a ring, a punch with a vent, an ejector and a blank holder with springs of
   its own for every draw.
4. **Plates** follow from the cutting force and from the deepest tool. The lower shoe is made
   thicker until it sags less than half the cutting clearance.
5. **Springs** follow from the stripping, holding and bending force. Coil springs to ISO 10243 are
   tried first; gas springs are used where coil springs would not fit.
6. **Lifters** raise the strip clear of everything that hangs down. Those at the strip edges have a
   groove that guides the strip.
7. **Posts, pins, screws and dowels** follow from the size of the plates.
8. **The press data**: load, shut height, stroke, and the size of the shoes.

Every part carries the rule that sized it. Click a part in the 3D view, or read the parts list.

## 9. The checks

The finished die is measured again, independently of the rules that shaped it. A check passes, needs
a look, or fails, and it always shows the number, the limit and the formula.

| Check | Limit | Formula |
|---|---|---|
| Slimmest punch against buckling | safety of at least 3 | `S = 2·π²·E·I / (l²·F)`: the stripper guides the tip |
| Highest pressure on a punch | 1200 MPa for 1.2379, 2000 MPa for high-speed steel | `σ = F / A` |
| Thinnest steel in the die plate | the steel between openings, less relief and clearance | shortest distance in the model below the land |
| Die plate thickness | the thickness that the cutting force needs | `H = 10 + 5t + 0.7·√(a + b)` |
| Sag of the lower shoe | half the cutting clearance | `f = F·L³ / (48·E·I)` with 80 % of the cutting force |
| Stripper springs | 1.5 × stripping force + bending force | number × force |
| Blank holder force of every draw | Siebel's force | number × force |
| Springs against the strip lifters | stronger than all lifters together | number × preload |
| Springs against an upward bend | 1.5 × bending force | number × force |
| Smallest die radius of the draws (narrow flanges only) | 4 × thickness: the usual least is 5, less 20 % when the part keeps a flange | what the flange leaves room for |
| Punches stay in the stripper | at least 5 mm | stripper + sheet + punch entry − travel |
| Overlap of posts and bushes | stripper travel + strip lift + 15 mm | measured with the die open |
| Strip lift | deepest shape + 2 mm | stroke of the lifters |
| Strip guided at its edges | both edges | lifters with a groove |
| Load centre off the die centre | 10 % of the die | average of all forces |
| Load on the press | 80 % | cutting + forming + stripping + holding |

## 10. Solids and STEP files

`brep.js` is a small solid modeller. It builds prisms with stepped outlines and stepped holes,
bodies of revolution, folded sheet and drawn cups as exact boundary representations: planes,
cylinders, cones, tori and ruled surfaces, not triangles. The 3D view is meshed from these solids
and the STEP file is written from them, so both show the same part.

`stepout.js` writes ISO 10303-21 files (AP214, millimetres) with names, colours and an assembly
tree. A part that is used eight times is written once and placed eight times.

| File | What is in it |
|---|---|
| `…-strip.step` | the strip as it lies in the die, with every station, and the finished part as a second solid |
| `…-die-set.step` | the die set, closed, as an assembly of five groups: lower half, lifters, stripper, upper half and strip |
| one die part | the part on its own, from its panel in the app |

Screw threads are plain cylinders and die springs are tubes. SOLIDWORKS, Inventor, Creo, NX, CATIA,
Fusion, Onshape and FreeCAD read AP214.

## 11. How it was tested

| Test | Result |
|---|---|
| Every strip layout of 20 parts in 3 metals: 258 dies (6 sample parts and 14 made for testing) | none stops with an error; the checks fail only where the part is too demanding, for example a 1.5 mm hole in 2 mm steel |
| 45 die sets and their strips read and measured with the OpenCascade kernel (20 parts, 7 metals, every layout) | every solid valid; no two of more than 7 000 placed parts overlap |
| `node tests/js/tooling.mjs`: every layout of the six sample parts | closed solids, no openings that touch, no failed check, a reason for every choice, STEP files that can be read back |
| `pytest` (`python/tests/test_tooling.py`) | the same strips and dies from Python, checked with OpenCascade when CadQuery is installed |

`tools/check_step.py` runs the OpenCascade test on any STEP file: it reports invalid solids and
parts that overlap.

The strips and dies have not been compared with tools that were built and run. The strip has not
been simulated.

## 12. Every rule and its source

`t` is the sheet thickness. *Own rule* means that no public source was found that settles the value
for small dies: compare these with your shop standard first. The sources are listed in
[references.md](references.md#strip-layout-and-progressive-dies).

### The strip

| Rule | How it is found | Why | Source |
|---|---|---|---|
| Gap cut between parts | Largest of w = ∛(24·τ·t·Lₑ²·S / π²E), 3t and 3 mm | A long punch thinner than this buckles before the sheet shears. The gap between two parts is exactly the width of that punch. | 4Ming, MISUMI |
| Web between blanks | B = 1.25t for a pitch below 64 mm, 1.5t above, at least 1 mm | A thinner web twists into the die and jams the strip. | press tool notes |
| Web at the strip edge | A = t + 0.015·H, at least 1.2 mm | The skeleton must stay stiff enough to pull through the die. | punch and die notes |
| Pilot diameter | Largest of 3 mm, 2t and strip length/40, next standard size; or the part’s own holes when they are large enough and far apart | The pilots pull every station into the same position. They must be strong enough to drag the strip. Automotive standards ask for at least 10 mm. | *own rule*, Adient |
| Metal beside a pilot hole | Largest of 1.5t and 2 mm | Thinner metal tears when the pilot corrects the strip. | Leonavičius, *own rule* |
| Carrier width | Pilot diameter + 2 × land | The carrier moves the parts through the die and holds the pilot holes. | Leonavičius, *own rule* |
| Trim at the strip edge | Largest of 1.5t and 1.5 mm | Enough scrap for a clean cut on both edges of the punch. | Leonavičius, punch and die notes |
| Narrowest tab | Largest of 4t and 5 mm | A narrower tab bends when the strip lifts and feeds. | *own rule* |
| Tab to bend line | Largest of 3 mm and 2t, plus the overlap; 2t beside a bend that goes up | The die needs steel between the pocket for the bent flange and the edge that cuts the tab. | *own rule* |
| Overlap of two cuts | Largest of 0.5t and 0.5 mm | Two punches that share a line overlap a little, so no sliver is left at the joint. | *own rule* |
| Punch beyond the strip edge | Largest of 2t and 3 mm | The punch reaches past the edge so a wandering strip is still trimmed. | *own rule* |
| Die steel between openings | Largest of 3t + 2 mm and 5 mm | Less steel between two openings cracks in service, so the second cut moves to a later station. Automotive standards ask for 10 mm. | *own rule*, Adient |
| Bending punch thickness | Largest of 10 mm and 5t, limited by the free space; at least √(6·F·L / σ) | The punch must fit between the flange and the next part without bending sideways. | strength of materials, *own rule* |
| Link that holds the blank | 0.3 × blank diameter | The blank stays on the strip by two links while its edge flows inwards. A wider link would hold the metal back and tear the cup. | *own rule* |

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
| Shank | Next standard diameter above the tip | The thick shank is guided close to the sheet, so only a short thin tip carries the load without support. | ISO 8020 |
| How punches are held | Screws from the backing plate where they fit, otherwise a head 1.5 to 2 mm wide | When the die opens, the strip pulls on the punch. | *own rule* |
| Punch screw | The largest that leaves 2.5 mm of punch around it | Holds the punch against the stripping force. Its head is sunk in the backing plate. | ISO, *own rule* |

### Bending

| Rule | How it is found | Why | Source |
|---|---|---|---|
| Bending radius | Inside radius of the part | The app gives the springback of the metal. The wall of the block leans back 1°, so the flange can be pressed past 90°. | Kalpakjian, *own rule* |
| Gap for the flange | 1.05 × sheet thickness | A tighter gap irons the flange, a wider one leaves it curved. | *own rule* |
| Nose radius | Smallest of 3t, 10 mm and 0.6 × punch thickness | A rounded nose slides along the flange without scratching it. | *own rule* |
| Bending force | F = 0.33·Rm·L·t² / (R + 4t), with a margin | The wiping punch leans on the wall of its pocket, so this force does not bend it. | Kalpakjian |
| Force for the upward bend | F = 0.33·Rm·L·t² / (R + 4t), with a margin | The insert sits in the stripper, so the springs make this bend. | Kalpakjian, *own rule* |
| Block screw | By the width of the block | Pulls the block onto the floor of its pocket. The pocket walls take the side force. | ISO, *own rule* |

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
| Stripper force | 1.5 × stripping force, + the bending force when the stripper holds the part | The sheet grips the punches with 15 to 25 % of the cutting force. The stripper pushes it off. | 4Ming, Jundi & Alaiwi |
| Force of the springs | Number × rate × (preload + travel left when the punches leave the sheet) | Pressed by 20 to 30 % of their free length, which gives a normal service life. | STEINEL, HPC |
| Force of the gas springs | Number × initial force | Coil springs with this force would need more room than there is beside the strip. | MISUMI gas springs |
| Shoulder length | Next standard length that leaves 6 mm of punch plate under the head | Hangs the stripper from the upper half, lets it move, and carries the preload of the springs. | ISO |
| Plate screws | M8 below 250 cm² of plate, M10 below 600 cm², M12 above | Hold the plates together. They are not meant to take side forces; the dowels do that. | Naranje & Kumar, ISO |
| Dowel pins | Same diameter as the screws, two per plate at opposite corners | Two pins fix the position of a plate, so it goes back to the same place after grinding. | punch and die notes, ISO |

## 13. What is left to the toolmaker

The die is a first design for discussion, not a released drawing.

* **Not in the model:** stock guides in front of the die, sensors, slug chutes, side cams, lubrication,
  safety guards, fits, tolerances and surface finishes.
* **Springback** is calculated and the bending blocks leave room to overbend, but the final angle
  is set in the try-out.
* **Drawn parts** are round cups with a flange. Rectangular boxes and stepped cups are not
  planned.
* **Purchased parts** follow the standard named in the parts list. Check them against your supplier.
* **Prices** rank the layouts. They are not quotes.
