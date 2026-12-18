# Method, validation and limits

This document describes what Shear Cutting FEM Lab computes and how far the results can be trusted.
The same text, with the live validation table, is in the **Method** section of the simulator.

- [1. Finite-element model of the cut](#1-finite-element-model-of-the-cut)
- [2. Material model](#2-material-model)
- [3. Ductile fracture](#3-ductile-fracture)
- [4. Tools, contact and edge profiles](#4-tools-contact-and-edge-profiles)
- [5. Results measured on the cut](#5-results-measured-on-the-cut)
- [6. Tool stress and chipping](#6-tool-stress-and-chipping)
- [7. Tool wear and life](#7-tool-wear-and-life)
- [8. Production life and cost](#8-production-life-and-cost)
- [9. Validation runs](#9-validation-runs)
- [10. Limits](#10-limits)
- [11. 3D model of shaped punches](#11-3d-model-of-shaped-punches)
- [12. References](#12-references)

## 1. Finite-element model of the cut

| Item | Choice |
|---|---|
| Geometry | 2D: axisymmetric (round hole, punch diameter *d*) or plane strain (long straight cut) |
| Elements | Crossed linear triangles; at least five columns across the clearance gap; graded mesh away from the cut |
| Locking | Nodally averaged volumetric strain rate (average nodal pressure, after Bonet and Burton 1998) |
| Formulation | Explicit dynamic, updated Lagrangian, Jaumann stress rate, radial return with Newton iteration |
| Quasi-static control | Variable mass scaling (1/16 of the mass while the elastic–plastic onset passes, full mass from 9 % of *t*), an initial quasi-static velocity field in the slug, light damping of rigid-body motion far from the cut; every run reports the kinetic to internal energy ratio |
| Time | Scaled to the real punch speed for strain rate and heat conduction |
| Mesh quality | Selective mass scaling and deletion of elements distorted below 1/7.5 of the target size |

Mesh densities: *Fast* (16 rows through the thickness, 3000 steps), *Standard* (22 rows, 4500 steps), *Fine* (30 rows, 6500 steps).

## 2. Material model

J2 plasticity with mixed Swift–Voce hardening fitted to the tensile data:

```
σ_y(ε) = (1 − α) · K (ε0 + ε)^n  +  α · (σ0 + Q (1 − e^(−β ε)))
```

The Swift and Voce parts are fitted to Rp0.2, Rm and the uniform elongation Ag through the Considère condition
(dσ/dε = σ at ε = ln(1 + Ag)); α = 0.5 unless set. Strain rate and temperature act multiplicatively
(Johnson–Cook form):

```
σ = σ_y(ε) · (1 + C ln(ε̇/ε̇0)) · (1 − T*^m),   ε̇0 = 1e-3 s⁻¹,  m = 1.1,  T* = (T − 20 °C)/(Tm − 20 °C)
```

Plastic work turns into heat with a Taylor–Quinney factor of 0.9; heat conducts on the reference mesh.

The library holds 19 sheet grades: six AHSS with measured data (Frómeta et al. 2021) and typical values inside the
VDA 239-100 / EN ranges for the rest. A custom material needs Rp0.2, Rm, Ag, A80 and the true fracture strain.

## 3. Ductile fracture

Normalised Cockcroft–Latham criterion with the true fracture strain of the sheet (from the fracture area of a
tensile test) as the only parameter, no tuning factor:

```
D = (1/ε_f) ∫ max(σ1, 0)/σ_eq dε_p ,   element deleted at D = 1,   ε_f = ln(A0/Af)
```

Deleted elements release their nodes at crack tips (node splitting), so cracks open as real surfaces.

## 4. Tools, contact and edge profiles

Punch, die and stripper are rigid. Each cutting edge is a control polygon whose corners are rounded with their own
radii, then extended by the face and the flank:

| Edge type | Parameters |
|---|---|
| Sharp | 5 µm corner radius (smallest resolved) |
| Radius | radius *r* |
| Chamfer | length, angle to the face, corner radius |
| Double chamfer | two facets (length, angle), corner radius |
| Drawn | any points (*a*, *b*, *r*): distance from the flank line, from the face line, corner radius |
| Behind the edge | straight land with relief angle (die opening or punch back taper), concave face angle (punch) |

Contact is kinematic with Coulomb friction (μ from the lubricant times the coating factor) against this exact outline.

## 5. Results measured on the cut

- **Force–stroke curve**, peak force, stroke at separation, cutting work, stripping force from the residual clamping.
- **Cut-edge zones**: the ordered boundary of each piece (hole and slug) is followed from the surface into the edge.
  Rollover ends where the edge first runs steeper than 60°, measured against a local line of the surface beyond it,
  so sheet bending and slug dishing do not count as rollover. Burnish is the punch penetration at macro-crack onset
  (crack area ≈ 0.08 *t* × element size) minus the rollover; fracture is the rest. The fracture-surface angle is a
  regression through the fracture zone.
- **Burr**: the FE mesh cannot resolve burrs smaller than about one element (20–90 µm). The burr on the part is
  therefore taken from the edge-rounding model of section 7; the FE burr is reported for comparison.

## 6. Tool stress and chipping

A separate linear-elastic FE of the punch or die tip (meshed uniformly over the whole edge zone, graded outside) is
loaded with the contact tractions averaged over the interval around peak force. Screening:

```
plastic deformation:   σvM,max / Rc0.2
chipping (Kitagawa–Takahashi):   Δσ_th = ΔK_th / (0.73 √(π a)),  capped at 0.6 Rc0.2,   index = σ1,max / Δσ_th
```

with the carbide size *a* and threshold ΔK_th of each tool steel. Brittle grades (K_IC < 18 MPa√m) are flagged for
sheet of 780 MPa and above because of breakthrough shock.

## 7. Tool wear and life

**Wear work.** Contact force times the net slip of each contacting node over short intervals (about 1/60 of the
stroke) is binned along the tool profile, spread over the node's tributary length. Using net slip filters numerical
oscillation of nodes along the tool surface.

**Archard's law**, wear depth per stroke at position *s* along the profile:

```
h(s) = (K / H) · w(s),   w = wear work per unit area [N/mm],   K = K_base · k_lub · k_cal
```

Coatings wear first at K_c/H_c until worn through, then the substrate at K/H_s.

**Constant-rate estimate** (every simulation): strokes until the deepest point reaches the wear limit.

**Wear-evolution study** (tool-life section, six FE runs):

1. Simulate with new tools; compute w(s) on punch and die (fine bins of one third of an element).
2. Move every profile point inward by Δh(s) = Δd · w(s)/w_max (Δd sets the step of the leading point); take the
   inner envelope of the moved outline seen from a point inside the tool, resample and smooth lightly.
3. Simulate again with the worn outlines on the same mesh; repeat to five wear states (12, 28, 48, 72, 100 % of the
   simulated wear depth, default 0.06 *t*). The wear distribution is averaged with the previous state (0.6 / 0.4) to
   damp single-state spikes.
4. Map wear depth to strokes for any tool steel and coating: ΔN = Δd / ((K/H) · w_max) per interval.

**Edge rounding** of a worn edge is the radius of the round edge that sets the cutting edge back by the same amount
from the corner of the worn face and flank lines: r_eq = recession / (√2 − 1). It equals *r* for a round edge and is
not changed by a uniform offset of face and flank.

**Burr model.** The final crack runs out at the tool edge next to each burr, so the die edge forms the burr on the
hole and the punch edge the burr on the blank:

```
burr on the part = k_b · r_eq(edge that forms it),   k_b = 1 by default; calibrate with one measured burr
```

**Life criteria.** A regrind interval ends when the burr on the part reaches its limit (default 10 % of *t*) or the
deepest wear reaches the wear limit (default 30 µm), whichever comes first; beyond the simulated range the last
interval is extrapolated linearly (at most three times the range).

## 8. Production life and cost

```
removal per regrind = flank-wear height at the regrind + extra (default 0.05 mm)
regrinds            = floor(allowance / removal)              (punch and die separately)
strokes until replacement = strokes per regrind × (regrinds + 1)
production hours    = strokes / (strokes per minute × 60 × OEE)
cost per 1000 parts = 1000 / parts per stroke × (punch price / punch life + die price / die life
                      + (regrind cost + downtime × hour rate) / strokes per regrind)
```

## 9. Validation runs

Node.js runs of this solver version (`tests/js/validate.js`), standard mesh unless noted.

| Check | Expected | Result |
|---|---|---|
| Ideal-plastic cut (plane strain, 10 % clearance) | F/(σy·t) ≈ 0.58 (pure shear) plus a clearance effect | 0.65 at 3 % stroke, 0.64 at 10 %, 0.62 at 20 % |
| Mesh convergence, DP980 1.5 mm, 10 % | Force, crack onset and zones independent of mesh | 3008 el.: F 0.84·Rm·L·t, separation 26 %, burnish 22 % · 4664 el.: 0.82, 25 %, 21 % · 7080 el.: 0.83, 24 %, 20 % |
| Force coefficient F/(Rm·L·t) vs strength | Falls with tensile strength (Pu et al. 2018); handbook 0.8 | DC04 1.15 · DP780 0.94 · DP980 0.82 · MS1500 0.73 |
| Cut-edge zones vs strength | Mild steel at small clearance 40–60 % burnish; 980 MPa DP small burnish, large fracture (Mori 2020) | DC04 6 %: R/B/F 6/49/45 % · DP980 12 %: 3/22/75 % · MS1500 12 %: 2/21/77 % |
| Clearance effect, DP980 | Force falls by a few % (Uddeholm: 3–5 %); rollover grows with clearance | 6 %: rollover 2 %, F 0.86 · 12 %: 3 %, 0.83 · 18 %: 7 %, 0.80 |
| Punch edge rounding, DP980 | Rounded edges cut the tensile stress that starts chipping (Mori 2020) | r 0.01 mm: σvM 2133, σ1 451 MPa · r 0.05: 2149, 17 MPa · r 0.15: 1689, 40 MPa |
| Quasi-static check | Kinetic / internal energy below 5 % | 2.5 %; peak shear-zone temperature 176 °C at 100 mm/s |
| Chamfered punch, DP980 | Force rises slightly; peak stress set by the chamfer corner radii | R 0.03: σvM 2004 MPa, F 0.82 · chamfer 0.15×45°: 2268 MPa, 0.86 · chamfer 0.3×45°: 1492 MPa, 0.87 |
| Wear evolution, DP980 1.5 mm, 10 % | Wear concentrates at the edge on face and flank and rounds it (Falconnet 2012, Hambli 2001) | punch r_eq 20 → 27 → 57 → 73 → 78 → 88 µm, die 30 → 122 µm at 44 / 49 µm wear depth; peak force +4.6 % |

## 10. Limits

1. 2D model: exact for round holes (axisymmetric) and long straight cuts (plane strain). Shaped punches and corners
   are covered by the 3D model (section 11), which is coarser; real shear angles are 3D too, and the shear-angle curve
   is a sectional superposition of the 2D result.
2. Ductile fracture uses element deletion: force, crack onset and burnish converge with mesh refinement. Zone heights
   move in steps of one element height, and burrs smaller than about one element are not resolved, so the burr on the
   part comes from the edge-rounding model (calibrate k_b with one measured burr).
3. Wear evolution: the FE contact resolves the edge at the element size (about 0.02 *t* across the gap), which spreads
   the wear peak; edge rounding is mesh dependent (about 20–30 % between Standard and Fine). Stripping wear enters only
   through the residual clamping force after separation; wear is assumed uniform around the circumference.
4. Material data are typical values inside the standard ranges unless marked measured; the true fracture strain is
   estimated for typical grades. For quantitative work, enter your coil's tensile data.
5. For very ductile mild steels the force coefficient lies above the 0.8 handbook value and separation needs a long
   stroke; the model is best supported for AHSS of 780–1600 MPa.
6. Tools are rigid during the cut; tool stresses come from a one-way elastic analysis at peak force. Press and tool
   deflection and breakthrough shock are not simulated.
7. Tool life uses Archard's law with assumed wear coefficients and hardness only: compare designs on the same basis
   and calibrate absolute life with one observed regrind interval (calibration factor in the Tooling section or
   `calibration=` in Python). The chipping index is a screening value, not a fatigue-life prediction.
8. Zinc or AlSi coatings on the sheet are not modelled; they mainly change friction, galling and abrasive wear.
9. Quasi-static explicit dynamics with mass scaling; strain rate and heating are evaluated at the real punch speed.

## 11. 3D model of shaped punches

A true 3D finite-element model for rectangle, square, slot and round punches (`src/solver3d.js`, section *Shaped punch
in 3D* of the simulator, `Lab.simulate_3d` in Python). It uses the material law (section 2), the fracture criterion
(section 3) and the edge profiles (section 4) of the 2D model.

| Item | Choice |
|---|---|
| Punch outline | Rounded rectangle with half sizes *A*, *B* and corner radius *r* (square: *A* = *B*; slot: *r* = *B*; round: *A* = *B* = *r*). Die opening = outline offset by the clearance (corner radius *r* + *c*) |
| Model region | One quarter of the punch, with two symmetry planes. A straight side longer than 2.5 *t* is cut off 2.5 *t* from the corner on a plane-strain plane (no tangential motion), which is exact where the straight cut is already plane strain |
| Mesh | A band of hexahedra that follows the outline: across the cut line graded exactly as the 2D section (at least four columns over the clearance gap, from about 1 *t*–3 *t* inside the punch edge to *c* + 2.5 *t* outside), uniform rows through the thickness, along the outline graded from the corner. Each hexahedron is split into six tetrahedra |
| Elements | Linear tetrahedra with nodally averaged volumetric strain rate (average nodal pressure, Bonet and Burton 1998), the 3D form of the 2D element; Jaumann rate, radial return with Newton iteration |
| Tools | The 2D punch, die and stripper profiles swept along the outline; kinematic contact with Coulomb friction in 3D (normal from the profile and the outline, friction against the full tangential slip) |
| Fracture | Normalised Cockcroft–Latham with the true fracture strain; maximum principal stress from the 3D stress tensor; element deletion (no node splitting) |
| Heat | Adiabatic heating with thermal softening (no conduction); isothermal below 5 mm/s |
| Time | As the 2D model, with the mass scaling capped (Fast 20 000, Standard 15 000, Fine 12 000) so that the kinetic energy stays below about 5 % of the internal energy |
| Quality | Fast: 8 rows through *t*, station spacing 2 elements at the corner; Standard: 10 rows, 1.6; Fine: 14 rows, 1.3 |

**Whole-punch force.** F = 4 · (F_quarter + f₁ · ΔL₁ + f₃ · ΔL₃), where ΔL are the straight lengths cut off the model
and f the force per mm measured on the two stations next to each cut-off plane.

**Along the cut line.** At each station of the mesh: the punch force per mm at peak force; the **rollover** as the
depression of the top surface of the strip at the hole wall; the **burnish** as the stroke at which that station is cut
through (the layer of elements no longer connects strip and slug) minus the rollover, the same relation the 2D model
shows (sheared height ≈ penetration until the crack runs through); the **fracture** zone as the rest of the thickness.
Straight-side values are averaged over the straight stations, corner values over the middle half of the arc. The burr
comes from the edge-rounding model of section 5.

**Validation** (`tests/js/validate3d.js`, DP980 1.5 mm, 10 % clearance, R 0.02 mm punch, R 0.03 mm die; 3D Standard
against 2D Standard):

| Check | 2D | 3D |
|---|---|---|
| Round Ø10 mm: force coefficient F/(Rm·L·t) | 0.86 | 0.80 |
| Round Ø10 mm: rollover / burnish (% of *t*) | 4 / 19 | 3 / 28 |
| Round Ø10 mm: separation stroke (% of *t*) | 24 | 31 |
| Rectangle 20 × 12 mm, R 1.5 mm: straight-side force per mm / (Rm·t) against plane strain | 0.85 | 0.81 |
| Same: straight-side rollover / burnish (% of *t*) against plane strain | 4 / 20 | 4 / 23 |
| Round punch: force per mm around the quarter | uniform | within 1 % |

Corner against straight side, rectangle 20 × 12 mm (3D Standard):

| Corner radius | Force per mm | Rollover | Burnish | Run time, tetrahedra |
|---|---|---|---|---|
| 0.75 mm (0.5 *t*) | 1.00 × | 0.15 × | 1.29 × | 52 s, 37 800 |
| 1.5 mm (1 *t*) | 0.98 × | 0.24 × | 1.30 × | 60 s, 48 360 |
| 3 mm (2 *t*) | 0.98 × | 0.46 × | 1.23 × | 45 s, 65 100 |

The 3D model reproduces the axisymmetric and plane-strain force within 4–7 % (lower) and the rollover within one
element. With linear tetrahedra and element deletion on a coarser mesh it separates later than the 2D model, so the
burnish is 3–9 % of *t* higher: read 3D zone heights as **differences between corner and straight side**, and take
absolute zone heights from the 2D model. In the corners of a hole the strip surrounds the cut by more than 180°, which
constrains the bending: rollover falls to a fraction of the straight-side value, the more the tighter the corner, and
the sheared zone grows. The blank or slug shows the opposite at its convex corners.

**Limits of the 3D model.** Coarser than the 2D model (8–14 rows through *t*); fracture by element deletion without
node splitting; adiabatic heating; zone heights from the stroke at which each station is cut through; the slug is
modelled only 1–3 *t* inside the punch edge (in-plane fixed there); straight sides are plane strain beyond 2.5 *t* from
the corner; no shear angle on the punch face. Tool life, tool stress and the optimisation study use the 2D model.

## 12. References

- Archard J.F. (1953). Contact and rubbing of flat surfaces. *J. Appl. Phys.* 24, 981–988.
- Bonet J., Burton A.J. (1998). A simple average nodal pressure tetrahedral element for incompressible and nearly incompressible dynamic explicit applications. *Commun. Numer. Methods Eng.* 14, 437–449.
- Casellas D. et al. Fracture mechanisms of cold-work tool steels. https://core.ac.uk/download/81581439.pdf
- Cockcroft M.G., Latham D.J. (1968). Ductility and the workability of metals. *J. Inst. Metals* 96, 33–39.
- Falconnet E., Makich H., Chambert J., Monteil G., Picart P. (2012). Numerical and experimental analyses of punch wear in the blanking of copper alloy thin sheet. *Wear* 296, 598–606.
- Frómeta D., Lara A., Grifé L., et al. (2021). Fracture resistance of advanced high-strength steel sheets for automotive applications. *Metall. Mater. Trans. A* 52, 840–856. https://doi.org/10.1007/s11661-020-06119-y
- Hambli R. (2001). Blanking tool wear modeling using the finite element method. *Int. J. Mach. Tools Manuf.* 41(12), 1815–1829.
- Johnson G.R., Cook W.H. (1983). A constitutive model and data for metals subjected to large strains, high strain rates and high temperatures. *Proc. 7th Int. Symp. Ballistics*, 541–547.
- Kitagawa H., Takahashi S. (1976). Applicability of fracture mechanics to very small cracks or the cracks in the early stage. *Proc. 2nd Int. Conf. Mech. Behavior of Materials*, 627–631.
- Levy B.S., Van Tyne C.J. (2012). Review of the shearing process for sheet steels and its effect on sheared-edge stretching. *J. Mater. Eng. Perform.* 21, 1205–1213. https://doi.org/10.1007/s11665-011-9997-x
- Mori K. (2020). Review of shearing processes of high strength steel sheets. *J. Manuf. Mater. Process.* 4(2), 54. https://doi.org/10.3390/jmmp4020054
- Mussa A., Krakhmalev P., Şelte A., Bergström J. (2020). Development of a new PM tool steel for optimization of cold working of AHSS. *Metals* 10, 1326. https://doi.org/10.3390/met10101326
- Nothhaft K., Suh J., Golle M., Picas I., Casellas D., Volk W. (2012). Shear cutting of press hardened steel: influence of punch chamfer on process forces, tool stresses and sheared edge qualities. *Prod. Eng. Res. Devel.* 6, 413–420. https://doi.org/10.1007/s11740-012-0404-8
- Pu C., Zhou D., Makrygiannis P., Wu W., et al. (2018). A comprehensive study of hole punching force for AHSS. SAE Technical Paper 2018-01-0802. https://doi.org/10.4271/2018-01-0802
- Uddeholm (2024). Tooling solutions for advanced high strength steels. Technical brochure.
- VDA 239-100 (2016). Sheet steel for cold forming. Verband der Automobilindustrie.

Material data sheets (voestalpine, SSAB, EN 10149-2, Uddeholm Sverker 21) and industry articles used for the
clearance guidance are listed with links in the simulator's reference list.
