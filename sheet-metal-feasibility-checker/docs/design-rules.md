<!-- Written by tools/make_docs.mjs from app/js/rulebook.js. Change the rule book, then run the script again. -->
# The rule book

All 73 rules that the app checks on a part, with the limit, what happens when it is not kept, and the source. The app
shows the same list under **How it works**, and marks the rules that have something to say about the open part. The rules for
the strip and the die have [a page of their own](strip-and-die.md).

`t` is the sheet thickness and `R` the inside radius of a bend. Distances are measured in the flat pattern, on the true
arcs of the model, and lengths of flanges on the outside of the bent part, the way a drawing gives them.

**The rules follow the way of making.** A flange that is too short for a press brake can be fine in a die, and a hole that
breaks a punch is no problem for a laser. The app checks the part for the way it recommends, and again when you choose another.

| The app says | It means |
|---|---|
| Has to change | The part cannot be made well as it is drawn. Most of these come with a change that solves it. |
| Ask tooling | The app sees something that it cannot judge. It never guesses. |
| Better to change | The part can be made. A change makes it cheaper or safer. |
| Good to know | Nothing to change. Tooling should know about it. |

There is no score. One rule that stops the part would drown in a good average.

## Can the part be judged?

Without a clear model there is no price, no strip and no die, because they would be a guess.

| Rule | Limit | If it is not kept | Source |
|---|---|---|---|
| **It is sheet metal** | At least 60 % of the surface is two skins at one distance. The sheet is at most 25 mm thick and thinner than 0.35 × the second longest side. | Asks, no price. | What this app can and cannot judge. |
| **The unit fits** | A sheet thinner than 0.15 mm that would be 0.3 to 25 mm thick in inches. | Asks, no price. One click reads the file in inches. | What this app can and cannot judge. |
| **One thickness everywhere** | All large areas have the same thickness. | Stops, no price. | What this app can and cannot judge. |
| **No milled or coined areas** | No part of the sheet is thinner than the rest. Countersinks and counterbores are allowed. | Asks, no price, until it is agreed to mill the area after the press. | What this app can and cannot judge. |
| **Every hole goes through** | No recess without a pin of the same size on the other side. Up to 0.3 mm and 0.2 t deep it counts as a mark. | Asks, no price, until it is agreed to mill it after the press. | Press shop practice: a press cuts right through the sheet, bends it, stretches it or presses it thinner, and it adds no metal. |
| **Nothing is added on top** | No pin or block without a recess of the same size on the other side. | Asks, no price, until it is agreed to weld it on after the press. With the recess it is a half shear. | Press shop practice: a press cuts right through the sheet, bends it, stretches it or presses it thinner, and it adds no metal. |
| **The two radii of a bend belong together** | Outside radius = R + t. | Has to change. One click reads it with the right radius. | What this app can and cannot judge. |
| **Every corner has a radius** | Flat areas that meet at more than 5° are joined by a bend. | Stops, no price. Suggests t or the smallest radius of the grade, whichever is larger. | Mill data for this grade, and Datsko–Yang: Rmin/t = 50/RA − 1. |
| **Corners of a box are open** | Two walls that are both bent up do not touch. | Stops, no price. A gap of about 0.5 mm, or a weld after bending. | What this app can and cannot judge. |
| **The walls do not run all the way round** | A bent part has a seam somewhere. | Stops, no price. Buy a tube, or draw the seam. | What this app can and cannot judge. |
| **There is a flat face to start from** | A sheet that is one round curve is a tube. | Asks, no price. Gives the size of the flat piece it is rolled from. | What this app can and cannot judge. |
| **A drawn shape is a round cup** | Boxes, pans and free shapes need a forming simulation. | Asks, no price. | What this app can and cannot judge. |
| **The whole part unfolds into one piece** | Every face is reached from the flat face through bends. | Asks, no price. | What this app can and cannot judge. |
| **The flat pattern does not overlap itself** | No two areas need the same piece of sheet. | Stops, no price. | What this app can and cannot judge. |
| **Every formed shape is known** | Collar, emboss, half shear, louvre, bridge, lanced tab, countersink, counterbore. | Asks, no price. | What this app can and cannot judge. |

## Sheet

Two questions for purchasing. They never change the answer.

| Rule | Limit | If it is not kept | Source |
|---|---|---|---|
| **A usual thickness** | Within 0.02 mm of a stock size. | A note and a question. | Supplier standard sizes (EN 10131, EN 10051). |
| **The grade is sold in this thickness** | Inside the range of the mills and stockists. | Advice and a question. | Mill and stockist programmes (EN 10131, EN 10149, EN 10346). |

## Bends

Everything depends on the grade and on R divided by t.

| Rule | Limit | If it is not kept | Source |
|---|---|---|---|
| **Smallest inside radius** | R at least the larger of the mill value and (50 / RA − 1)·t. Along the rolling direction × 1.25 for mild and micro-alloyed steel, × 1.5 for all other grades, × 2 for spring strip and bronze, and never below 0.5 t. | Has to change. | Mill data for this grade, and Datsko–Yang: Rmin/t = 50/RA − 1. |
| **Reserve along the rolling direction** | R at least 1.5 × the smallest radius for that direction. A bend within 40° of it counts as running along it. | Advice. | Mill data for this grade, and Datsko–Yang: Rmin/t = 50/RA − 1. |
| **Free to lie any way round** | R also large enough along the rolling direction. | A note. The direction belongs on the drawing, and the strip is laid out that way. | Mill data for this grade, and Datsko–Yang: Rmin/t = 50/RA − 1. |
| **No bend sharper than half the sheet** | R at least 0.5 t. | In a die a note and a restrike. On a press brake advice, because it needs 3 to 5 times the force. | Mill data for this grade, and Datsko–Yang: Rmin/t = 50/RA − 1. |
| **No very large radius** | R at most 10 t. | Advice, with the largest radius that one hit makes. Above it the bend is rolled or made in many steps. | Springback band of this grade from published V-bend tests and mill tables (see Method), scaled with R/t and the angle; your own measurements replace it. |
| **Springback** | The middle of the band of the grade is at most 2°, and the grade is no dual-phase steel. | In a die a restrike station, with its price. It holds about ±0.5°, or ±1° in advanced high-strength steel and titanium. Advice: the tolerance from which no restrike is needed. On a press brake a note. | Springback band of this grade from published V-bend tests and mill tables (see Method), scaled with R/t and the angle; your own measurements replace it. |
| **Room between two opposite bends** | At least 6 t of flat sheet. | A note. One tool forms both in one hit. | Press shop practice: two opposite bends with less than 6 t between them are formed in one hit. Own starting value. |
| **One radius for all bends** | Hems are not counted. | Advice, on a press brake only. | Press brake practice: one punch for every radius. |
| **Depth of a channel** | The legs are no higher than the channel is wide inside. | Advice, on a press brake only. | Press brake practice: room between the punch and the finished leg. |

## Flanges and hems

The tool needs a straight piece to push on.

| Rule | Limit | If it is not kept | Source |
|---|---|---|---|
| **Length of a flange** | In a die 3 t + R. On a press brake the larger of 4 t and 0.7 × the opening of the V-die. | Has to change. | Press shop practice for wiping dies: 3 t + R, measured outside. A starting value of this app: confirm it with your toolmaker. Protolabs: flange at least 4 t; The Fabricator (Benson): about 70 % of the V-die opening. |
| **Samples without the die** | A flange for a die that is also long enough for a press brake. | A note. The first samples have to wait for the die. | Protolabs: flange at least 4 t; The Fabricator (Benson): about 70 % of the V-die opening. |
| **Hems need a soft grade** | A gap below 0.5 t only in grades with at least 20 % elongation and a yield strength up to 300 MPa, never in advanced high-strength steel or titanium. In every other grade the smallest radius of the grade counts inside an open hem too. | Has to change. Open the gap to twice the smallest radius, at least 2 t for a flat hem. Every hem that is possible gets a note, because it takes three hits. | The Fabricator: hems need a soft grade; return at least 4 t; allowance 43 % of t. Rolleri hemming tools: force per metre. What counts as soft is a starting value of this app. |
| **Depth of a hem** | At least 4 t. | Has to change. | The Fabricator: hems need a soft grade; return at least 4 t; allowance 43 % of t. Rolleri hemming tools: force per metre. What counts as soft is a starting value of this app. |

## Openings

Measured from the edge of the opening, on the true arcs of the model. Suggested moves break no other rule.

| Rule | Limit | If it is not kept | Source |
|---|---|---|---|
| **The punch survives** | Stress in the punch 4·τ·t / d at most 1,800 MPa, and its shortest guided tip 1.5 times safe against buckling. | Has to change when it is punched. Drill it or make it larger. A note when it is laser-cut. | Protolabs sheet metal design guidelines; The Fabricator (smallest hole = thickness); MISUMI press die data (strength and buckling of punches). |
| **The punch lasts** | At least as wide as the sheet is thick. | Advice when it is punched, with the size from which an ordinary punch does it. | Protolabs sheet metal design guidelines; The Fabricator (smallest hole = thickness); MISUMI press die data (strength and buckling of punches). |
| **A stock punch** | A round size from the catalogue. | A note. | Punch catalogues (ISO 8020); price is a starting value of this app. |
| **A hole for a thread** | The size of a tap drill is never changed. Three full threads in the sheet are the usual minimum. | A question. | Tap drill sizes (DIN 336) and clearance holes (ISO 273); at least three full threads in the sheet. |
| **Corners of windows** | Radius at least 0.5 t and 0.3 mm. | Has to change when it is punched. | Xometry and press shop practice: inside corner radius at least 0.5 t and 0.3 mm in a die. |
| **Depth of a countersink** | At most 60 % of the thickness. | Has to change. | Mate TechSolutions guide: countersink depth up to 60 % of the thickness. |
| **Opening to an edge** | At least 2 t. | Has to change below 1 t, advice above. | Common DFM practice: at least 1 t from the edge, 2 t is comfortable (Xometry, Protolabs). |
| **Opening to another opening** | At least 2 t between them. | Has to change below 1 t, advice above. | Common DFM practice: at least 1 t between holes, 2 t is comfortable. |
| **Opening to a bend** | Round holes 2 t, all others 2.5 t + R, up to the start of the bend. In a cup 2 t up to a radius. | Has to change below 1.5 t (cup: 1 t), advice above. It can also be made after bending. | The Fabricator: round holes at least 2 t from the start of the bend, slots and windows 2.5 t + R. |
| **No opening in a bend** | The bend line runs through whole sheet. | Has to change. Move it, or make it after bending. | The Fabricator: round holes at least 2 t from the start of the bend, slots and windows 2.5 t + R. |
| **A moved opening stays inside the part** | It does not cross the outline. | Has to change. | Common DFM practice: at least 1 t from the edge, 2 t is comfortable (Xometry, Protolabs). |
| **Two openings stay two openings** | They do not run into each other. | Has to change. | Common DFM practice: at least 1 t between holes, 2 t is comfortable. |
| **A hole in the wall of a cup** | The press only moves up and down. | A note, with the price of a side cam. | Stamping die practice. |

## Reliefs, strips, slots and edges

A punch must not be thinner than the sheet it cuts, and it leaves a square edge.

| Rule | Limit | If it is not kept | Source |
|---|---|---|---|
| **A relief where a bend ends inside the sheet** | Punched: 1.5 t wide, at least 2 mm. Laser: 1 t, at least 1 mm. It runs 0.5 t + 0.25 mm past the bend. | Has to change. All bend ends are solved with one click. | The Fabricator: relief at least as wide as the sheet is thick and running past the bend; 1.5 t and 2 mm where a punch cuts it (own rule). |
| **Size of a relief** | At least 0.5 t wide, 1 t when it is punched, and past the bend. | Has to change when it is too narrow for a punch, otherwise advice. | The Fabricator: relief at least as wide as the sheet is thick and running past the bend; 1.5 t and 2 mm where a punch cuts it (own rule). |
| **Narrowest strip of the part** | At least 1.5 t. | Has to change below 1 t, advice above. | Punching and laser DFM: webs, tabs and slots at least 1 to 1.5 t wide (Protolabs, Xometry). |
| **Narrowest slot in the outline** | At least 1 t. | Has to change when it is punched, a note when it is laser-cut. | Punching and laser DFM: webs, tabs and slots at least 1 to 1.5 t wide (Protolabs, Xometry). |
| **Edges are drawn square** | A radius or a chamfer along a cut edge of at most 0.3 mm. It is left out of the flat pattern. | Advice, because more is a step of its own. A note up to 0.3 mm. | Starting value of this app: deburring in a drum or with a brush rounds an edge by up to about 0.3 mm. |

## Formed shapes

Each one adds a station. Most limits are starting values of this app: compare them with your shop standard.

| Rule | Limit | If it is not kept | Source |
|---|---|---|---|
| **Height of a collar** | At most 2 t in total, and no more metal than the hole holds. | Has to change. | Mate TechSolutions guide for extrusions; volume balance of the pulled-up ring; total height 2 t as a starting value. Limits of hole flanging for low-carbon steel, punched hole and punch with a round nose (table of MachineMFG); the pilot holes of Murata Machinery for M3 to M6 keep to them. Hole expansion of Docol 355HE, 420HE and 500HE (SSAB: 110, 90 and 70 %), less the 30 points that SSAB names for the usual grades. Hole expansion tests: DP600 and DP800 with holes cut by water jet (International Journal of Automotive Science and Technology, 2022), punched DP980 (thesis, Colorado School of Mines). Protolabs sheet metal design guidelines; The Fabricator (smallest hole = thickness); MISUMI press die data (strength and buckling of punches). |
| **Rim of a collar** | The edge of the small hole that it is pulled from is stretched by at most 138 % in soft sheet, 93 % in hard aluminium, and typically 80 % in S355MC, 60 % in S420MC and 40 % in S500MC. A hole above 5 t holds less: 122 % at 10 t, 92 % at 20 t. The hole expansion that you enter for a grade counts first. The small hole is no smaller than the smallest punch for the sheet. | Has to change; advice from a tenth below the limit. A question in dual-phase steel, S700MC, spring steel, bronze and hard copper. | Limits of hole flanging for low-carbon steel, punched hole and punch with a round nose (table of MachineMFG); the pilot holes of Murata Machinery for M3 to M6 keep to them. Hole expansion of Docol 355HE, 420HE and 500HE (SSAB: 110, 90 and 70 %), less the 30 points that SSAB names for the usual grades. Hole expansion tests: DP600 and DP800 with holes cut by water jet (International Journal of Automotive Science and Technology, 2022), punched DP980 (thesis, Colorado School of Mines). Protolabs sheet metal design guidelines; The Fabricator (smallest hole = thickness); MISUMI press die data (strength and buckling of punches). |
| **Wall of a collar** | At least 0.5 t. | Has to change. | Mate TechSolutions guide for extrusions; volume balance of the pulled-up ring; total height 2 t as a starting value. |
| **Depth of an emboss** | At most 3 t in grades with at least 25 % elongation, 2 t in all others. | Has to change. | Starting values of this app (depth 3 t in soft steel, 2 t in stronger grades; radius 1.5 t); Mate TechSolutions guide. |
| **Radius of an emboss** | At least 1.5 t on both sides. | Has to change below 1 t, advice above. | Starting values of this app (depth 3 t in soft steel, 2 t in stronger grades; radius 1.5 t); Mate TechSolutions guide. |
| **Height of a louvre** | At most 5 t. | Has to change. | Starting values of this app (height up to 5 t, one lance-and-form hit). |
| **Width of a lanced tab** | At least 3 t. | Has to change. | Starting values of this app (tab at least 3 t wide, 3 t + R high, slit ends relieved). |
| **Height of a half shear** | At most 0.6 t. | Has to change. | Bokers stamping guide: a locating button is about half as high as the sheet is thick. Komaspec sheet metal guide: 3 t + R to a bend. The other numbers are starting values of this app. |
| **A half shear that locates** | At least 0.4 t high. | Advice. | Bokers stamping guide: a locating button is about half as high as the sheet is thick. Komaspec sheet metal guide: 3 t + R to a bend. The other numbers are starting values of this app. |
| **Width of a half shear** | At least 2 t. | Has to change below 1 t, advice above. | Bokers stamping guide: a locating button is about half as high as the sheet is thick. Komaspec sheet metal guide: 3 t + R to a bend. The other numbers are starting values of this app. |
| **A grade in which the pin holds** | At least 12 % elongation, and no advanced high-strength steel. | Asks for a trial. | Bokers stamping guide: a locating button is about half as high as the sheet is thick. Komaspec sheet metal guide: 3 t + R to a bend. The other numbers are starting values of this app. |
| **Formed shape to an edge** | At least 3 t, a lanced tab or a half shear 2 t. | Has to change below half of it, advice above. | Mate TechSolutions guide for extrusions; volume balance of the pulled-up ring; total height 2 t as a starting value. Starting values of this app (depth 3 t in soft steel, 2 t in stronger grades; radius 1.5 t); Mate TechSolutions guide. Starting values of this app (height up to 5 t, one lance-and-form hit). Starting values of this app (tab at least 3 t wide, 3 t + R high, slit ends relieved). Bokers stamping guide: a locating button is about half as high as the sheet is thick. Komaspec sheet metal guide: 3 t + R to a bend. The other numbers are starting values of this app. |
| **Formed shape to a bend** | At least 3 t + R, a lanced tab 2 t + R. | Has to change below half of it, advice above. | Mate TechSolutions guide for extrusions; volume balance of the pulled-up ring; total height 2 t as a starting value. Starting values of this app (depth 3 t in soft steel, 2 t in stronger grades; radius 1.5 t); Mate TechSolutions guide. Starting values of this app (height up to 5 t, one lance-and-form hit). Starting values of this app (tab at least 3 t wide, 3 t + R high, slit ends relieved). Bokers stamping guide: a locating button is about half as high as the sheet is thick. Komaspec sheet metal guide: 3 t + R to a bend. The other numbers are starting values of this app. |
| **Formed shape to an opening** | At least 3 t, or 2 t + 0.5 mm in a die (at least 3.5 mm, 2 mm in a precision die), which then pierces the opening after the shape. A half shear 2 t. | Advice. A note when the opening is pierced after the shape. | Mate TechSolutions guide for extrusions; volume balance of the pulled-up ring; total height 2 t as a starting value. Starting values of this app (depth 3 t in soft steel, 2 t in stronger grades; radius 1.5 t); Mate TechSolutions guide. Starting values of this app (height up to 5 t, one lance-and-form hit). Starting values of this app (tab at least 3 t wide, 3 t + R high, slit ends relieved). Bokers stamping guide: a locating button is about half as high as the sheet is thick. Komaspec sheet metal guide: 3 t + R to a bend. The other numbers are starting values of this app. |
| **Marks** | Up to 0.3 mm and 0.2 t deep. | A note. The marking punch is not in the price. | Starting value of this app: up to 0.3 mm and a fifth of the thickness counts as a mark. |
| **The extra step** | Collar: two stations. Emboss, louvre, lanced tab and half shear: one. A collar for a thread says how many threads it holds. | A note, with its price. | Mate TechSolutions guide for extrusions; volume balance of the pulled-up ring; total height 2 t as a starting value. Starting values of this app (depth 3 t in soft steel, 2 t in stronger grades; radius 1.5 t); Mate TechSolutions guide. Starting values of this app (height up to 5 t, one lance-and-form hit). Starting values of this app (tab at least 3 t wide, 3 t + R high, slit ends relieved). Bokers stamping guide: a locating button is about half as high as the sheet is thick. Komaspec sheet metal guide: 3 t + R to a bend. The other numbers are starting values of this app. Tap drill sizes (DIN 336) and clearance holes (ISO 273); at least three full threads in the sheet. |

## Round cups

Judged with formulas for round draws, not with a forming simulation.

| Rule | Limit | If it is not kept | Source |
|---|---|---|---|
| **Number of draws** | First draw: 0.85 × the limiting draw ratio of the grade, less 0.0011 for every 1 of d/t above 100. First redraw at most 1.3 in mild steel and 1.25 in other metals, every further one 0.05 less. | Every further draw is one more station. Advice: how much lower the cup has to be to save one. More than three have to change. | Limiting draw ratio exp(0.74·√((1+r̄)/2)) (Hosford & Caddell), reduced for shop conditions and thin blanks (4Ming handbook); Kalpakjian draw force; Siebel blank holder pressure. |
| **Thickness of the blank** | At least 1.5 % of its diameter. | A note, with the force of the blank holder. Below 0.5 % ask tooling whether it is enough. | Relative blank thickness 100·t/D0; Siebel blank holder pressure. |
| **Radius at the bottom** | At least 4 t. | A restrike. Below 2 t it has to change. | Deep drawing design rules (punch radius 4–10 t). |
| **Radius under the flange** | At least 5 t. | A restrike. Below 3 t it has to change. | Deep drawing design rules (die radius 5–10 t). |
| **Thinning at the bottom corner** | The stretch there stays 10 % below the forming limit of the grade. | Has to change above the limit. Within 5 % of it ask tooling, otherwise advice. | Keeler–Brazier FLC0 = (23.3 + 14.13 t)·n/0.21; constant-thinning left side, slope 0.6 right side. |
| **A wavy rim** | Ears of 0.25·Δr × the draw-in. | A note. The blank carries the metal that is cut off. | Earing from planar anisotropy Δr = (r0 + r90 − 2·r45)/2. |

## Tolerances

Read from a STEP AP242 file with PMI, or entered in the app. What is cut follows the machine that cuts it, what is bent the one that bends it.

| Between | Die | Die, one stroke | Fine blanking | Punching machine | Laser | Press brake |
|---|--:|--:|--:|--:|--:|--:|
| Size of an opening | ±0.05 mm | ±0.05 mm | ±0.02 mm | ±0.05 mm | ±0.1 mm | – |
| Two holes on one flat face | ±0.05 mm | ±0.05 mm | ±0.03 mm | ±0.1 mm | ±0.1 mm | – |
| Hole to a cut edge, or two cut edges, of one flat face | ±0.1 mm | ±0.05 mm | ±0.05 mm | ±0.15 mm | ±0.1 mm | – |
| Hole to the outside of a bend | ±0.15 mm | – | – | – | – | ±0.3 mm |
| Two holes or edges with one bend between them | ±0.2 mm | – | – | – | – | ±0.4 mm |
| Two holes, edges or flanges with two bends between them | ±0.3 mm | – | – | – | – | ±0.6 mm |
| Edge of a flange to the bend | ±0.2 mm | – | – | – | – | ±0.3 mm |
| Angle of a bend | ±1° | – | – | – | – | ±1° |
| Flatness over 100 mm | 0.2 mm | – | – | – | 0.3 mm | 0.3 mm |

| Rule | Limit | If it is not kept | Source |
|---|---|---|---|
| **A tolerance asks for no more than is held** | At least the value of the table. Above 3 mm it grows by 10 % for every mm of sheet, for bent sizes in advanced high-strength steel by half, and over more than two bends by (bends + 1) / 3. An angle is held as closely as the springback of the grade varies, and never closer than 1°. | Has to change: a wider tolerance, or an extra step with its price. Where care in the die is enough, a note. | Starting values of this app for what series production holds; for laser and press brake close to the ones Protolabs publishes. Your own measurements count more. |
| **The title block asks for no more than is held** | The class of ISO 2768-1 for the size of every opening, the angle of every bend, and every edge, opening and width measured over a bend. | Advice: the class that is held, for the whole part or only for sizes over a bend. | ISO 2768-1:1989, tables 1 and 3, which most drawings name; ISO 2768:2026 took its place in November 2026. JIS B 0408, for press-worked parts, also gives sizes over a bend the next coarser class. |
| **The dimension fits the model** | The two differ by no more than the tolerance and 0.02 mm. | Has to change, because one of the two is wrong. | Starting values of this app for what series production holds; for laser and press brake close to the ones Protolabs publishes. Your own measurements count more. |

## Codes in the data file

Every finding in the data file (JSON) and in Python carries a code. This is the rule behind each of them.

| Code | Rule |
|---|---|
| `not-sheet` | Can the part be judged?: it is sheet metal |
| `unit` | Can the part be judged?: the unit fits |
| `two-thick` | Can the part be judged?: one thickness everywhere |
| `var-thickness` | Can the part be judged?: no milled or coined areas |
| `blind` | Can the part be judged?: every hole goes through |
| `boss` | Can the part be judged?: nothing is added on top |
| `uneven` | Can the part be judged?: the two radii of a bend belong together |
| `no-radius` | Can the part be judged?: every corner has a radius |
| `corner-closed` | Can the part be judged?: corners of a box are open |
| `closed-tube` | Can the part be judged?: the walls do not run all the way round |
| `round-tube` | Can the part be judged?: there is a flat face to start from |
| `drawn-shape` | Can the part be judged?: a drawn shape is a round cup |
| `unfold-partial` | Can the part be judged?: the whole part unfolds into one piece |
| `flat-multi` | Can the part be judged?: the whole part unfolds into one piece |
| `flat-overlap` | Can the part be judged?: the flat pattern does not overlap itself |
| `feature-unknown` | Can the part be judged?: every formed shape is known |
| `thick-std` | Sheet: a usual thickness |
| `thick-range` | Sheet: the grade is sold in this thickness |
| `bend-crack` | Bends: smallest inside radius |
| `grain` | Bends: reserve along the rolling direction |
| `grain-cross` | Bends: free to lie any way round |
| `bend-sharp` | Bends: no bend sharper than half the sheet |
| `bend-large` | Bends: no very large radius |
| `springback` | Bends: springback |
| `offset` | Bends: room between two opposite bends |
| `radii-mixed` | Bends: one radius for all bends |
| `u-narrow` | Bends: depth of a channel |
| `flange-short` | Flanges and hems: length of a flange |
| `flange-proto` | Flanges and hems: samples without the die |
| `hem` | Flanges and hems: hems need a soft grade |
| `hem-return` | Flanges and hems: depth of a hem |
| `hole-small` | Openings: the punch survives |
| `hole-lt-t` | Openings: the punch lasts |
| `hole-std` | Openings: a stock punch |
| `hole-thread` | Openings: a hole for a thread |
| `sharp-corner` | Openings: corners of windows |
| `sink` | Openings: depth of a countersink |
| `hole-edge` | Openings: opening to an edge |
| `hole-hole` | Openings: opening to another opening |
| `hole-bend` | Openings: opening to a bend |
| `hole-crosses-bend` | Openings: no opening in a bend |
| `hole-out` | Openings: a moved opening stays inside the part |
| `hole-overlap` | Openings: two openings stay two openings |
| `hole-wall` | Openings: a hole in the wall of a cup |
| `relief-missing` | Reliefs, strips, slots and edges: a relief where a bend ends inside the sheet |
| `relief-small` | Reliefs, strips, slots and edges: size of a relief |
| `web-narrow` | Reliefs, strips, slots and edges: narrowest strip of the part |
| `gap-narrow` | Reliefs, strips, slots and edges: narrowest slot in the outline |
| `edge-break` | Reliefs, strips, slots and edges: edges are drawn square |
| `collar` | Formed shapes: height of a collar |
| `collar-rim` | Formed shapes: rim of a collar |
| `collar-wall` | Formed shapes: wall of a collar |
| `emboss` | Formed shapes: depth of an emboss |
| `emboss-radius` | Formed shapes: radius of an emboss |
| `louvre` | Formed shapes: height of a louvre |
| `lance-width` | Formed shapes: width of a lanced tab |
| `half` | Formed shapes: height of a half shear |
| `half-low` | Formed shapes: a half shear that locates |
| `half-size` | Formed shapes: width of a half shear |
| `half-grade` | Formed shapes: a grade in which the pin holds |
| `collar-edge` | Formed shapes: formed shape to an edge |
| `emboss-edge` | Formed shapes: formed shape to an edge |
| `louvre-edge` | Formed shapes: formed shape to an edge |
| `lance-edge` | Formed shapes: formed shape to an edge |
| `half-edge` | Formed shapes: formed shape to an edge |
| `collar-bend` | Formed shapes: formed shape to a bend |
| `emboss-bend` | Formed shapes: formed shape to a bend |
| `louvre-bend` | Formed shapes: formed shape to a bend |
| `lance-bend` | Formed shapes: formed shape to a bend |
| `half-bend` | Formed shapes: formed shape to a bend |
| `collar-hole` | Formed shapes: formed shape to an opening |
| `emboss-hole` | Formed shapes: formed shape to an opening |
| `louvre-hole` | Formed shapes: formed shape to an opening |
| `half-hole` | Formed shapes: formed shape to an opening |
| `mark` | Formed shapes: marks |
| `collar-info` | Formed shapes: the extra step |
| `emboss-info` | Formed shapes: the extra step |
| `louvre-info` | Formed shapes: the extra step |
| `lance-info` | Formed shapes: the extra step |
| `half-info` | Formed shapes: the extra step |
| `draw-stages` | Round cups: number of draws |
| `draw-one` | Round cups: number of draws |
| `draw-wrinkle` | Round cups: thickness of the blank |
| `draw-radius` | Round cups: radius at the bottom |
| `draw-radius-die` | Round cups: radius under the flange |
| `draw-thin` | Round cups: thinning at the bottom corner |
| `earing` | Round cups: a wavy rim |
| `tol` | Tolerances: a tolerance asks for no more than is held |
| `tol-general` | Tolerances: the title block asks for no more than is held |
| `tol-model` | Tolerances: the dimension fits the model |

## Changing a rule

1. Change the limit where the rule is checked: `app/js/checks.js`, and `app/js/drawn.js` for cups. Smallest radius, springback
   and the limits of a draw come from `app/js/materials.js`.
2. Change its line in `app/js/rulebook.js`, and its source in `SRC` at the top of `checks.js`.
3. Run `node tools/make_docs.mjs`, which writes this page, and `node tests/js/run.mjs rules`. That test draws on a part with a
   known fault for every rule, and stops when a rule of the engine is missing in the book.

Many limits need no change in the code: every number that a shop sets for itself is entered in the app under **Your shop data**, see
[method.md, section 15](method.md#15-your-own-numbers).
