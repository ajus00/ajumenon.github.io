/* Validation runs of this solver version (Node, standard mesh unless noted) */
window.VALIDATION = [
 [
  "Ideal-plastic cut (plane strain, 10 % clearance)",
  "F/(σy·t) ≈ 0.58 (pure shear) plus a clearance effect",
  "F/(σy·t) = 0.65 at 3 % stroke, 0.64 at 10 %, 0.62 at 20 %"
 ],
 [
  "Mesh convergence, DP980 1.5 mm, 10 %",
  "Force, crack onset and zones independent of mesh",
  "3008 el.: F 0.84·Rm·L·t, separation 26 %, burnish 22 % · 4664 el.: F 0.82·Rm·L·t, separation 25 %, burnish 21 % · 7080 el.: F 0.83·Rm·L·t, separation 24 %, burnish 20 %"
 ],
 [
  "Punching force coefficient F/(Rm·L·t) vs strength",
  "Falls with tensile strength (Pu et al. 2018); handbook 0.8",
  "DC04 1.15 · DP780 0.94 · DP980 0.82 · MS1500 0.73"
 ],
 [
  "Cut-edge zones vs strength",
  "Mild steel at small clearance 40–60 % burnish; 980 MPa DP small burnish, large fracture (Mori 2020)",
  "DC04 6 %: R/B/F 6/49/45 % · DP980 12 %: R/B/F 3/22/75 % · MS1500 12 %: R/B/F 2/21/77 %"
 ],
 [
  "Clearance effect, DP980",
  "Force falls by only a few % (Uddeholm: 3–5 %); rollover grows with clearance in experiments",
  "6 %: rollover 2 %, F 0.86 · 12 %: rollover 3 %, F 0.83 · 18 %: rollover 7 %, F 0.80. Both trends match: force falls slightly and rollover grows with clearance."
 ],
 [
  "Punch edge rounding, DP980",
  "Rounded edges cut the tensile stress that starts chipping; punches hardly chip (Mori 2020)",
  "r 0.01 mm: σvM 2133, σ₁ 451 MPa · r 0.05 mm: σvM 2149, σ₁ 17 MPa · r 0.15 mm: σvM 1689, σ₁ 40 MPa"
 ],
 [
  "Quasi-static check (standard mesh)",
  "Kinetic / internal energy below 5 %",
  "2.5 %; peak shear-zone temperature 176 °C at 100 mm/s"
 ],
 [
  "Chamfered punch, DP980",
  "Force rises slightly with a chamfer; the peak stress is set by the chamfer corner radii: a large chamfer spreads the load, a small one with tight corners can concentrate it",
  "R 0.03: σvM 2004 MPa, F 0.82 · chamfer 0.15×45°: σvM 2268 MPa, F 0.86 · chamfer 0.3×45°: σvM 1492 MPa, F 0.87"
 ],
 [
  "Wear evolution, DP980 1.5 mm, 10 %",
  "Wear concentrates at the cutting edge on face and flank and rounds it; burr height grows with the edge radius (Falconnet 2012, Hambli 2001)",
  "punch r_eq 20 → 27 → 57 → 73 → 78 → 88 µm, die 30 → 122 µm at 44 / 49 µm wear depth; punch flank wear 413 µm high; peak force 4.6 %"
 ]
];
window.LIMITS = [
 "2D model: exact for round holes (axisymmetric) and long straight cuts (plane strain). Shaped punches, corners and real shear angles are 3D; the shear-angle curve is a sectional superposition of the 2D result.",
 "Ductile fracture uses element deletion: force, crack onset and burnish converge with mesh refinement (see table). Zone heights move in steps of one element height, and burrs smaller than about one element are not resolved, so the burr on the part comes from the edge-rounding model (burr factor k_b, default 1, calibrate with one measured burr).",
 "Wear evolution: the FE contact resolves the edge at the element size (about 0.02 t across the gap), which spreads the wear peak; edge rounding is therefore a lower bound on fine features and mesh dependent (about 20–30 % between Standard and Fine). Stripping wear is included only through the residual clamping force after separation, and wear is assumed uniform around the circumference.",
 "Material data are typical values inside the standard ranges unless marked measured; the true fracture strain is estimated for typical grades. For quantitative work, enter your coil's tensile data (custom material).",
 "For very ductile mild steels the force coefficient lies above the 0.8 handbook value and separation needs a long stroke; the model is best supported for AHSS of 780–1600 MPa.",
 "Tools are rigid during the cut; tool stresses come from a one-way elastic analysis at peak force. Press and tool deflection and breakthrough shock are not simulated.",
 "Tool life uses Archard's law with assumed wear coefficients: compare designs on the same basis and calibrate the absolute life with one observed regrind interval. The chipping index is a screening value, not a fatigue-life prediction. Production life and cost use your allowances and prices; the defaults are examples.",
 "Zinc or AlSi coatings on the sheet are not modelled; they mainly change friction, galling and abrasive wear.",
 "Quasi-static explicit dynamics with mass scaling; strain-rate and heating effects are evaluated at the real punch speed you enter."
];
