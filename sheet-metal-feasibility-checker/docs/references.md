# Research and sources

The checker combines public design-for-manufacturing guidelines with textbook sheet metal
forming models. This page lists every source the rules and models rest on, grouped by what
they are used for. [method.md](method.md) shows where each relation is used,
[design-rules.md](design-rules.md) gives the source of every design rule, and
[strip-and-die.md](strip-and-die.md#12-every-rule-and-its-source) that of every rule for the strip
and the die.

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

## Bending, unfolding and springback

* DIN 6935:2011-10. *Cold bending of flat rolled steel products.* Beuth, Berlin. The K-factor
  relation `K = (0.65 + 0.5 · lg(R/t)) / 2` used for the bend allowance.
* J. Datsko, C. T. Yang (1960). Correlation of bendability of materials with their tensile
  properties. *Journal of Engineering for Industry*, 82(4), 309–313.
  [doi:10.1115/1.3664236](https://doi.org/10.1115/1.3664236). Minimum bend radius
  `Rmin/t = 50/RA − 1`.
* S. Kalpakjian, S. R. Schmid. *Manufacturing Engineering and Technology.* Pearson. Springback
  relation `Ri/Rf = 4x³ − 3x + 1`, bending force, deep-drawing force, the role of the grain
  direction in bending.
* F. J. Gardiner (1957). The springback of metals. *Transactions of the ASME*, 79, 1–9. The
  origin of the springback relation above, as cited in the textbooks.
* S. Benson. Articles on press brake bending in *The Fabricator*: the minimum flange of about
  70 % of the V-die opening
  ([press brake bending tips … minimum flange lengths](https://www.thefabricator.com/article/bending/press-brake-bending-tips-for-forming-tapered-bends-and-determining-minimum-flange-lengths))
  and the air-formed inside radius as a share of the die opening, about 16 % for mild steel and
  20–22 % for stainless
  ([how to predict an air-formed inside bend radius](https://www.thefabricator.com/article/bending/how-to-predict-an-air-formed-inside-bend-radius-with-precision)).

## Design-for-manufacturing guidelines

* Protolabs. [Sheet metal fabrication design guidelines](https://protolabs.com/services/sheet-metal-fabrication/design-guidelines):
  flange at least 4 t, hole diameter at least t, hole-to-edge spacing, notches and tabs, one
  bend radius for all bends.
* *The Fabricator.* [Design tips for sheet metal: bend relief, small holes, hole distortion near bends and minimum flange widths](https://www.thefabricator.com/article/bending/design-tips-for-sheet-metal-bend-relief-small-holes-hole-distortion-near-bends-and-minimum-flange-widths):
  punched holes at least t, hole edges at least 2 t from the start of the bend radius, bend
  relief at least t + R long, flanges at least 4 t.
* G. Boothroyd, P. Dewhurst, W. A. Knight (2010). *Product Design for Manufacture and
  Assembly*, 3rd ed. CRC Press. ISBN 978-1-4200-8927-1. Sheet metal cost structure: material,
  press time, tooling amortised over the production volume.
* Common practice used where no single source states it: holes and webs at least 1 t,
  preferably 2 t from edges and from each other; slots and cut-outs 2.5 t + R from a bend; webs
  and tabs at least 1–1.5 t; one standard sheet gauge and standard punch sizes.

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

## Deep drawing

* W. F. Hosford, R. M. Caddell (2011). *Metal Forming: Mechanics and Metallurgy*, 4th ed.
  Cambridge University Press. ISBN 978-1-107-00452-8. The limiting draw ratio from r̄,
  `LDR = exp(0.74 · √((1 + r̄)/2))`, earing and planar anisotropy.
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

## Material grades

The grade designations follow these standards. The property values in the app are typical
values for planning, not values quoted from the standards; use mill certificates for real
decisions.

* EN 10130: cold-rolled low-carbon steels for cold forming (DC01, DC04, DC06).
* EN 10346: continuously hot-dip coated steels (DX51D+Z).
* EN 10149-2: thermomechanically rolled high-strength steels for cold forming (S355MC).
* EN 10338: multiphase steels for cold forming (dual-phase grades such as DP600).
* EN 10088-2: stainless steel sheet (1.4301 / 304, 1.4016 / 430).
* EN 485-2: aluminium sheet, mechanical properties (5052-H32, 5754-O, 6061-T6).
* EN 1652: copper and copper alloy sheet (Cu-ETP, CuZn37).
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
