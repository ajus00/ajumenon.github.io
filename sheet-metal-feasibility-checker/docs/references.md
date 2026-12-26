# Research and sources

The checker combines public design-for-manufacturing guidelines with textbook sheet metal
forming models. This page lists every source the rules and models rest on, grouped by what
they are used for. [method.md](method.md) shows where each relation is used,
[design-rules.md](design-rules.md) gives the source of every design rule, and
[strip-and-die.md](strip-and-die.md#13-every-rule-and-its-source) that of every rule for the strip
and the die.

A rule without a public source is marked as the app's own. Prices, rates and lead times are all the
app's own starting values: no public price list for dies or press hours was found. Version 2.0 was
also shaped by two critical reviews, written by AI agents in the roles of a senior toolmaker and a
junior designer. They set priorities and several starting values, but they are not a source: a rule
that rests on them alone is marked as the app's own too.

## Why this tool exists

The checker comes out of research on knowledge reuse in sheet metal forming tooling design at
Jönköping University (the Leaner Tools project). Tooling companies hold much of their design
knowledge as tacit expertise, and decisions about a part's manufacturability are often made in
repeated meetings between product development and tooling. Turning that knowledge into explicit,
checkable rules and models is the idea this tool puts into practice.

* A. S. Menon, R. Stolt, F. Elgh, K.-J. Jonsson (2026). A Framework for Knowledge Reuse in Sheet
  Metal Forming Tooling Design: From Tacit Expertise to Data-Driven Decision. *Metals*, 16(9),
  1043. [doi:10.3390/met16091043](https://doi.org/10.3390/met16091043)
* A. S. Menon (2026). *From Tacit Expertise to Data-Driven Knowledge Reuse in Sheet Metal
  Forming Tooling Design.* Licentiate thesis, Jönköping University, School of Engineering.
  [DiVA](https://hj.diva-portal.org/smash/record.jsf?pid=diva2%3A2090277)
* A. S. Menon, R. Stolt, F. Elgh (2025). Exploring AI/ML Approaches for CBR-enabled Knowledge
  Reuse in Sheet Metal Tooling Development. *Procedia CIRP*, 136, 746–751 (35th CIRP Design
  Conference). [doi:10.1016/j.procir.2025.08.127](https://doi.org/10.1016/j.procir.2025.08.127)
* A. S. Menon, R. Stolt, F. Elgh (2024). Sheet Metal Forming Tooling: State of Art and Practice
  in Five Manufacturing Companies. *FAIM 2024*, Springer, pp. 206–214.
  [doi:10.1007/978-3-031-74485-3_23](https://doi.org/10.1007/978-3-031-74485-3_23)

## Bending and unfolding

* DIN 6935:2011-10. *Cold bending of flat rolled steel products.* Beuth, Berlin. The K-factor
  relation `K = (0.65 + 0.5 · lg(R/t)) / 2` used for the bend allowance.
* J. Datsko, C. T. Yang (1960). Correlation of bendability of materials with their tensile
  properties. *Journal of Engineering for Industry*, 82(4), 309–313.
  [doi:10.1115/1.3664236](https://doi.org/10.1115/1.3664236). Minimum bend radius
  `Rmin/t = 50/RA − 1`.
* S. Kalpakjian, S. R. Schmid. *Manufacturing Engineering and Technology.* Pearson. Springback
  relation `Ri/Rf = 4x³ − 3x + 1`, bending force, deep-drawing force, the role of the grain
  direction in bending.
* S. Benson. Articles on press brake bending in *The Fabricator*: the minimum flange of about
  70 % of the V-die opening
  ([press brake bending tips … minimum flange lengths](https://www.thefabricator.com/article/bending/press-brake-bending-tips-for-forming-tapered-bends-and-determining-minimum-flange-lengths))
  and the air-formed inside radius as a share of the die opening, about 16 % for mild steel and
  20–22 % for stainless
  ([how to predict an air-formed inside bend radius](https://www.thefabricator.com/article/bending/how-to-predict-an-air-formed-inside-bend-radius-with-precision)).

## Springback

Published springback differs by a factor of two and more, because grade, tool and machine all have
a say. The app therefore gives a band for every grade instead of one number. These are the
measurements and mill tables behind the bands. [method.md](method.md#8-bending-radius-springback-force)
shows how they are scaled to another radius and angle.

* S. Benson.
  [The hows and whys of springback and springforward](https://www.thefabricator.com/thefabricator/article/bending/bending-basics-the-hows-and-whys-of-springback-and-springforward).
  *The Fabricator.* At R = t in air bending: 304 stainless 2 to 3°, mild aluminium 1.5 to 2°,
  cold-rolled steel 0.75 to 1°, copper and brass up to 0.5°.
* E. Uslu, N. Tosun (2019). Experimental investigation of springback of DC series steel sheet in
  V-bending process. *Bayburt University Journal of Science*, 2(2), 300–306.
  [Article](https://dergipark.org.tr/en/pub/bufbd/article/661062). DC01 and DC04, 1 to 2 mm: 1.2 to
  4.4°.
* M. S. Buang, S. A. Abdullah, J. Saedon (2015). Effect of die and punch radius on springback of
  stainless steel sheet metal in the air V-die bending process. *Journal of Mechanical Engineering
  and Sciences*, 8. [Article](https://journal.ump.edu.my/index.php/jmes/article/view/8349). 304
  stainless, 3 mm: 4.3 to 8° at large radii.
* K. Aydın, İ. Karaağaç (2019), on the springback of DP600 and HSLA300 in V-bending. *Düzce
  University Journal of Science and Technology*, 7, 1456–1465.
  [PDF](https://core.ac.uk/download/442543011.pdf). 1.2 mm: DP600 1.1 to 2.3°, HSLA300 up to 1.3°.
* SSAB. [Springback](https://www.ssab.com/en/support/how-to-process/how-to-bend/how-to-press-brake/how-to-set-up-the-press-brake/springback),
  from the BendCalc tables: 3.9° for a 355MC grade, 6.7° for 700MC in air bending over a wide die.
* AHSS Insights, WorldAutoSteel.
  [Correcting springback](https://ahssinsights.org/tag/correcting-springback/). Wall opening of
  dual-phase grades, and the measures against it: overbending, a restrike, stretching the wall.
* F. J. Gardiner (1957). The springback of metals. *Transactions of the ASME*, 79, 1–9. The
  origin of the relation `Ri/Rf = 4x³ − 3x + 1`, as cited in the textbooks. The app draws it beside
  the band, for comparison.

## Design-for-manufacturing guidelines

* Protolabs. [Sheet metal fabrication design guidelines](https://protolabs.com/services/sheet-metal-fabrication/design-guidelines):
  flange at least 4 t, hole diameter at least t, hole-to-edge spacing, notches and tabs, one
  bend radius for all bends, hems, and the tolerances of bent parts.
* Xometry. [Metal stamping design standards](https://www.xometry.com/resources/industry-design-tips/stamping-design-tips/):
  holes at least 1.2 t in ductile grades and 2 t in stainless, edges, reliefs, notches, tabs and
  inside corners.
* Mate Precision Technologies.
  [TechSolutions guide](https://www.mate.com/wp-content/uploads/2021/03/LIT00682_TechSolutionsGuide_RevE_LR.pdf):
  height of collars, hole before forming, embosses, countersinks up to 60 % of the thickness,
  smallest holes by metal, cutting clearance.
* Bokers. [Stamping guide](https://www.bokers.com/userfiles/downloads/Bokers_Stamping_Guide.pdf): a locating button that is
  pierced part of the way stands out by about half the thickness.
* Komaspec. [Sheet metal design guidelines](https://www.komaspec.com/about-us/blog/sheet-metal-design-guidelines-designing-components/):
  a semi-pierced hole at least 3 t + R from a bend.
* DFMPro. [Sheet metal design guidelines](https://dfmpro.com/manufacturing-processes/dfmpro-for-sheet-metal/):
  notches at least 1.5 t wide, distances between extruded holes, hems.
* Rolleri. [Press brake tools, catalogue 2016](http://www.lorsel.com/wp-content/uploads/2017/04/Catalogo-Rolleri-2016_EN.pdf),
  hemming tools: force per metre to close a hem over a gap and to press it flat, for 0.6 to 1.25 mm
  sheet of 420 and 700 N/mm².
* PennEngineering. [PEM self-clinching nuts, type SP](https://catalog.pemnet.com/viewitems/nuts-types-s-ss-cls-clss-cla-sp/self-clinching-nuts-types-s-ss-cls-clss-sp-metric?plpver=10):
  hole size, thinnest sheet and distance to the edge.
* MachineMFG. [Coefficients of hole flanging](https://machinemfg.com/hole-flanging-coefficients): the smallest hole that can be opened into
  a collar in low-carbon steel, by hole over thickness, drilled or punched; factors of other metals; 10 to 15 % more avoids small
  cracks.
* Murata Machinery. [Tool information No. 004](https://www.muratec.net/sm/products/tp/pdf/TOOL_INFORMATION_No.004_00.pdf): holes before
  forming for collars with M3 to M6 threads in mild steel and aluminium.
* PCBWay. [Design guidelines for tapped parts](https://www.pcbway.com/blog/Sheet_Metal/Tapped_Parts_Design_Guidelines_23598863.html):
  when a thread needs a collar or a clinch nut.
* Protocase. [Bending tolerances](https://www.protocase.com/resources/tolerances/bending.php): ±1° and
  ±0.25 mm for every bend.
* *The Fabricator.* [Design tips for sheet metal: bend relief, small holes, hole distortion near bends and minimum flange widths](https://www.thefabricator.com/article/bending/design-tips-for-sheet-metal-bend-relief-small-holes-hole-distortion-near-bends-and-minimum-flange-widths):
  punched holes at least t, hole edges at least 2 t from the start of the bend radius, bend
  relief at least t + R long, flanges at least 4 t.
* G. Boothroyd, P. Dewhurst, W. A. Knight (2010). *Product Design for Manufacture and
  Assembly*, 3rd ed. CRC Press. ISBN 978-1-4200-8927-1. Sheet metal cost structure: material,
  press time, tooling amortised over the production volume.
* Common practice used where no single source states it: holes and webs at least 1 t,
  preferably 2 t from edges and from each other; slots and cut-outs 2.5 t + R from a bend; webs
  and tabs at least 1–1.5 t; one standard sheet gauge and standard punch sizes.

## Tolerances

* Protolabs. [Sheet metal tolerances, one page](https://protolabs.com/media/roognect/sheet-metal-tolerances-one-pager-2.pdf):
  ±0.127 mm between holes and edges of one face, ±0.254 mm from a bend to an edge, ±0.381 mm from a
  bend to a hole or over two bends, ±0.762 mm between edges over more bends, ±1° for an angle, and
  flatness by length. The app's values for laser and press brake lie close to these.
* ISO 2768-1:1989. *General tolerances. Part 1: Tolerances for linear and angular dimensions without
  individual tolerance indications.* Its scope names parts that are formed from sheet metal
  ([sample of the standard](https://cdn.standards.iteh.ai/samples/7748/62ad250fa883403897dfadc6f29c583b/ISO-2768-1-1989.pdf)).
  The tables were read from [Wevolver](https://www.wevolver.com/article/iso-2768-general-tolerances-tables-classes-current-status)
  and compared with [amesweb](https://amesweb.info/fits-tolerances/iso-2768-angular-dimensions-tolerances.aspx) and
  [MISUMI's page of JIS B 0405](https://es.misumi-ec.com/pdf/press/us_12e_pr1265.pdf).
* [ISO 2768:2026](https://committee.iso.org/standard/85741.html), the second edition, published in November 2026.
  Its [preview](https://webstore.ansi.org/preview-pages/ISO/preview_ISO+2768-2026.pdf) lists what changed: linear and
  angular sizes only, and the clause on rejection is gone. Its tables were not available to this project.
* JIS B 0408, general tolerances for press-worked parts, on
  [MISUMI's page](https://sg.misumi-ec.com/pdf/tech/press/pr1175_1176.pdf): the grades for bent and drawn sizes are
  one class coarser than those for blanked sizes.
* *The Fabricator.* [Reasonable tolerancing for press brake bending](https://www.thefabricator.com/article/bending/reasonable-tolerancing-for-press-brake-bending) and
  [What sheet metal shops wish you knew](https://www.thefabricator.com/thefabricator/article/shopmanagement/what-sheet-metal-shops-wish-you-knew-reasonable-tolerances-grain-direction-and-the-base-flange):
  1 to 2° for an angle instead of half a degree, and errors that add up from bend to bend.
* CAx Interoperability Forum (2024). [Recommended practices for the representation and presentation of PMI (AP242), version 4.1](https://www.mbx-if.org/home/wp-content/uploads/2024/06/rec_pracs_pmi_v41.pdf).
  How dimensions, tolerances and datums stand in a STEP file.
* NIST. [Test cases for product and manufacturing information](https://www.nist.gov/ctl/mbe-pmi-validation-and-conformance-testing-project/mbe-pmi-0):
  the public AP242 files on which the reader was tried.

## Plasticity, anisotropy and forming limits

* H. W. Swift (1952). Plastic instability under plane stress. *Journal of the Mechanics and
  Physics of Solids*, 1(1), 1–18. [doi:10.1016/0022-5096(52)90002-1](https://doi.org/10.1016/0022-5096(52)90002-1).
  The hardening law `σ = K (ε0 + ε)ⁿ`.
* J. H. Hollomon (1945). Tensile deformation. *Transactions of AIME*, 162, 268–290. The power
  law and the necking condition (uniform strain = n) used to calibrate K.
* R. Hill (1948). A theory of the yielding and plastic flow of anisotropic metals. *Proceedings
  of the Royal Society of London A*, 193(1033), 281–297.
  [doi:10.1098/rspa.1948.0045](https://doi.org/10.1098/rspa.1948.0045). The yield locus.
* W. T. Lankford, S. C. Snyder, J. A. Bauscher (1950). New criteria for predicting the press
  performance of deep drawing sheets. *Transactions of the ASM*, 42, 1197–1232. The r-value.
* S. P. Keeler, W. A. Backofen (1963). Plastic instability and fracture in sheets stretched over
  rigid punches. *Transactions of the ASM*, 56, 25–48. The forming limit diagram.
* Z. Marciniak, K. Kuczyński (1967). Limit strains in the processes of stretch-forming sheet
  metal. *International Journal of Mechanical Sciences*, 9(9), 609–620.
  [doi:10.1016/0020-7403(67)90066-5](https://doi.org/10.1016/0020-7403(67)90066-5). The
  theory behind the shape of the forming limit curve.
* S. P. Keeler, W. G. Brazier (1977). Relationship between laboratory material characterization
  and press-shop formability. *Microalloying 75*, Union Carbide, New York, 517–530. The FLC0
  relation used for steels (the NADDRG curve).
* Z. Marciniak, J. L. Duncan, S. J. Hu (2002). *Mechanics of Sheet Metal Forming*, 2nd ed.
  Butterworth-Heinemann. ISBN 978-0-7506-5300-8. Strain-rate sensitivity, bending mechanics,
  forming limits.

How far a punched edge can be stretched, for the rim of a collar. The value of a mill is the hole expansion after ISO 16630:
a punched hole of 10 mm is opened with a cone of 60° until a crack runs through the sheet.

* SSAB. [Docol 355HE](https://www.ssab.com/en-us/brands-and-products/docol/automotive-steel-grades/high-edge-ductility-steel/355he),
  [420HE](https://websitecdn.ssab.com/en/brands-and-products/docol/automotive-steel-grades/high-edge-ductility-steel/420he) and
  [500HE](https://websitecdn.ssab.com/en/brands-and-products/docol/automotive-steel-grades/high-edge-ductility-steel/500he): typical
  hole expansion of 110, 90 and 70 %, about 30 percentage points above the usual grade of the same strength.
* O. R. Terrazas.
  [Correlation of microstructure, tensile properties and hole expansion ratio in cold rolled advanced high strength steels](https://repository.mines.edu/server/api/core/bitstreams/f2da079c-b25c-4652-a0f7-dca4f6959f00/content).
  Master's thesis, Colorado School of Mines. Punched holes in four DP980 steels opened by 14.5, 38.5, 49 and 51 %.
* [Effect of different conical punch angle geometries and the initial hole diameters on the hole expansion ratio of DP steels](https://dergipark.org.tr/en/download/article-file/2433299).
  *International Journal of Automotive Science and Technology*, 6(3), 214–220 (2022). 1 mm sheet, holes cut by water jet: about
  70 % for DP600 and 52 % for DP800.

## Deep drawing

* W. F. Hosford, R. M. Caddell (2011). *Metal Forming: Mechanics and Metallurgy*, 4th ed.
  Cambridge University Press. ISBN 978-1-107-00452-8. The limiting draw ratio from r̄,
  `LDR = exp(0.74 · √((1 + r̄)/2))`, earing and planar anisotropy.
* 4Ming. [Maximum drawing ratio](https://4ming.de/en/forming-handbook/maximum-drawing-ratio): a thin
  blank can be drawn less deeply, `βmax = (β100 + e) − e · d / (100 · t)`.
* Austral Wright Metals.
  [Deep drawing stainless steel](https://www.australwright.com.au/technical-data/advice/stainless-steel/deep-drawing-stainless-steel/):
  first and second reductions of 304 and 430, radii and clearance.
* R. T. Whiteley (1960). The importance of directionality in drawing-quality sheet steel.
  *Transactions of the ASM*, 52. The link between r̄ and the draw ratio.
* E. Siebel. Blank-holder pressure `pBH = c · ((β − 1)³ + 0.005 · d/t) · Rm` with an empirical
  c of about 0.002 to 0.003 (the checker uses 0.0025), as given in the stamping literature and
  handbooks such as the one below. Some books print the power 2 instead of 3: see Rančić et al.
  under *Strip layout and progressive dies*.
* Schuler GmbH (1998). *Metal Forming Handbook.* Springer. Draw stages, redraw ratios, press
  and die types, progressive and transfer dies.

## Strip layout and progressive dies

[strip-and-die.md](strip-and-die.md) shows which rule rests on which source. The words in brackets
are the names used in its tables.

**Company standards and catalogues** (sizes, limits, purchased parts)

* Johnson Controls, now Adient (2012). *Metals Stamping Dies: Global Tooling Standards.*
  [PDF](https://www.adient.com/wp-content/uploads/2021/11/AE_Metals-Stamping-Global_2012.pdf).
  Press load of at most 80 %, steel between openings, straight land. (*Adient*)
* Mursix (2018). *Die Design Standards.*
  [PDF](https://docs.marketpath.com/3f2ae714-828e-4d6c-a56f-dc41a01f37f8/document/6f174f5b-e1b3-4f43-be4a-a6090decea80/mursixdiedesignstandards1.pdf).
  Straight land, pilots, order of contact. (*Mursix*)
* MISUMI. [Press die technical data](https://th.misumi-ec.com/en/pdf/tech/press/en/p1083-1086.pdf),
  pp. 1083–1086: strength and buckling of punches (*MISUMI*);
  [nitrogen gas springs, GSV series](https://us.misumi-ec.com/pdf/press/us_13e_pr0005.pdf)
  (*MISUMI gas springs*).
* HPC Europe. [Die springs to ISO 10243, medium load](https://shop.hpceurope.com/pdf/gb/R204.pdf)
  (*HPC*); STEINEL.
  [Die springs to ISO 10243, heavy and extra heavy load](https://www.slideshare.net/slideshow/steinel-normalienspringsen/52231538)
  (*STEINEL*).
* STRACK. [Gas springs SN2875](https://www.strack.de/media/bf/dc/36/1713561546/SN2875-1500.pdf),
  filling pressure 50 to 150 bar (*STRACK*); DADCO.
  [Gas spring lifters for progressive dies](https://www.thefabricator.com/thefabricator/product/bending/die-lifter-has-up-to-450-lbs-force-on-contact)
  (*DADCO*).
* ISO 8020 ([punches with cylindrical head](https://cdn.standards.iteh.ai/samples/32057/2425f8d809a64ba5bd2d218c97a783ff/ISO-8020-2002.pdf)),
  ISO 10243 (die springs), ISO 4762 (cap screws), ISO 8734 (dowel pins), ISO 7379 (shoulder
  screws), ISO 273 (clearance holes).

* Otto Ganter. [Spring plungers GN 616](https://www.ganternorm.com/en/products/3.1-Indexing-locking-blocking-with-pins-and-ball-shaped-elements/Spring-plungers/GN-616-Spring-Plungers-Steel-Bolt-Steel-Plastic):
  thread, length, bolt, stroke and spring load of the pins that push slugs off. (*Ganter*)
* AIDA. [NC1 single point gap frame presses](https://www.aida-global.com/mechanical-presses/single-point-gap-frame-stamping-press-nc1):
  table, stroke, shut height, strokes per minute and rated height of the presses from 35 to 250 t.
  (*AIDA*)

**Textbooks and lecture notes** (webs, clearances, forces)

* 4Ming. *Forming handbook*: [cutting](https://4ming.de/en/forming-handbook/cutting), with
  [forces and stripping](https://4ming.de/en/forming-handbook/cutting-force),
  [stress](https://4ming.de/en/forming-handbook/punch-compression-and-tension-stress) and
  [buckling](https://4ming.de/en/forming-handbook/buckling-of-the-cutting-punch-normal-conditions) of
  punches, and the [die radius of a draw](https://4ming.de/en/forming-handbook/optimal-die-plate-radius/).
  (*4Ming*)
* Sathyabama University. [Press tool design, unit 4](https://www.sathyabama.ac.in/sites/default/files/course-material/2020-10/UNIT%204_20.pdf):
  web between blanks. (*press tool notes*)
* [Punch and die design](https://www.slideshare.net/slideshow/punch-and-die-design1pptx/259185496),
  lecture notes: web at the strip edge, cutting clearance, dowels. (*punch and die notes*)
* S. Kalpakjian, S. R. Schmid. *Manufacturing Engineering and Technology.* Pearson. Forces of
  cutting, bending and drawing, gap between drawing punch and die. (*Kalpakjian*)

**Articles in *The Fabricator*** (slugs, the first strip, stock guides, how a die is made)

* [Which method of slug control is best](https://www.thefabricator.com/article/stamping/ask-the-stamping-expert-which-method-of-slug-control-is-best-)
  and [resolving slug pulling problems](https://www.thefabricator.com/article/stamping/die-basics-101-resolving-slug-pulling-problems):
  trapped air pulls slugs up; a spring pin in the punch, slots at an angle in the die opening, or suction from below. (*slug control*)
* [Setting up progressive dies, part II](https://www.thefabricator.com/article/tc/setting-up-progressive-dies---part-ii): the place where a new
  strip starts, a solid stop for it, and the side forces when a tool cuts or forms on one side only;
  [a setup recipe](https://www.thefabricator.com/thefabricator/article/bending/establishing-a-die-setup-recipe-for-progressive-dies) and
  [preventing die crashes](https://www.thefabricator.com/thefabricator/article/bending/die-science-tips-for-preventing-stamping-die-crashes)
  prefer a spring-loaded stop to a painted line. (*first-hit line*)
* [Design features for smooth feeding](https://www.thefabricator.com/thefabricator/article/bending/die-science-progressive-die-design-features-for-smooth-feeding):
  large leads on guide rails. (*smooth feeding*)
* [Examining edge cracking in hole flanging of AHSS, part IV](https://www.thefabricator.com/thefabricator/article/bending/r-d-update-examining-edge-cracking-in-hole-flanging-of-ahss-part-iv):
  a punched hole stretches further when its burr touches the punch. WorldAutoSteel's
  [Hole expansion testing](https://ahssinsights.org/?p=1640) gives up to 20 % for DP590. (*edge cracking in hole flanging*, *hole expansion testing*)
* [Diemaking from concept to reality](https://www.thefabricator.com/thefabricator/article/bending/dievestigation-diemaking-from-concept-to-reality) and
  [flight of a complex progressive stamping](https://www.thefabricator.com/thefabricator/article/bending/flight-of-a-complex-progressive-stamping-from-customer-print-to-finished-part):
  the order in which a die is made, from the design over rough machining and heat treatment to finishing, and why late changes are difficult and costly.
  (*diemaking from concept to reality*, *flight of a complex progressive stamping*)

**Papers and theses with rules for parts of a die**

* A. Jundi, Y. Alaiwi (2024). Design and analysis of compound die to produce L-shape product with
  3 holes. *Mathematical Modelling of Engineering Problems*, 11(5), 1245–1256.
  [doi:10.18280/mmep.110513](https://doi.org/10.18280/mmep.110513). Thickness of every plate, steel
  around the openings, stripping force. (*Jundi & Alaiwi*)
* Ch. Mastanamma, K. Prasada Rao, M. Venkateswara Rao (2012). Design and analysis of progressive
  tool. *International Journal of Engineering Research & Technology*, 1(6).
  [doi:10.17577/IJERTV1IS6067](https://doi.org/10.17577/IJERTV1IS6067). Sag of the shoe under 80 %
  of the cutting force. (*Mastanamma et al.*)
* S. Leonavičius (2021). *Case analysis and modernization of progressive die.* Master's thesis,
  Kaunas University of Technology. [eLABa](https://epubl.ktu.edu/object/elaba:95657961). Carrier
  width and edge trim. (*Leonavičius*)
* V. Naranje, S. Kumar (2012). A knowledge based system for selection of components of deep drawing
  die. *American Journal of Intelligent Systems*, 2(2), 1–11.
  [doi:10.5923/j.ajis.20120202.01](https://doi.org/10.5923/j.ajis.20120202.01). Screw sizes by
  plate area. (*Naranje & Kumar*)
* B. Rančić, P. Janković, V. Stoiljković (2006). An expression suggested to determine the blank
  holder pressure in the oil hydraulic process of square cups deep drawing. *Journal for Technology
  of Plasticity*, 31(1–2). [Article](https://atm-journal.uns.ac.rs/index.php/atm/article/view/jtp.2006.31.1-2.8).
  Siebel's formula, and why it is printed with the power 2 in some books and 3 in others. The app
  uses 3; the power 2 gives up to a third more. (*Siebel*)

**Papers on nesting, stations and their order**

* Y. Yang, S. Hinduja (2023). Sequence planning of sheet metal parts manufactured using progressive
  dies. *International Journal of Advanced Manufacturing Technology*, 124(7), 2199–2214.
  [doi:10.1007/s00170-022-10389-8](https://doi.org/10.1007/s00170-022-10389-8). The order of cuts and
  bends follows the same rules.
* M. Afshari, B. Arezoo (2025). Automatic strip layout design in progressive dies using the grouping
  genetic algorithm. *Scientific Reports*, 15.
  [doi:10.1038/s41598-025-13328-1](https://doi.org/10.1038/s41598-025-13328-1). First and last station,
  load centre. (*Afshari & Arezoo*)
* M. J. Moghaddam, M. R. Soleymani, M. A. Farsi (2015). Sequence planning for stamping operations in
  progressive dies. *Journal of Intelligent Manufacturing*, 26, 347–357.
  [doi:10.1007/s10845-013-0788-0](https://doi.org/10.1007/s10845-013-0788-0).
* M. J. Moghaddam, M. A. Farsi, M. Anoushe (2015). Development of a new method to automatic nesting
  and piloting system design for progressive die. *International Journal of Advanced Manufacturing
  Technology*, 77, 1557–1569. [doi:10.1007/s00170-014-6542-8](https://doi.org/10.1007/s00170-014-6542-8).
* M. Ghatrehnaby, B. Arezoo (2012). Automatic strip layout design in progressive dies. *Journal of
  Intelligent Manufacturing*, 23, 661–677.
  [doi:10.1007/s10845-010-0417-0](https://doi.org/10.1007/s10845-010-0417-0).
* M. A. Farsi, B. Arezoo (2009). Development of a new method to determine bending sequence in
  progressive dies. *International Journal of Advanced Manufacturing Technology*, 43, 52–60.
  [doi:10.1007/s00170-008-1680-5](https://doi.org/10.1007/s00170-008-1680-5).
* S. Kumar, R. Singh (2008). Automation of strip-layout design for sheet metal work on progressive
  die. *Journal of Materials Processing Technology*, 195(1–3), 94–100.
* T. J. Nye (2001). Stamping blank optimal layout and coil slitting widths for single and multiple
  blanks. *Journal of Engineering Materials and Technology*, 123(4), 482–488.
  [doi:10.1115/1.1395020](https://doi.org/10.1115/1.1395020). Raw material can reach 75 % of the total
  cost, which is why the strip is worth optimising.
* T. J. Nye (2000). Stamping strip layout for optimal raw material utilization. *Journal of
  Manufacturing Systems*, 19(4), 239–248.
  [doi:10.1016/S0278-6125(01)80003-0](https://doi.org/10.1016/S0278-6125%2801%2980003-0).
* S. Joshi, M. Sudit (1994). Procedures for solving single-pass strip layout problems. *IIE
  Transactions*, 26(1), 27–37.
  [doi:10.1080/07408179408966582](https://doi.org/10.1080/07408179408966582).

## Price, time and the meeting

* The Fabricator. [Die costing and estimating](https://www.thefabricator.com/thefabricator/article/bending/die-science-die-costing-and-estimating)
  and [estimating die cost](https://www.thefabricator.com/thefabricator/article/bending/die-science-estimating-die-cost):
  what a die price is built from, and why quotes of different shops lie far apart.
* aPriori. [How operations are grouped onto die stations](https://www.apriori.com/Collateral/Documents/English-US/online_help/2019_R2/COST_MODEL_GUIDE/AP_CMG0483How_aPriori_Groups_Operations_onto_Die_Stations.html):
  the cost of a die grows with its stations.
* PMPA. [Check list for part drawings](https://www.pmpa.org/designersguide/designers-guide-check-list-for-part-drawings/):
  the questions a supplier asks before a price is fixed. The "For the meeting" step asks the ones
  that the model cannot answer.

## CO2

Kilograms of CO₂e for one kilogram of metal, as averages. Real values depend on the mill and on the
share of scrap.

| Metal | Value in the app | From |
|---|--:|---|
| Steel | 2.5 | worldsteel (2026), [cold-rolled coil, global average](https://worldsteel.org/wider-sustainability/life-cycle-thinking/lca-eco-profiles-2026-release/global-cold-rolled-coil-construction/) |
| Stainless steel | 3.7 | worldstainless, [CO₂ emissions report](https://worldstainless.org/wp-content/uploads/2025/02/worldstainless_CO2_Emissions_Report.pdf), 50 % scrap; 1.95 with 85 % scrap |
| Aluminium | 10.5 | European Aluminium, [Environmental Profile Report 2024](https://european-aluminium.eu/wp-content/uploads/2025/07/Environmental-Profile-Report_2024-V20.pdf): primary metal used in Europe 10.1, rolling 0.4 |

## Material grades

The grade designations follow these standards. The property values in the app are typical
values for planning, not values quoted from the standards; use mill certificates for real
decisions.

**Data of mills and suppliers** (smallest bending radii, strength, elongation)

* SSAB. [Domex 355MC](https://www.ssab.com/en/brands-and-products/ssab-domex/product-offer/355mc),
  [420MC](https://www.ssab.com/en-gb/brands-and-products/ssab-domex/product-offer/420mc) and
  [500MC](https://www.ssab.com/en-gb/brands-and-products/ssab-domex/product-offer/500mc),
  [Strenx 700MC](https://www.ssab.com/en-gb/brands-and-products/strenx/product-offer/700/mc-d-e),
  [Docol dual-phase grades](https://www.ssab.com/en/brands-and-products/ssab-docol/automotive-steel-grades/dual-phase-steel/1000dp).
* Zapp. [Stainless spring steel strip](https://www.zapp.com/fileadmin/_documents/Downloads/PS/information_data_sheets/Stainless_Spring_Steel_Strip_PS.pdf):
  1.4310 by strength class, bending radii along and across the rolling direction.
* Wieland. [B16, CuSn6](https://www.wieland.com/cn/content/download/9658/file/B16_RP_EN.pdf): strength
  and elongation of the tempers.
* Color Metal. [Minimum bending radius of aluminium](https://color-metal.ro/en/determining-minimum-bending-radius)
  by alloy, temper and thickness.

**Standards**

* EN 10130: cold-rolled low-carbon steels for cold forming (DC01, DC04, DC06).
* EN 10346: continuously hot-dip coated steels (DX51D+Z).
* EN 10149-2: thermomechanically rolled high-strength steels for cold forming (S355MC, S420MC,
  S500MC, S700MC).
* EN 10338: multiphase steels for cold forming (DP600, DP800, DP1000).
* EN 10088-2: stainless steel sheet (1.4301 / 304, 1.4016 / 430).
* EN 10151: stainless steel strip for springs (1.4310).
* EN 485-2: aluminium sheet, mechanical properties (5052-H32, 5754-O, 6061-T6).
* EN 1652: copper and copper alloy sheet (Cu-ETP, CuZn37). EN 1654: strip for springs and connectors
  (CuSn6).
* ASTM B265: titanium strip, sheet and plate (grade 2).
* EN 10131: tolerances on dimensions and shape of cold-rolled flat products. The list of
  standard thicknesses in the app is a typical stockist range.

## Software

* [earcut](https://github.com/mapbox/earcut) 2.2.4 (ISC licence): polygon triangulation in the
  web app.
* [polygon-clipping](https://github.com/mfogel/polygon-clipping) 0.15.7 (MIT licence): polygon
  Boolean operations in the web app.
* [three.js](https://threejs.org) r147 (MIT licence): the 3D views. The web app loads it from a CDN;
  the Windows app has it built in.
* [Inter](https://rsms.me/inter/) (SIL Open Font License): the typeface of the Windows app.
* [go-webview2](https://github.com/wailsapp/go-webview2) (MIT licence) and
  [golang.org/x/sys](https://pkg.go.dev/golang.org/x/sys) (BSD licence): the window of the Windows
  app.
* [NumPy](https://numpy.org), [Shapely](https://shapely.readthedocs.io) (GEOS) and
  [Matplotlib](https://matplotlib.org): the Python package and the notebooks.
* [occt-import-js](https://github.com/kovacsv/occt-import-js) (OpenCascade compiled to
  WebAssembly) and [CadQuery](https://github.com/CadQuery/cadquery): used only in development, to
  check the meshing and the STEP files against OpenCascade, and to make the sample parts.
