# Research and sources

The checker combines public design-for-manufacturing guidelines with textbook sheet metal
forming models. This page lists every source the rules and models rest on, grouped by what
they are used for. [method.md](method.md) shows where each relation is used, and
[design-rules.md](design-rules.md) gives the source of every rule.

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
  handbooks such as the one below.
* Schuler GmbH (1998). *Metal Forming Handbook.* Springer. Draw stages, redraw ratios, press
  and die types, progressive and transfer dies.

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
* [three.js](https://threejs.org) r147 (MIT licence): the 3D view, loaded from a CDN.
* [NumPy](https://numpy.org), [Shapely](https://shapely.readthedocs.io) (GEOS) and
  [Matplotlib](https://matplotlib.org): the Python package and the notebooks.
* [occt-import-js](https://github.com/kovacsv/occt-import-js) (OpenCascade compiled to
  WebAssembly): used only in development, to check the meshing against OpenCascade.
