# Changelog

## 2.1.0 (2026-12-26)

The points of the two reviews that version 2.0 had solved only in part.

**Tolerances**

* The tolerances in a STEP AP242 file (PMI) are read: dimensions, geometric tolerances and datums. Each is found on the part, compared with the
  model and judged by the machine that cuts and the one that bends, with every way to hold more and its price.
* Choose the line of the title block, ISO 2768 f, m, c or v, and the app says which sizes over a bend it asks too much of, and which class to write
  instead.

**Your own numbers**

* 34 prices behind a die, 19 limits, the punches and V-dies in stock, the sheet you buy and the tolerances you hold can be entered under *Your shop
  data*. Findings, strip, die, prices and rule book follow them, say "Your shop asks for", and the report lists each beside the value it replaces.

**Two versions of a part**

* The new version is laid into the die of the old one. The app says station by station what has to be made again, which tools can be used again, and
  what the change costs before the design, before heat treatment and after the steel is cut.
* The old die counts as made for what was agreed, or for the old file as drawn: one click changes that. Agreed steps that no model shows, such as a
  hole that is made after bending, are carried over to the new file.
* Click a change to see it on the part. Pockets, pins, rounded edges and the holes of a cup are compared too.
* The sample *Bracket with mistakes* has a version 2 to try it with.

**Shapes**

* Half shears, blind holes, pockets, raised pins, shallow marks and rounded or chamfered edges are recognised, with rules of their own.
* A step after the press can be agreed, such as milling a pocket or welding on a pin. It is in the price, and the rest of the part gets its answer.
* A collar is judged by the small hole that it is pulled from: how far its edge is stretched, with published limits for most grades and a question to the
  mill for the others, and whether a punch for it survives. The finding says how many threads the collar holds, and which thickness has room for
  three. The strip says on which side its burr lies.

**Strip and die**

* Where the front edge of a new strip has to stop, worked out from the forces, with a stop pin for it.
* Two stock guides at the entry, spring pins that push slugs off the punches, and pins that push half shears out of their pockets.

**Corrected**

* Round faces that a CAD program writes in two halves, as SolidWorks does, are joined first. Cups, collars, countersinks and hems were read wrongly
  from such files.
* The same for flat faces that a split line cuts in pieces. For a bent part with such faces no strip was laid out, and the app suggested a slower way.
* A changed hole in a cup was not reported when two versions were compared, and the depth of a cup was compared by its straight wall only.
* When two versions were opened one after the other, an emboss that had moved, or a hole of another size in a cup, could keep its old place or size in the strip.
* A collar of twice the thickness was called a safe start, also when it needs so small a hole that its rim cracks. In 1.5 mm sheet an M6 collar can be
  2.7 mm high, not 3 mm.
* The same bend could hold ±1° in a file in millimetres and ±1.5° in a file in inches, because of the last digit of its radius.

## 2.0.0 (2026-12-26)

Rebuilt after two reviews of version 1.1 by AI agents, one in the role of a toolmaker with 20 to 30 years in the trade, one in
the role of a designer in their first two years: 70 points in all. The numbers they gave are starting values, not the word of
a real toolmaker.

**The answer**

* Four answers instead of a score: yes; yes, if you change something; ask tooling first; no. One broken rule stops a part, and
  the app says so when it does not understand a shape.
* Every finding names the dimension in the CAD model, its value now and the value it needs, with a picture of the problem and the
  solution drawn to the part's own numbers. A change is tried on the part before it is suggested.
* Openings that have to fit another part can be locked. Changes can be accepted, left as drawn or marked for the meeting.
* What nobody checked is listed, also when the answer is yes.

**The page**

* New layout: the steps on the left, the part in the middle, the open step on the right, answer and price below. On a phone the
  steps are tabs.
* Words of the press shop are explained when you tap them, most of them with a small drawing. The list can be printed. Each way of
  making the part shows how it works.
* "How it works" holds the whole rule book: all 61 rules with limit, consequence and source, and which of them speak about the
  open part.

**Shapes and rules**

* Threaded collars, embosses, louvres, lanced tabs, countersinks, hems, closed corners, sharp corners, tubes and sheets with two
  thicknesses are recognised, and judged by rules of their own.
* An open hem needs the smallest radius of its grade, as any other bend. The force to close it follows the table of a tool maker.
* The flat pattern is folded back and compared with the model, for every file.
* Distances are measured on true arcs. A bend counts as along the rolling direction within 40° of it.
* Springback is a band that depends on grade, radius and angle. Limiting draw ratios follow the size of the cup.
* A cup whose bottom corner is stretched too far gets the radius, the grade or the smaller first draw that solves it, and the app says
  how much lower a cup has to be to save a draw.

**Price and shop data**

* Prices, tooling and weeks are ranges that say what they depend on, and every price opens into its lines. A die is priced from
  its weight, punches, bends and stations.
* Your own rates, presses, grades, measured springback and currency, kept in the browser or in a file.
* The table of grades shows what the part costs in each of them.
* CO2 of the metal in one part.
* What would make it cheaper: other grades, thinner sheet of a stronger grade, a wider tolerance of the angles, and flanges that
  stop short of a closed corner so that a progressive die can make every bend. Each idea has its price, and a change of the part
  can be tried with one click.

**Strip and die**

* Every strip is proved after it is laid out: the cuts have to go all the way round the part, stay out of it, and free it in the last
  station. A strip that fails is refused.
* Stations and tools for formed shapes, hems and cups on rails. A press that takes the die by force, table, height and time to
  feed.
* Up to 22 checks on the finished die. One that fails shows up in the answer.
* Thin punches get a short tip that the stripper guides. The large plates carry their names, and running the strokes says what
  happens in each step.

**For the meeting**

* The eight questions that tooling asks first, with room for the answers. A page to sign, on one sheet: the part
  with the numbers of its changes on it, and a drawing beside each change. A new full report.
* Two versions of a part compared: what changed, which agreed changes are in, which stations of an existing die have to be opened.
* DXF with true arcs and circles, and cut and bend lines on layers of their own.

**Python, command line, tests**

* One engine. `sheetmetal_checker.check()` and `compare()` run the engine of the page through Node.js and return plain data. The
  second engine in Python is gone, and with it `evaluate()`, `fix_all()` and `plan_tooling()`: use `check()`, `accept_all()` and
  `save()`.
* `tools/check.mjs` checks a part from the command line and replaces `tools/plan_die.mjs`.
* 68 test parts, a test for every rule, and guides whose tables, numbers and examples are checked against the code.

## 1.1.0 (2026-12-23)

* **Strip optimiser.** Every way of carrying the part (carrier on one or both sides, two parts on a
  shared carrier, linked parts, blanks in one or two rows, cups) at every 2° of part angle, priced
  part by part. The cheapest that can be built is designed station by station. The app shows the
  search, the reasons, the price of every alternative and why the rest was rejected, and lets you
  pick another layout.
* **Die generator.** A complete progressive die for that strip: punches, openings, bending and
  drawing tools, plates, springs, lifters, guides, screws. In 3D: taken apart, open, cut along or
  across, running. 12 to 15 checks on the finished die, a parts list, and the rule, formula and
  source behind every dimension.
* **STEP export** of the strip, the die set and any single die part, as exact solids (AP214).
* **Windows app.** `SheetMetalChecker.exe`, one file that works without internet.
* **Python and command line.** `plan_tooling()`, `--tooling`, `tools/plan_die.mjs` and
  `tools/check_step.py`.
* The process comparison takes the pitch, stations, forces and price of the progressive die from the
  strip that was designed. The report, the JSON export and notebook 06 include the strip and the
  die.
* A STEP file can be dropped anywhere on the page.
* Inside Claude, a new version of the page reloads it for whoever has it open. The open part, the
  settings, the changes and the chosen strip now come back by themselves.
* **Docs:** [How the strip and the die are designed](docs/strip-and-die.md), with 62 rules and their
  sources.

## 1.0.0 (2026-12-16)

First public release.

* **Web app** (`app/`): STEP reader and mesher that run in the browser, sheet metal recognition,
  unfolding with DIN 6935, 37 design checks with one-click fixes, ten process routes costed
  against volume, blanking and progressive strip layouts, station plan, forces and press size,
  forming physics charts, and hand-off files (HTML report, CSV change list, SVG and DXF flat
  pattern, JSON analysis).
* **Python package** (`python/sheetmetal_checker`): the same engine, line by line, with a
  command-line tool (`sheetmetal-check`) and Matplotlib figures; 13 parity tests against the
  web app's own results.
* **Notebooks** (`python/notebooks`): seven executed notebooks on the method and the physics.
* **Docs** (`docs/`): how to use, method, design rules, research and sources.
