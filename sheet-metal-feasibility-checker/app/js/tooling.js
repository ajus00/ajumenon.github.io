// Tool design rules. Every number the strip layout and the die set use comes from here, together with
// the formula, the reason and the source, so the app can show how each answer was reached.
import * as Mt from './materials.js';
import { figure as f } from './words.js';
import { OWN, lim, most } from './limits.js';

export const KIND = { standard: 'International standard', company: 'Company standard', textbook: 'Textbook or course notes', paper: 'Research paper or thesis', catalogue: 'Supplier catalogue', physics: 'Calculated from the physics', own: 'Rule of this app', shop: OWN };
// t is the short name next to a rule, full the entry in the list of sources
export const TSRC = {
  course: { k: 'textbook', t: 'Press tool design notes, Sathyabama University (Unit 4)', u: 'https://www.sathyabama.ac.in/sites/default/files/course-material/2020-10/UNIT%204_20.pdf' },
  lecture: { k: 'textbook', t: 'Punch and die design, lecture notes', u: 'https://www.slideshare.net/slideshow/punch-and-die-design1pptx/259185496' },
  bolj: { k: 'paper', t: 'Jundi & Alaiwi (2024)', full: 'Jundi & Alaiwi (2024), Design and analysis of compound die to produce L-shape product with 3 holes, Math. Model. Eng. Probl. 11(5)', u: 'https://doi.org/10.18280/mmep.110513' },
  ming: { k: 'textbook', t: '4Ming forming handbook, cutting', full: '4Ming forming handbook, cutting: forces, stripping, clearance, stress and buckling of punches', u: 'https://4ming.de/en/forming-handbook/cutting' },
  mingr: { k: 'textbook', t: '4Ming forming handbook, die radius', full: '4Ming forming handbook, die radius in deep drawing', u: 'https://4ming.de/en/forming-handbook/optimal-die-plate-radius/' },
  siebel: { k: 'paper', t: 'Siebel, in Rančić et al. (2006)', full: 'Siebel’s blank holder pressure, in Rančić, Janković & Stoiljković (2006), J. Technology of Plasticity 31', u: 'https://atm-journal.uns.ac.rs/index.php/atm/article/view/jtp.2006.31.1-2.8' },
  kalp: { k: 'textbook', t: 'Kalpakjian & Schmid, Manufacturing Engineering and Technology', u: '' },
  misumi: { k: 'catalogue', t: 'MISUMI press die technical data, pp. 1083–1086', u: 'https://th.misumi-ec.com/en/pdf/tech/press/en/p1083-1086.pdf' },
  springs: { k: 'catalogue', t: 'HPC Europe, die springs to ISO 10243, medium load', u: 'https://shop.hpceurope.com/pdf/gb/R204.pdf' },
  steinel: { k: 'catalogue', t: 'STEINEL die springs to ISO 10243, heavy and extra heavy load', u: 'https://www.slideshare.net/slideshow/steinel-normalienspringsen/52231538' },
  gsv: { k: 'catalogue', t: 'MISUMI nitrogen gas springs, GSV series', u: 'https://us.misumi-ec.com/pdf/press/us_13e_pr0005.pdf' },
  strack: { k: 'catalogue', t: 'STRACK gas springs SN2875: filling pressure 50 to 150 bar', u: 'https://www.strack.de/media/bf/dc/36/1713561546/SN2875-1500.pdf' },
  dadco: { k: 'catalogue', t: 'DADCO gas spring lifter for progressive dies, strokes 25 to 125 mm (The Fabricator)', u: 'https://www.thefabricator.com/thefabricator/product/bending/die-lifter-has-up-to-450-lbs-force-on-contact' },
  iso8020: { k: 'standard', t: 'ISO 8020, punches with cylindrical head', u: 'https://cdn.standards.iteh.ai/samples/32057/2425f8d809a64ba5bd2d218c97a783ff/ISO-8020-2002.pdf' },
  iso: { k: 'standard', t: 'ISO 4762 screws, ISO 8734 dowels, ISO 7379 shoulder screws, ISO 273 clearance holes', u: '' },
  adient: { k: 'company', t: 'Johnson Controls, now Adient: stamping die standard, 2012', u: 'https://www.adient.com/wp-content/uploads/2021/11/AE_Metals-Stamping-Global_2012.pdf' },
  mursix: { k: 'company', t: 'Mursix die design standard, 2018', u: 'https://docs.marketpath.com/3f2ae714-828e-4d6c-a56f-dc41a01f37f8/document/6f174f5b-e1b3-4f43-be4a-a6090decea80/mursixdiedesignstandards1.pdf' },
  naranje: { k: 'paper', t: 'Naranje & Kumar (2012)', full: 'Naranje & Kumar (2012), A knowledge based system for selection of components of deep drawing die, Am. J. Intell. Syst. 2(2)', u: 'https://doi.org/10.5923/j.ajis.20120202.01' },
  yang: { k: 'paper', t: 'Yang & Hinduja (2023)', full: 'Yang & Hinduja (2023), Sequence planning of sheet metal parts manufactured using progressive dies, Int. J. Adv. Manuf. Technol. 124', u: 'https://doi.org/10.1007/s00170-022-10389-8' },
  afshari: { k: 'paper', t: 'Afshari & Arezoo (2025)', full: 'Afshari & Arezoo (2025), Automatic strip layout design in progressive dies using the grouping genetic algorithm, Scientific Reports', u: 'https://doi.org/10.1038/s41598-025-13328-1' },
  ktu: { k: 'paper', t: 'Leonavičius (2021)', full: 'Leonavičius (2021), Case analysis and modernization of progressive die, master’s thesis, Kaunas University of Technology', u: 'https://epubl.ktu.edu/object/elaba:95657961' },
  ijert: { k: 'paper', t: 'Mastanamma et al. (2012)', full: 'Mastanamma, Prasada Rao & Venkateswara Rao (2012), Design and analysis of progressive tool, IJERT 1(6)', u: 'https://doi.org/10.17577/IJERTV1IS6067' },
  aida: { k: 'catalogue', t: 'AIDA NC1 gap frame presses, maker’s data', u: 'https://www.aida-global.com/mechanical-presses/single-point-gap-frame-stamping-press-nc1' },
  slugs: { k: 'textbook', t: 'The Fabricator, Die Basics 101: slug pulling', full: 'The Fabricator, Die Basics 101: resolving slug pulling problems', u: 'https://www.thefabricator.com/article/stamping/die-basics-101-resolving-slug-pulling-problems' },
  slugpin: { k: 'textbook', t: 'The Fabricator, methods of slug control', full: 'The Fabricator, Ask the stamping expert: which method of slug control is best', u: 'https://www.thefabricator.com/article/stamping/ask-the-stamping-expert-which-method-of-slug-control-is-best-' },
  ganter: { k: 'catalogue', t: 'Ganter, spring plungers GN 616', u: 'https://www.ganternorm.com/en/products/3.1-Indexing-locking-blocking-with-pins-and-ball-shaped-elements/Spring-plungers/GN-616-Spring-Plungers-Steel-Bolt-Steel-Plastic' },
  diemaking: { k: 'textbook', t: 'The Fabricator, diemaking from concept to reality', full: 'The Fabricator, Dievestigation: diemaking from concept to reality', u: 'https://www.thefabricator.com/thefabricator/article/bending/dievestigation-diemaking-from-concept-to-reality' },
  progflight: { k: 'textbook', t: 'The Fabricator, flight of a complex progressive stamping', full: 'The Fabricator, Flight of a complex progressive stamping: from customer print to finished part', u: 'https://www.thefabricator.com/thefabricator/article/bending/flight-of-a-complex-progressive-stamping-from-customer-print-to-finished-part' },
  rim: { k: 'textbook', t: 'MachineMFG, limits of hole flanging', full: 'MachineMFG, coefficients of hole flanging: the smallest hole for low-carbon steel', u: 'https://machinemfg.com/hole-flanging-coefficients' },
  burrtest: { k: 'textbook', t: 'AHSS Guidelines, hole expansion testing', full: 'WorldAutoSteel, AHSS Guidelines: hole expansion testing', u: 'https://ahssinsights.org/?p=1640' },
  burrside: { k: 'textbook', t: 'The Fabricator, edge cracking in hole flanging', full: 'The Fabricator, R&D update: examining edge cracking in hole flanging of AHSS, part IV', u: 'https://www.thefabricator.com/thefabricator/article/bending/r-d-update-examining-edge-cracking-in-hole-flanging-of-ahss-part-iv' },
  firsthit: { k: 'textbook', t: 'The Fabricator, setting up progressive dies: first-hit line', full: 'The Fabricator, Setting up progressive dies, part II: where the first strip starts', u: 'https://www.thefabricator.com/article/tc/setting-up-progressive-dies---part-ii' },
  smooth: { k: 'textbook', t: 'The Fabricator, smooth feeding in progressive dies', full: 'The Fabricator, Progressive die design features for smooth feeding', u: 'https://www.thefabricator.com/thefabricator/article/bending/die-science-progressive-die-design-features-for-smooth-feeding' },
  physics: { k: 'physics', t: 'Strength of materials', u: '' },
  own: { k: 'own', t: 'Rule of this app, not a standard: compare it with your shop standard', u: '' },
  shop: { k: 'shop', t: OWN, u: '' },
};
// one line of reasoning: what, how much, how it was found, why it matters, where the rule is from
export const say = (id, name, v, unit, how, sub, why, src) => ({ id, name, v, unit, how, sub, why, src });
export const up = (x, list) => list.find(v => v >= x - 1e-9) ?? list[list.length - 1];
export const step = (x, s) => Math.ceil(x / s - 1e-6) * s;

export const PLATES = [10, 12, 16, 20, 25, 32, 40, 50, 63, 80, 100];
export const PUNCH_L = [56, 63, 71, 80, 90, 100, 112, 125, 140, 160, 180, 200];
export const PILOTS = [1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12];
export const FREE = 60; // free punch length assumed while the strip is planned; the die design checks the real one
export const LIFT = { get good() { return Math.min(30, most('lift')); }, get most() { return most('lift'); } }; // how far a strip may jump in every stroke
// thin sheet and small parts run in a precision die: ground inserts, and a stripper that guides every punch close to the sheet
export const isFine = (t, H) => t <= 0.6 && H <= 60;
// die steel that has to stay whole beside the pocket of a bent flange or a formed shape
export const softOf = (t, H) => Math.max(isFine(t, H) ? 1.5 : 3, 2 * t);
// An opening near a formed shape is pierced after it, so that it keeps its shape. Closer than that the punch would stand
// over the pocket of the shape: such an opening is pierced first. gap: from the shape to the opening. A half shear pulls
// nothing along, so no opening waits for it
export const waitsFrom = soft => soft + 0.5;
export const waits = (gap, kind, tall, t, soft) => kind !== 'half' && gap >= waitsFrom(soft) - 1e-6 && gap < (kind === 'emboss' || kind === 'rib' ? 5 * t + 2 * tall : lim('shape').better * t);

// narrowest long slot a guided punch can cut: compressive stress 2τt/w against Euler buckling with safety 5
export function slotWidth(mat, t, fine = false) {
  const tau = mat.shear * mat.Rm, free = fine ? 20 : FREE, least = fine ? 1 : 3, Le2 = free * free / 2, sf = 5, w = Math.cbrt(24 * tau * t * Le2 * sf / (Math.PI ** 2 * 210000)), v = step(Math.max(w, 3 * t, least), fine ? 0.1 : 0.5);
  return say('slot', 'Gap cut between parts', v, 'mm', `largest of w = ∛(24·τ·t·Lₑ²·S / π²E), 3t and ${least} mm`, `∛(24·${f(tau, 0)}·${f(t, 2)}·${f(Le2, 0)}·5 / π²·210000) = ${f(w, 2)} mm; 3t = ${f(3 * t, 2)} mm`, `A long punch thinner than this buckles before the sheet shears. The gap between two parts is exactly the width of that punch.${fine ? ' In a precision die the stripper guides the punch, so only 20 mm of it stand free.' : ''}`, ['ming', 'misumi']);
}
export function stripRules(mat, t, H) {
  const fine = isFine(t, H), usual = fine ? 1.5 : H < 60 ? 4 : t <= 1.5 ? 6 : 8, mine = id => (fine ? null : lim(id).must), least = mine('pilot') ?? usual, slot = slotWidth(mat, t, fine), pil = up(Math.max(least, 2 * t, H / 40), PILOTS), l0 = fine ? 1 : 2, strip = Math.max(l0, 1.5 * t), s0 = fine ? 1.5 : 3, soft = softOf(t, H), land = Math.max(strip, soft + 0.25), car = step(pil + 2 * land, 0.5), o0 = fine ? 0.2 : 0.5, over = Math.max(o0, 0.5 * t), w0 = fine ? 2 : 5, wall0 = Math.max(w0, 3 * t + (fine ? 1 : 2)), wall = mine('steel') ?? wall0, t0 = fine ? 1.2 : 5, tr0 = fine ? 0.8 : 1.5, h0 = fine ? 1.5 : 3, small = fine ? ' Thin sheet and a small part: the smaller limits of a precision die count.' : '';
  const list = {
    slot,
    wall: say('wall', 'Die steel between openings', wall, 'mm', mine('steel') ? 'the number of your shop' : fine ? 'largest of 3t + 1 mm and 2 mm' : 'largest of 3t + 2 mm and 5 mm', mine('steel') ? `the app would take ${f(wall0, 2)} mm here, the larger of 3t + 2 mm and 5 mm` : `3·${f(t, 2)} + ${fine ? 1 : 2} = ${f(3 * t + (fine ? 1 : 2), 2)} mm`, `Less steel between two openings cracks in service, so the second cut moves to a later station. Automotive standards ask for 10 mm.${small}`, mine('steel') ? ['shop'] : ['own', 'adient']),
    pilot: say('pilot', 'Pilot diameter', pil, 'mm', `largest of ${f(least)} mm, 2t and strip length/40, next standard size`, `2t = ${f(2 * t, 2)} mm; ${f(H, 0)}/40 = ${f(H / 40, 1)} mm`, `The pilots pull every station into the same position. They must be strong enough to drag the strip. Automotive standards ask for at least 10 mm.${mine('pilot') ? ` Your shop starts at ${f(least)} mm, the app at ${usual} mm.` : ''}${small}`, mine('pilot') ? ['shop'] : ['own', 'adient']),
    land: say('land', 'Metal beside a pilot hole', land, 'mm', `die steel beside a pocket + 0.25 mm; the strip alone needs the larger of 1.5t and ${l0} mm`, `${f(soft, 2)} + 0.25 = ${f(land, 2)} mm; the strip needs ${f(strip, 2)} mm`, 'The pilot also works in the stations that cut the metal beside it. The die needs this much steel between the pilot hole and that opening.', ['ktu', 'own']),
    carrier: say('carrier', 'Carrier width', car, 'mm', 'pilot diameter + 2 × land', `${f(pil)} + 2·${f(land, 2)} = ${f(pil + 2 * land, 2)} mm`, 'The carrier moves the parts through the die and holds the pilot holes.', ['ktu', 'own']),
    trim: say('trim', 'Trim at the strip edge', Math.max(tr0, 1.5 * t), 'mm', `largest of 1.5t and ${tr0} mm`, `1.5·${f(t, 2)} = ${f(1.5 * t, 2)} mm`, 'Enough scrap for a clean cut on both edges of the punch.', ['ktu', 'lecture']),
    tab: say('tab', 'Narrowest tab', Math.max(t0, 4 * t), 'mm', `largest of 4t and ${t0} mm`, `4·${f(t, 2)} = ${f(4 * t, 2)} mm`, `A narrower tab bends when the strip lifts and feeds.${small}`, ['own']),
    bend: say('bend', 'Tab to bend line', soft + over, 'mm', `largest of ${s0} mm and 2t, plus the overlap; 2t beside a bend that goes up`, `${f(soft, 2)} + ${f(over, 2)} = ${f(soft + over, 2)} mm`, 'The die needs steel between the pocket for the bent flange and the edge that cuts the tab.', ['own']),
    over: say('over', 'Overlap of two cuts', over, 'mm', `largest of 0.5t and ${o0} mm`, `0.5·${f(t, 2)} = ${f(0.5 * t, 2)} mm`, 'Two punches that share a line overlap a little, so no sliver is left at the joint.', ['own']),
    heel: say('heel', 'Punch beyond the strip edge', Math.max(h0, 2 * t), 'mm', `largest of 2t and ${h0} mm`, `2·${f(t, 2)} = ${f(2 * t, 2)} mm`, 'The punch reaches past the edge so a wandering strip is still trimmed.', ['own']),
  };
  Object.defineProperty(list, 'soft', { value: soft, enumerable: false }); Object.defineProperty(list, 'strip', { value: strip, enumerable: false }); Object.defineProperty(list, 'fine', { value: fine, enumerable: false }); Object.defineProperty(list, 'clr', { value: fine ? 0.4 : Math.max(1, 0.5 * t), enumerable: false }); return list; // soft: die steel beside a pocket; clr: air around a bent flange
}
export function webRules(t, lead, H) {
  const k = lead < 64 ? 1.25 : 1.5, web = Math.max(1, k * t), edge = Math.max(1.2, t + 0.015 * H);
  return {
    web: say('web', 'Web between blanks', step(web, 0.1), 'mm', 'B = 1.25t for a pitch below 64 mm, 1.5t above, at least 1 mm', `${k}·${f(t, 2)} = ${f(k * t, 2)} mm`, 'A thinner web twists into the die and jams the strip.', ['course']),
    edge: say('edge', 'Web at the strip edge', step(edge, 0.1), 'mm', 'A = t + 0.015·H, at least 1.2 mm', `${f(t, 2)} + 0.015·${f(H, 0)} = ${f(t + 0.015 * H, 2)} mm`, 'The skeleton must stay stiff enough to pull through the die.', ['lecture']),
  };
}
// cutting clearance per side (share of thickness comes with the material)
export const clearance = (mat, t) => Math.max(0.01, Math.round(mat.clear * t * 200) / 200);
export const cutKN = (mat, t, L) => Mt.cutForce(mat, t, L) * 1.1 / 1000;
export { figure as fmtN } from './words.js';
